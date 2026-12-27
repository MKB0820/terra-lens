import type {
  CollectionDTO,
  CollectionDetailResponse,
  CollectionsResponse,
  FeaturedCollectionsResponse,
  MeResponse,
  PhotosResponse,
  PublicConfig,
} from "../../shared/types";
import {
  FEATURED_LIMIT,
  MAX_UPLOAD_BYTES,
} from "../../shared/types";
import {
  isDevBypassAvailable,
  listDevUsers,
  resolveOptionalIdentity,
  toUserSummary,
} from "../auth";
import type { Env } from "../env";
import { ApiError, getDailyUploadLimit, ok } from "../http";
import {
  COLLECTION_SELECT,
  PHOTO_PUBLIC_SELECT,
  toCollectionDTO,
  toPhotoDTO,
} from "../mappers";
import type { CollectionRow, PhotoRow } from "../mappers";
import { isDevTurnstileBypassAvailable } from "../turnstile";
import { isSlug } from "../validation";

export function handleConfig(request: Request, env: Env): Response {
  const config: PublicConfig = {
    turnstileSiteKey: env.TURNSTILE_SITE_KEY ?? "",
    turnstileBypass: isDevTurnstileBypassAvailable(request, env),
    devAuthBypass: isDevBypassAvailable(request, env),
    uploadDailyLimit: getDailyUploadLimit(env),
    maxUploadBytes: MAX_UPLOAD_BYTES,
    environment: env.ENVIRONMENT ?? "production",
    imageDeliveryMode: env.IMAGE_DELIVERY_MODE === "flexible" ? "flexible" : "named",
  };
  return ok(config);
}

async function buildMeResponse(request: Request, env: Env): Promise<MeResponse> {
  const identity = await resolveOptionalIdentity(request, env);
  const devEnabled = isDevBypassAvailable(request, env);
  const user = identity.user;
  const devUsers = devEnabled ? await listDevUsers(env.DB) : [];
  return {
    authenticated: Boolean(user),
    authMode: user ? identity.mode : "guest",
    user: user ? toUserSummary(user) : null,
    role: user?.role ?? "visitor",
    canReview: Boolean(user && (user.role === "reviewer" || user.role === "admin")),
    canAdmin: Boolean(user && user.role === "admin"),
    devBypass: {
      enabled: devEnabled,
      currentEmail: devEnabled
        ? (user?.email ?? request.headers.get("x-dev-user-email") ?? null)
        : null,
      users: devUsers,
    },
  };
}

/**
 * Public session probe. Access does not need to protect this path: on public
 * pages it simply returns the guest identity. When Access does inject a JWT
 * header, the Worker still verifies it and upserts the D1 user.
 */
export async function handleMe(request: Request, env: Env): Promise<Response> {
  return ok(await buildMeResponse(request, env));
}

/**
 * Studio session bootstrap at GET /api/review/me.
 *
 * This path sits under /api/review/* so Cloudflare Access authenticates the
 * browser request and injects Cf-Access-Jwt-Assertion. It works for any valid
 * Access identity (the Worker role check happens on the actual review/admin
 * endpoints), letting the SPA show the right access gate. In production an
 * identity-less direct request is rejected with 401. In loopback dev bypass a
 * guest identity is returned so the local identity switcher can be rendered.
 */
export async function handleStudioMe(request: Request, env: Env): Promise<Response> {
  const payload = await buildMeResponse(request, env);
  if (!payload.authenticated && !payload.devBypass.enabled) {
    throw new ApiError(401, "AUTH_REQUIRED", "请先通过 Cloudflare Access 登录。");
  }
  return ok(payload);
}

/**
 * Public homepage carousel feed. This exact predicate is the single source of
 * truth for which collections appear: featured = 1 AND status = 'approved'.
 */
export async function handleFeaturedCollections(env: Env): Promise<Response> {
  const { results } = await env.DB.prepare(
    `${COLLECTION_SELECT}
     WHERE c.featured = 1 AND c.status = 'approved'
     ORDER BY c.featured_order ASC, c.created_at DESC
     LIMIT ${FEATURED_LIMIT}`,
  ).all<CollectionRow>();
  const payload: FeaturedCollectionsResponse = {
    collections: results.map((row) => toCollectionDTO(row, env)),
  };
  return ok(payload);
}

export async function handleApprovedCollections(env: Env): Promise<Response> {
  const { results } = await env.DB.prepare(
    `${COLLECTION_SELECT}
     WHERE c.status = 'approved'
     ORDER BY c.featured DESC,
              CASE WHEN c.featured = 1 THEN c.featured_order ELSE 999999 END ASC,
              c.created_at DESC
     LIMIT 24`,
  ).all<CollectionRow>();
  const payload: CollectionsResponse = {
    collections: results.map((row) => toCollectionDTO(row, env)),
  };
  return ok(payload);
}

export async function handleCollectionBySlug(slug: string, env: Env): Promise<Response> {
  if (!isSlug(slug)) {
    throw new ApiError(404, "COLLECTION_NOT_FOUND", "没有找到这个作品集。");
  }
  const row = await env.DB.prepare(
    `${COLLECTION_SELECT}
     WHERE c.slug = ? AND c.status = 'approved'
     LIMIT 1`,
  )
    .bind(slug)
    .first<CollectionRow>();
  if (!row) {
    throw new ApiError(404, "COLLECTION_NOT_FOUND", "这个作品集尚未发布或不存在。");
  }
  const { results: photos } = await env.DB.prepare(
    `${PHOTO_PUBLIC_SELECT}
     WHERE p.collection_id = ? AND p.status = 'approved'
     ORDER BY p.created_at ASC, p.id ASC`,
  )
    .bind(row.id)
    .all<PhotoRow>();
  const collection = toCollectionDTO(row, env) as CollectionDTO & {
    photos: ReturnType<typeof toPhotoDTO>[];
  };
  collection.photos = photos.map((photo) => toPhotoDTO(photo, env));
  const payload: CollectionDetailResponse = { collection };
  return ok(payload);
}

export async function handleApprovedPhotos(url: URL, env: Env): Promise<Response> {
  const rawLimit = Number(url.searchParams.get("limit") ?? "6");
  const limit = Number.isInteger(rawLimit) && rawLimit >= 1 && rawLimit <= 24 ? rawLimit : 6;
  const { results } = await env.DB.prepare(
    `${PHOTO_PUBLIC_SELECT}
     WHERE p.status = 'approved'
     ORDER BY p.created_at DESC, p.id DESC
     LIMIT ?`,
  )
    .bind(limit)
    .all<PhotoRow>();
  const payload: PhotosResponse = {
    photos: results.map((row) => toPhotoDTO(row, env)),
  };
  return ok(payload);
}

export function handleHealth(env: Env): Response {
  return ok({
    service: "terra-lens",
    status: "ok",
    environment: env.ENVIRONMENT ?? "production",
    dailyLimit: getDailyUploadLimit(env),
  });
}
