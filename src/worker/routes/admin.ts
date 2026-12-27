import type {
  AdminFeaturedResponse,
  AdminUsersResponse,
  CollectionDTO,
  UserSummary,
} from "../../shared/types";
import { FEATURED_LIMIT } from "../../shared/types";
import { requireRole, toUserSummary } from "../auth";
import type { UserRow } from "../auth";
import type { Env } from "../env";
import {
  ApiError,
  assertSameOrigin,
  nowIso,
  ok,
  randomId,
  readJson,
} from "../http";
import { COLLECTION_SELECT, toCollectionDTO } from "../mappers";
import type { CollectionRow } from "../mappers";
import {
  normalizeEmail,
  optionalString,
  validateCreateCollection,
  validateFeaturedPatch,
  validateId,
  validateReorder,
} from "../validation";

async function listApprovedCollections(env: Env): Promise<CollectionDTO[]> {
  const { results } = await env.DB.prepare(
    `${COLLECTION_SELECT}
     WHERE c.status = 'approved'
     ORDER BY c.featured DESC,
              CASE WHEN c.featured = 1 THEN c.featured_order ELSE 999999 END ASC,
              c.created_at DESC
     LIMIT 100`,
  ).all<CollectionRow>();
  return results.map((row) => toCollectionDTO(row, env));
}

async function getCollectionDTO(env: Env, id: string): Promise<CollectionDTO> {
  const row = await env.DB.prepare(`${COLLECTION_SELECT} WHERE c.id = ? LIMIT 1`)
    .bind(id)
    .first<CollectionRow>();
  if (!row) throw new ApiError(404, "COLLECTION_NOT_FOUND", "没有找到这个作品集。");
  return toCollectionDTO(row, env);
}

/** GET /api/admin/featured — all approved collections, featured or not. Admin only. */
export async function handleAdminFeatured(request: Request, env: Env): Promise<Response> {
  await requireRole(request, env, "admin");
  const payload: AdminFeaturedResponse = {
    collections: await listApprovedCollections(env),
  };
  return ok(payload);
}

/**
 * PATCH /api/admin/featured/:id — toggle featured and/or set featured_order.
 * This is the only write path for collections.featured / collections.featured_order
 * and it is guarded by requireRole("admin").
 */
export async function handleAdminFeaturedPatch(
  request: Request,
  env: Env,
  idParam: string,
): Promise<Response> {
  await requireRole(request, env, "admin");
  assertSameOrigin(request);
  const id = validateId(idParam, "作品集 ID");
  const patch = validateFeaturedPatch(await readJson(request));

  const row = await env.DB.prepare("SELECT * FROM collections WHERE id = ?")
    .bind(id)
    .first<CollectionRow>();
  if (!row) throw new ApiError(404, "COLLECTION_NOT_FOUND", "没有找到这个作品集。");
  if (row.status !== "approved") {
    throw new ApiError(409, "COLLECTION_NOT_APPROVED", "只有已通过审核的作品集才能设置首页展示。");
  }
  if (patch.featuredOrder === null && patch.featured !== false) {
    throw new ApiError(400, "VALIDATION_ERROR", "取消 featuredOrder 时请同时将 featured 设为 false。");
  }

  let desiredFeatured: boolean;
  let desiredOrder: number | null;

  if (patch.featured === false) {
    desiredFeatured = false;
    desiredOrder = null;
  } else {
    // Setting featured: true or supplying an order both imply featuring.
    desiredFeatured = true;
    if (patch.featuredOrder !== undefined && patch.featuredOrder !== null) {
      desiredOrder = patch.featuredOrder;
    } else if (row.featured === 1 && row.featured_order !== null) {
      desiredOrder = row.featured_order;
    } else {
      const next = await env.DB.prepare(
        "SELECT COALESCE(MAX(featured_order), -1) + 1 AS next FROM collections WHERE featured = 1 AND status = 'approved'",
      ).first<{ next: number }>();
      desiredOrder = Number(next?.next ?? 0);
    }
  }

  if (desiredFeatured && row.featured !== 1) {
    const current = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM collections WHERE featured = 1 AND status = 'approved'",
    ).first<{ count: number }>();
    if (Number(current?.count ?? 0) >= FEATURED_LIMIT) {
      throw new ApiError(
        409,
        "FEATURED_LIMIT_REACHED",
        `首页轮播最多展示 ${FEATURED_LIMIT} 个作品集，请先取消一个，再添加新的作品集。`,
        { details: { limit: FEATURED_LIMIT } },
      );
    }
  }

  await env.DB.prepare(
    `UPDATE collections
     SET featured = ?, featured_order = ?, updated_at = ?
     WHERE id = ? AND status = 'approved'`,
  )
    .bind(desiredFeatured ? 1 : 0, desiredOrder, nowIso(), id)
    .run();

  return ok({ collection: await getCollectionDTO(env, id) });
}

/**
 * PUT /api/admin/featured/order — drag-and-drop reorder. Admin only.
 * Every supplied id must be an approved, currently featured collection.
 */
export async function handleAdminReorder(request: Request, env: Env): Promise<Response> {
  await requireRole(request, env, "admin");
  assertSameOrigin(request);
  const ids = validateReorder(await readJson(request));

  const placeholders = ids.map(() => "?").join(", ");
  const { results } = await env.DB.prepare(
    `SELECT id, status, featured FROM collections WHERE id IN (${placeholders})`,
  )
    .bind(...ids)
    .all<{ id: string; status: string; featured: number }>();
  const byId = new Map(results.map((row) => [row.id, row]));
  for (const id of ids) {
    const row = byId.get(id);
    if (!row || row.status !== "approved" || row.featured !== 1) {
      throw new ApiError(400, "INVALID_FEATURED_SET", "排序列表包含不存在或未设为首页展示的作品集。", {
        details: { id },
      });
    }
  }

  const now = nowIso();
  const statements = ids.map((id, index) =>
    env.DB.prepare(
      "UPDATE collections SET featured_order = ?, updated_at = ? WHERE id = ? AND status = 'approved' AND featured = 1",
    ).bind(index, now, id),
  );
  await env.DB.batch(statements);
  const payload: AdminFeaturedResponse = {
    collections: await listApprovedCollections(env),
  };
  return ok(payload);
}

/** GET /api/admin/reviewers — current admins, reviewers and promotable visitors. */
export async function handleAdminUsers(request: Request, env: Env): Promise<Response> {
  await requireRole(request, env, "admin");
  const { results } = await env.DB.prepare(
    `SELECT * FROM users
     WHERE id <> 'usr_guest'
     ORDER BY CASE role WHEN 'admin' THEN 0 WHEN 'reviewer' THEN 1 ELSE 2 END, created_at ASC
     LIMIT 500`,
  ).all<UserRow>();
  const admins: UserSummary[] = [];
  const reviewers: UserSummary[] = [];
  const visitors: UserSummary[] = [];
  for (const row of results) {
    const user = toUserSummary(row);
    if (row.role === "admin") admins.push(user);
    else if (row.role === "reviewer") reviewers.push(user);
    else visitors.push(user);
  }
  const payload: AdminUsersResponse = { admins, reviewers, visitors };
  return ok(payload);
}

/** POST /api/admin/reviewers — appoint a reviewer by email. Admin only. */
export async function handleAdminAppointReviewer(request: Request, env: Env): Promise<Response> {
  const { user: actor } = await requireRole(request, env, "admin");
  assertSameOrigin(request);
  const raw = (await readJson(request)) as Record<string, unknown>;
  const email = normalizeEmail(raw.email);
  const requestedName = optionalString(raw.displayName, "显示名称", { max: 60 });

  let row = await env.DB.prepare("SELECT * FROM users WHERE email = ?")
    .bind(email)
    .first<UserRow>();

  if (row?.role === "admin") {
    throw new ApiError(409, "CANNOT_CHANGE_ADMIN", "不能通过审核员接口修改管理员角色。");
  }

  if (!row) {
    const fallbackName =
      requestedName || email.split("@")[0]?.replace(/[._-]+/g, " ").slice(0, 60) || "审核员";
    const id = randomId("usr");
    await env.DB.prepare(
      "INSERT INTO users (id, email, display_name, role, created_at) VALUES (?, ?, ?, 'reviewer', ?)",
    )
      .bind(id, email, fallbackName, nowIso())
      .run();
  } else if (row.role !== "reviewer") {
    await env.DB.prepare("UPDATE users SET role = 'reviewer' WHERE id = ? AND role = 'visitor'")
      .bind(row.id)
      .run();
  }

  row = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first<UserRow>();
  if (!row) throw new ApiError(500, "USER_APPOINT_FAILED", "无法写入审核员档案。");
  console.info("[terra-lens] reviewer appointed", { by: actor.email, email, role: row.role });
  return ok({ user: toUserSummary(row) }, 201);
}

/** DELETE /api/admin/reviewers/:id — revoke reviewer access (admin accounts are immutable here). */
export async function handleAdminRevokeReviewer(
  request: Request,
  env: Env,
  idParam: string,
): Promise<Response> {
  await requireRole(request, env, "admin");
  assertSameOrigin(request);
  const id = validateId(idParam, "用户 ID");
  const row = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first<UserRow>();
  if (!row) throw new ApiError(404, "USER_NOT_FOUND", "没有找到该用户。");
  if (row.role === "admin") {
    throw new ApiError(403, "CANNOT_REVOKE_ADMIN", "不能通过审核员接口撤销管理员。");
  }
  if (row.role !== "reviewer") {
    throw new ApiError(409, "NOT_A_REVIEWER", "该用户当前不是审核员。");
  }
  await env.DB.prepare(
    "UPDATE users SET role = 'visitor' WHERE id = ? AND role = 'reviewer'",
  )
    .bind(id)
    .run();
  const updated = await env.DB.prepare("SELECT * FROM users WHERE id = ?")
    .bind(id)
    .first<UserRow>();
  return ok({ user: updated ? toUserSummary(updated) : null });
}

/**
 * POST /api/admin/collections — create an already-approved collection so an
 * administrator can curate homepage groupings from the studio UI.
 */
export async function handleAdminCreateCollection(
  request: Request,
  env: Env,
): Promise<Response> {
  const { user: actor } = await requireRole(request, env, "admin");
  assertSameOrigin(request);
  const input = validateCreateCollection(await readJson(request));

  const existing = await env.DB.prepare("SELECT id FROM collections WHERE slug = ?")
    .bind(input.slug)
    .first<{ id: string }>();
  if (existing) {
    throw new ApiError(409, "SLUG_TAKEN", "这个短链接标识已被使用，请换一个。");
  }

  if (!input.coverImageId.startsWith("demo:")) {
    const cover = await env.DB.prepare(
      "SELECT id FROM photos WHERE image_id = ? AND status = 'approved'",
    )
      .bind(input.coverImageId)
      .first<{ id: string }>();
    if (!cover) {
      throw new ApiError(400, "INVALID_COVER", "封面必须来自已通过审核的照片或演示图库。");
    }
  } else if (!/^demo:[a-z0-9-]+$/.test(input.coverImageId)) {
    throw new ApiError(400, "INVALID_COVER", "封面图片标识无效。");
  }

  if (input.photoIds.length > 0) {
    const placeholders = input.photoIds.map(() => "?").join(", ");
    const { results } = await env.DB.prepare(
      `SELECT id FROM photos WHERE id IN (${placeholders}) AND status = 'approved'`,
    )
      .bind(...input.photoIds)
      .all<{ id: string }>();
    if (results.length !== input.photoIds.length) {
      throw new ApiError(400, "INVALID_PHOTOS", "所选照片中有未通过审核或不存在的内容。");
    }
  }

  const id = randomId("col");
  const now = nowIso();
  const statements: D1PreparedStatement[] = [
    env.DB.prepare(
      `INSERT INTO collections
         (id, user_id, title, slug, theme, cover_image_id, description, status, featured, featured_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'approved', 0, NULL, ?, ?)`,
    ).bind(
      id,
      actor.id,
      input.title,
      input.slug,
      input.theme,
      input.coverImageId,
      input.description,
      now,
      now,
    ),
  ];
  if (input.photoIds.length > 0) {
    const placeholders = input.photoIds.map(() => "?").join(", ");
    statements.push(
      env.DB.prepare(
        `UPDATE photos SET collection_id = ? WHERE id IN (${placeholders}) AND status = 'approved'`,
      ).bind(id, ...input.photoIds),
    );
  }
  await env.DB.batch(statements);
  return ok({ collection: await getCollectionDTO(env, id) }, 201);
}
