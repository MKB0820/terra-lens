export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;
  readonly headers?: Record<string, string>;

  constructor(
    status: number,
    code: string,
    message: string,
    options: { details?: Record<string, unknown>; headers?: Record<string, string> } = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = options.details;
    this.headers = options.headers;
  }
}

const API_HEADERS: Record<string, string> = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
};

export function json(data: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(API_HEADERS);
  if (init.headers) {
    new Headers(init.headers).forEach((value, key) => headers.set(key, value));
  }
  return new Response(JSON.stringify(data), { ...init, headers });
}

export function ok(data: unknown, status = 200, init: ResponseInit = {}): Response {
  return json(data, { ...init, status });
}

export function errorResponse(error: unknown): Response {
  if (error instanceof ApiError) {
    return json(
      {
        error: {
          code: error.code,
          message: error.message,
          ...(error.details ? { details: error.details } : {}),
        },
      },
      { status: error.status, headers: error.headers },
    );
  }

  console.error("[terra-lens] unhandled API error", error);
  return json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message: "服务暂时不可用，请稍后再试。",
      },
    },
    { status: 500 },
  );
}

export function methodNotAllowed(allowed: string[]): ApiError {
  return new ApiError(405, "METHOD_NOT_ALLOWED", "该接口不支持此请求方法。", {
    headers: { Allow: allowed.join(", ") },
  });
}

export function notFound(message = "没有找到请求的资源。"): ApiError {
  return new ApiError(404, "NOT_FOUND", message);
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function randomId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replaceAll("-", "").slice(0, 20)}`;
}

export function getClientIp(request: Request): string {
  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded;
  return "127.0.0.1";
}

/**
 * CSRF hardening for cookie-authenticated (Access) and anonymous state-changing
 * requests. Access cookies are SameSite, but we do not rely on that alone.
 */
export function assertSameOrigin(request: Request): void {
  const site = request.headers.get("sec-fetch-site");
  if (site === "cross-site") {
    throw new ApiError(403, "CROSS_SITE_REQUEST", "已拒绝跨站写入请求。");
  }
  const origin = request.headers.get("origin");
  if (origin) {
    let originValue = "";
    try {
      originValue = new URL(origin).origin;
    } catch {
      throw new ApiError(403, "INVALID_ORIGIN", "请求来源无效。");
    }
    if (originValue !== new URL(request.url).origin) {
      throw new ApiError(403, "ORIGIN_MISMATCH", "请求来源与站点不匹配。");
    }
  }
}

export async function readJson(request: Request, maxBytes = 64 * 1024): Promise<unknown> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("application/json")) {
    throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "请求体必须是 application/json。");
  }
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new ApiError(413, "PAYLOAD_TOO_LARGE", "请求内容过大。");
  }
  const raw = await readBoundedText(request, maxBytes);
  if (!raw.trim()) {
    throw new ApiError(400, "INVALID_JSON", "请求体不能为空。");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ApiError(400, "INVALID_JSON", "请求体不是有效的 JSON。");
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ApiError(400, "INVALID_BODY", "请求体必须是一个 JSON 对象。");
  }
  return parsed;
}

/** Read at most `maxBytes` from the stream, never buffering an oversized body. */
async function readBoundedText(request: Request, maxBytes: number): Promise<string> {
  const body = request.body;
  if (!body) return "";
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        // Stop reading as soon as the limit is crossed (also protects against
        // chunked requests with no Content-Length header).
        await reader.cancel().catch(() => undefined);
        throw new ApiError(413, "PAYLOAD_TOO_LARGE", "请求内容过大。");
      }
      chunks.push(value);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // The reader may already be released after cancel()/error.
    }
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

export function asRecord(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new ApiError(400, "INVALID_BODY", "请求体格式无效。");
  }
  return value as Record<string, unknown>;
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function getDailyUploadLimit(env: { UPLOAD_DAILY_LIMIT?: string }): number {
  const parsed = Number(env.UPLOAD_DAILY_LIMIT ?? "30");
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 1000) return 30;
  return parsed;
}
