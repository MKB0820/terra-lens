import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import type { DevUser, Role, UserSummary } from "../shared/types";
import type { Env } from "./env";
import { ApiError, randomId, nowIso } from "./http";
import { normalizeEmail } from "./validation";

export interface UserRow {
  id: string;
  email: string;
  display_name: string;
  role: Role;
  created_at: string;
}

export interface ResolvedIdentity {
  user: UserRow | null;
  mode: "access" | "dev" | "guest";
}

const ROLE_RANK: Record<Role, number> = {
  visitor: 0,
  reviewer: 1,
  admin: 2,
};

const jwksCache = new Map<string, JWTVerifyGetKey>();

export function normalizeTeamDomain(value: string): string {
  let domain = value.trim().replace(/\/+$/, "");
  if (!domain) return "";
  if (!/^https?:\/\//i.test(domain)) domain = `https://${domain}`;
  const parsed = new URL(domain);
  if (parsed.protocol !== "https:" && parsed.hostname !== "localhost") {
    throw new ApiError(503, "ACCESS_NOT_CONFIGURED", "TEAM_DOMAIN 必须使用 https。");
  }
  return parsed.origin;
}

export function getBootstrapAdmins(env: Pick<Env, "BOOTSTRAP_ADMIN_EMAILS">): Set<string> {
  return new Set(
    (env.BOOTSTRAP_ADMIN_EMAILS ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function isLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host === "::1";
}

/**
 * Development identity switching is only possible when all three conditions
 * hold: ENVIRONMENT=development, DEV_AUTH_BYPASS=true and a loopback hostname.
 * Production vars never set DEV_AUTH_BYPASS.
 */
export function isDevBypassAvailable(request: Request, env: Env): boolean {
  return (
    env.ENVIRONMENT === "development" &&
    env.DEV_AUTH_BYPASS === "true" &&
    isLocalHostname(new URL(request.url).hostname)
  );
}

export async function verifyAccessJwt(token: string, env: Env): Promise<{
  email: string;
  name?: string;
}> {
  if (!env.TEAM_DOMAIN?.trim() || !env.POLICY_AUD?.trim()) {
    throw new ApiError(
      503,
      "ACCESS_NOT_CONFIGURED",
      "Cloudflare Access 尚未配置（需要 TEAM_DOMAIN 与 POLICY_AUD）。",
    );
  }
  let issuer: string;
  try {
    issuer = normalizeTeamDomain(env.TEAM_DOMAIN);
  } catch {
    throw new ApiError(503, "ACCESS_NOT_CONFIGURED", "TEAM_DOMAIN 配置无效。");
  }
  const audience = env.POLICY_AUD.trim();
  let jwks = jwksCache.get(issuer);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));
    jwksCache.set(issuer, jwks);
  }
  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer,
      audience,
      algorithms: ["RS256"],
      requiredClaims: ["exp"],
    });
    if (typeof payload.email !== "string" || !payload.email) {
      throw new Error("Access token has no email claim");
    }
    return {
      email: payload.email.trim().toLowerCase(),
      name: typeof payload.name === "string" ? payload.name : undefined,
    };
  } catch (error) {
    console.warn("[terra-lens] Access JWT validation failed", error instanceof Error ? error.message : error);
    throw new ApiError(401, "INVALID_ACCESS_TOKEN", "Cloudflare Access 身份令牌无效或已过期。");
  }
}

function displayNameFromIdentity(name: string | undefined, email: string): string {
  const candidate = (name ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 60);
  if (candidate.length >= 2) return candidate;
  const local = email.split("@")[0]?.replace(/[._-]+/g, " ").trim().slice(0, 60);
  return local || "Access 成员";
}

/**
 * Upsert a user after Access (or the local dev shim) has established identity.
 * Bootstrap admins are promoted once; D1 remains the source of truth for roles.
 */
export async function upsertAccessUser(
  env: Env,
  identity: { email: string; name?: string },
): Promise<UserRow> {
  const email = normalizeEmail(identity.email);
  const bootstrapAdmins = getBootstrapAdmins(env);
  const shouldBeAdmin = bootstrapAdmins.has(email);

  let row = await env.DB.prepare("SELECT * FROM users WHERE email = ?")
    .bind(email)
    .first<UserRow>();

  if (!row) {
    const id = randomId("usr");
    const displayName = displayNameFromIdentity(identity.name, email);
    const role: Role = shouldBeAdmin ? "admin" : "visitor";
    await env.DB.prepare(
      "INSERT INTO users (id, email, display_name, role, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING",
    )
      .bind(id, email, displayName, role, nowIso())
      .run();
    row = await env.DB.prepare("SELECT * FROM users WHERE email = ?")
      .bind(email)
      .first<UserRow>();
  }

  if (!row) {
    throw new ApiError(500, "USER_UPSERT_FAILED", "无法建立用户档案，请稍后重试。");
  }

  if (shouldBeAdmin && row.role !== "admin") {
    await env.DB.prepare("UPDATE users SET role = 'admin' WHERE id = ?").bind(row.id).run();
    row = { ...row, role: "admin" };
  }

  return row;
}

export function toUserSummary(row: UserRow): UserSummary {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    createdAt: row.created_at,
  };
}

export async function resolveOptionalIdentity(
  request: Request,
  env: Env,
): Promise<ResolvedIdentity> {
  if (isDevBypassAvailable(request, env)) {
    const devEmail = request.headers.get("x-dev-user-email")?.trim();
    if (!devEmail) return { user: null, mode: "dev" };
    const user = await upsertAccessUser(env, { email: devEmail });
    return { user, mode: "dev" };
  }

  const token = request.headers.get("cf-access-jwt-assertion")?.trim();
  if (!token) return { user: null, mode: "guest" };

  const verified = await verifyAccessJwt(token, env);
  const user = await upsertAccessUser(env, verified);
  return { user, mode: "access" };
}

export async function requireRole(
  request: Request,
  env: Env,
  minimum: Role,
): Promise<{ identity: ResolvedIdentity; user: UserRow }> {
  const identity = await resolveOptionalIdentity(request, env);
  if (!identity.user) {
    throw new ApiError(
      401,
      "AUTH_REQUIRED",
      isDevBypassAvailable(request, env)
        ? "请先选择本地身份（开发模式）。"
        : "请先通过 Cloudflare Access 登录。",
    );
  }
  if (ROLE_RANK[identity.user.role] < ROLE_RANK[minimum]) {
    throw new ApiError(403, "FORBIDDEN", "当前账号没有执行此操作的权限。", {
      details: { requiredRole: minimum, actualRole: identity.user.role },
    });
  }
  return { identity, user: identity.user };
}

export async function getGuestUser(db: D1Database): Promise<UserRow> {
  const row = await db.prepare("SELECT * FROM users WHERE id = 'usr_guest'").first<UserRow>();
  if (!row) {
    throw new ApiError(500, "GUEST_USER_MISSING", "访客档案尚未初始化，请先执行 D1 迁移。");
  }
  return row;
}

export async function listDevUsers(db: D1Database): Promise<DevUser[]> {
  const result = await db
    .prepare(
      `SELECT email, display_name, role FROM users
       WHERE email LIKE '%@terra-lens.test'
       ORDER BY CASE role WHEN 'admin' THEN 0 WHEN 'reviewer' THEN 1 WHEN 'visitor' THEN 2 ELSE 3 END, display_name
       LIMIT 20`,
    )
    .all<{ email: string; display_name: string; role: Role }>();
  return result.results.map((row) => ({
    email: row.email,
    displayName: row.display_name,
    role: row.role,
  }));
}
