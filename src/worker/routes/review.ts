import type {
  ReviewActionResponse,
  ReviewQueueResponse,
} from "../../shared/types";
import { requireRole } from "../auth";
import type { Env } from "../env";
import { ApiError, assertSameOrigin, nowIso, ok, readJson } from "../http";
import { COLLECTION_SELECT, PHOTO_SELECT, toCollectionDTO, toPhotoDTO } from "../mappers";
import type { CollectionRow, PhotoRow } from "../mappers";
import {
  validateId,
  validateReviewAction,
  validateTargetType,
} from "../validation";

/** GET /api/review/queue — reviewer or admin. */
export async function handleReviewQueue(request: Request, env: Env): Promise<Response> {
  await requireRole(request, env, "reviewer");

  const [photoQuery, collectionQuery] = await Promise.all([
    env.DB.prepare(
      `${PHOTO_SELECT}
       WHERE p.status = 'pending'
       ORDER BY p.created_at ASC, p.id ASC
       LIMIT 100`,
    ).all<PhotoRow>(),
    env.DB.prepare(
      `${COLLECTION_SELECT}
       WHERE c.status = 'pending'
       ORDER BY c.created_at ASC, c.id ASC
       LIMIT 50`,
    ).all<CollectionRow>(),
  ]);

  const photos = photoQuery.results.map((row) => toPhotoDTO(row, env, { moderation: true }));
  const collections = collectionQuery.results.map((row) =>
    toCollectionDTO(row, env, { moderation: true }),
  );
  const payload: ReviewQueueResponse = {
    photos,
    collections,
    counts: {
      photos: photos.length,
      collections: collections.length,
      total: photos.length + collections.length,
    },
  };
  return ok(payload);
}

/**
 * POST /api/review/:type/:id — reviewer or admin.
 * Only pending targets can be transitioned; the status change and review log
 * are committed together in one D1 batch.
 */
export async function handleReviewAction(
  request: Request,
  env: Env,
  typeParam: string,
  idParam: string,
): Promise<Response> {
  const { user } = await requireRole(request, env, "reviewer");
  assertSameOrigin(request);
  const targetType = validateTargetType(typeParam);
  const id = validateId(idParam, "审核对象 ID");
  const { action, note } = validateReviewAction(await readJson(request));
  const status = action === "approve" ? "approved" : "rejected";
  const now = nowIso();

  let results: D1Result[];
  if (targetType === "photo") {
    results = await env.DB.batch([
      env.DB.prepare(
        `UPDATE photos
         SET status = ?, review_note = ?, reviewed_by = ?, reviewed_at = ?
         WHERE id = ? AND status = 'pending'`,
      ).bind(status, note, user.id, now, id),
      env.DB.prepare(
        `INSERT INTO review_actions (target_type, target_id, actor_email, action, note, created_at)
         SELECT 'photo', ?, ?, ?, ?, ?
         WHERE EXISTS (
           SELECT 1 FROM photos WHERE id = ? AND status = ? AND reviewed_by = ? AND reviewed_at = ?
         )`,
      ).bind(id, user.email, action, note, now, id, status, user.id, now),
    ]);
  } else {
    results = await env.DB.batch([
      env.DB.prepare(
        `UPDATE collections
         SET status = ?, updated_at = ?
         WHERE id = ? AND status = 'pending'`,
      ).bind(status, now, id),
      env.DB.prepare(
        `INSERT INTO review_actions (target_type, target_id, actor_email, action, note, created_at)
         SELECT 'collection', ?, ?, ?, ?, ?
         WHERE EXISTS (
           SELECT 1 FROM collections WHERE id = ? AND status = ? AND updated_at = ?
         )`,
      ).bind(id, user.email, action, note, now, id, status, now),
    ]);
  }

  const changed = Number(results[0]?.meta?.changes ?? 0);
  if (changed !== 1) {
    const table = targetType === "photo" ? "photos" : "collections";
    const existing = await env.DB.prepare(`SELECT status FROM ${table} WHERE id = ?`)
      .bind(id)
      .first<{ status: string }>();
    if (!existing) {
      throw new ApiError(404, "REVIEW_TARGET_NOT_FOUND", "没有找到要审核的对象。");
    }
    throw new ApiError(409, "ALREADY_REVIEWED", "该对象已被其他审核员处理，请刷新队列。");
  }

  const payload: ReviewActionResponse = {
    targetType,
    id,
    status,
    note,
    reviewedAt: now,
    reviewedBy: {
      id: user.id,
      email: user.email,
      displayName: user.display_name,
    },
  };
  return ok(payload);
}
