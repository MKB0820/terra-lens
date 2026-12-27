import type {
  ConfirmPhotoRequest,
  ConfirmPhotoResponse,
  UploadUrlResponse,
} from "../../shared/types";
import { getGuestUser, isLocalHostname, resolveOptionalIdentity } from "../auth";
import type { Env, WorkerExecutionContext } from "../env";
import {
  ApiError,
  assertSameOrigin,
  getDailyUploadLimit,
  getClientIp,
  nowIso,
  ok,
  randomId,
  readJson,
  sha256Hex,
} from "../http";
import { buildImageUrls, archiveOriginalToR2 } from "../images";
import { PHOTO_SELECT, toPhotoDTO } from "../mappers";
import type { PhotoRow } from "../mappers";
import { isDevTurnstileBypassAvailable, verifyTurnstile } from "../turnstile";
import { validateConfirmPhoto, validateUploadIntent } from "../validation";

async function assertApprovedCollection(
  env: Env,
  collectionId: string | null | undefined,
): Promise<string | null> {
  if (!collectionId) return null;
  const collection = await env.DB.prepare(
    "SELECT id FROM collections WHERE id = ? AND status = 'approved'",
  )
    .bind(collectionId)
    .first<{ id: string }>();
  if (!collection) {
    throw new ApiError(400, "INVALID_COLLECTION", "所选作品集不存在或尚未通过审核。");
  }
  return collection.id;
}

/**
 * POST /api/upload-url
 * Turnstile → edge rate limit → D1 daily quota → Images Direct Creator Upload.
 * The file itself never passes through this Worker.
 */
export async function handleCreateUploadUrl(request: Request, env: Env): Promise<Response> {
  assertSameOrigin(request);
  const input = validateUploadIntent(await readJson(request));
  const ip = getClientIp(request);
  const hostname = new URL(request.url).hostname;

  const turnstile = await verifyTurnstile(env, input.turnstileToken, {
    remoteIp: ip,
    expectedHostname: hostname,
    devBypass: isDevTurnstileBypassAvailable(request, env),
  });
  if (!turnstile.success) {
    if (turnstile.codes.includes("missing-secret")) {
      throw new ApiError(503, "TURNSTILE_NOT_CONFIGURED", "Turnstile 服务端密钥尚未配置。");
    }
    throw new ApiError(403, "TURNSTILE_FAILED", "人机验证未通过，请重新完成验证后再试。", {
      details: { codes: turnstile.codes },
    });
  }

  // Resolve the contributor before consuming any quota.
  const identity = await resolveOptionalIdentity(request, env);
  const actor = identity.user ?? (await getGuestUser(env.DB));
  const collectionId = await assertApprovedCollection(env, input.collectionId);

  if (!env.UPLOAD_RATE_LIMITER || typeof env.UPLOAD_RATE_LIMITER.limit !== "function") {
    throw new ApiError(503, "RATE_LIMIT_NOT_CONFIGURED", "边缘限流绑定尚未配置。");
  }
  const rateLimit = await env.UPLOAD_RATE_LIMITER.limit({ key: `upload:${ip}` });
  if (!rateLimit.success) {
    throw new ApiError(429, "RATE_LIMITED", "上传请求过于频繁，请稍后再试。", {
      headers: { "Retry-After": "60" },
    });
  }

  if (!env.IP_HASH_SALT) {
    throw new ApiError(503, "IP_HASH_SALT_NOT_CONFIGURED", "配额哈希盐尚未配置。");
  }
  const ipHash = await sha256Hex(`${env.IP_HASH_SALT}:${ip}`);
  const day = new Date().toISOString().slice(0, 10);
  const dailyLimit = getDailyUploadLimit(env);
  const now = nowIso();

  // Atomic daily quota reservation.
  const quota = await env.DB.prepare(
    `INSERT INTO upload_quota (ip_hash, day, count, updated_at)
     VALUES (?, ?, 1, ?)
     ON CONFLICT(ip_hash, day) DO UPDATE SET
       count = upload_quota.count + 1,
       updated_at = excluded.updated_at
     WHERE upload_quota.count < ?
     RETURNING count`,
  )
    .bind(ipHash, day, now, dailyLimit)
    .first<{ count: number }>();

  if (!quota) {
    throw new ApiError(
      429,
      "DAILY_QUOTA_EXCEEDED",
      `今日上传额度已用完（每个网络每日 ${dailyLimit} 次），请明日再试。`,
      {
        details: { limit: dailyLimit, day },
        headers: { "Retry-After": "3600" },
      },
    );
  }

  try {
    const direct = await env.IMAGES.hosted.createDirectUpload({
      metadata: {
        ownerId: actor.id,
        collectionId: collectionId ?? null,
        source: "terra-lens",
        filename: input.filename,
      },
      creator: actor.id,
      requireSignedURLs: false,
      expiresIn: 600,
    });
    let uploadURL = direct.uploadURL;
    if (env.ENVIRONMENT === "development") {
      try {
        const target = new URL(uploadURL);
        // The local Miniflare mock advertises 127.0.0.1. Keep the one-time
        // upload same-origin with whatever loopback host the page is using.
        if (isLocalHostname(target.hostname) && isLocalHostname(hostname)) {
          uploadURL = `${new URL(request.url).origin}${target.pathname}${target.search}`;
        }
      } catch {
        // Keep the upstream URL if it cannot be parsed as a URL.
      }
    }
    const response: UploadUrlResponse = {
      uploadURL,
      imageId: direct.id,
      expiresIn: 600,
      collectionId: collectionId ?? null,
      images: buildImageUrls(env, direct.id),
    };
    return ok(response, 201);
  } catch (error) {
    // Refund the reservation if Images could not create a direct upload.
    await env.DB.prepare(
      "UPDATE upload_quota SET count = MAX(count - 1, 0) WHERE ip_hash = ? AND day = ?",
    )
      .bind(ipHash, day)
      .run()
      .catch((refundError) => {
        console.error("[terra-lens] quota refund failed", refundError);
      });
    console.error("[terra-lens] Images createDirectUpload failed", error);
    throw new ApiError(502, "IMAGE_SERVICE_UNAVAILABLE", "图片服务暂时不可用，请稍后重试。");
  }
}

/**
 * POST /api/photos/confirm
 * Verifies the direct upload exists in Images, was created for this actor, and
 * writes a pending photo row. Archival to R2 is streamed asynchronously from
 * the Images binding — never from the client upload body.
 */
export async function handleConfirmPhoto(
  request: Request,
  env: Env,
  ctx: WorkerExecutionContext,
): Promise<Response> {
  assertSameOrigin(request);
  const input: ConfirmPhotoRequest = validateConfirmPhoto(await readJson(request));
  const identity = await resolveOptionalIdentity(request, env);
  const actor = identity.user ?? (await getGuestUser(env.DB));

  let details;
  try {
    details = await env.IMAGES.hosted.image(input.imageId).details();
  } catch (error) {
    console.error("[terra-lens] Images details lookup failed", error);
    throw new ApiError(502, "IMAGE_SERVICE_UNAVAILABLE", "无法确认图片状态，请稍后重试。");
  }
  if (!details) {
    throw new ApiError(404, "UPLOAD_NOT_FOUND", "没有找到对应的图片直传记录。");
  }
  if (details.draft === true) {
    throw new ApiError(409, "UPLOAD_NOT_READY", "图片尚未完成直传，请稍后再确认。");
  }

  const meta = (details.meta ??
    (details as unknown as { metadata?: Record<string, unknown> }).metadata ??
    {}) as Record<string, unknown>;
  if (meta.ownerId !== actor.id) {
    throw new ApiError(403, "UPLOAD_OWNER_MISMATCH", "这条上传记录不属于当前用户。");
  }

  const existing = await env.DB.prepare("SELECT id FROM photos WHERE image_id = ?")
    .bind(input.imageId)
    .first<{ id: string }>();
  if (existing) {
    throw new ApiError(409, "PHOTO_ALREADY_CONFIRMED", "这张照片已经提交过审核。");
  }

  const collectionId = await assertApprovedCollection(env, input.collectionId);
  const photoId = randomId("ph");
  const createdAt = nowIso();

  let inserted = 0;
  try {
    const result = await env.DB.prepare(
      `INSERT INTO photos
         (id, user_id, collection_id, r2_key, image_id, title, species_name, location,
          shot_at, exif_json, width, height, status, created_at)
       VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
       ON CONFLICT(image_id) DO NOTHING`,
    )
      .bind(
        photoId,
        actor.id,
        collectionId,
        input.imageId,
        input.title,
        input.speciesName,
        input.location,
        input.shotAt ?? null,
        JSON.stringify(input.exif ?? {}),
        input.width ?? null,
        input.height ?? null,
        createdAt,
      )
      .run();
    inserted = result.meta?.changes ?? 0;
  } catch (error) {
    console.error("[terra-lens] photo confirm insert failed", error);
    throw new ApiError(500, "PHOTO_INSERT_FAILED", "提交记录写入失败，请稍后重试。");
  }
  if (inserted === 0) {
    throw new ApiError(409, "PHOTO_ALREADY_CONFIRMED", "这张照片已经提交过审核。");
  }

  ctx.waitUntil(archiveOriginalToR2(env, input.imageId, photoId));

  const row = await env.DB.prepare(`${PHOTO_SELECT} WHERE p.id = ? LIMIT 1`)
    .bind(photoId)
    .first<PhotoRow>();
  if (!row) {
    throw new ApiError(500, "PHOTO_LOOKUP_FAILED", "照片已写入，但读取档案时出错。");
  }
  const payload: ConfirmPhotoResponse = {
    photo: { ...toPhotoDTO(row, env), status: "pending" },
  };
  return ok(payload, 201);
}
