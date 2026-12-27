import type { ApiErrorPayload } from "../../shared/types";

const DEV_EMAIL_KEY = "terra-lens:dev-email";

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getDevEmail(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(DEV_EMAIL_KEY);
  } catch {
    return null;
  }
}

export function setDevEmail(email: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (email) window.localStorage.setItem(DEV_EMAIL_KEY, email);
    else window.localStorage.removeItem(DEV_EMAIL_KEY);
  } catch {
    // Storage may be disabled; local identity switching will simply not persist.
  }
}

export function apiHeaders(extra?: HeadersInit): Headers {
  const headers = new Headers(extra);
  const devEmail = getDevEmail();
  // Ignored by production Workers: only honored for loopback + ENVIRONMENT=development.
  if (devEmail && !headers.has("X-Dev-User-Email")) {
    headers.set("X-Dev-User-Email", devEmail);
  }
  return headers;
}

async function parseResponse<T>(response: Response): Promise<T> {
  if (response.ok) {
    return (await response.json()) as T;
  }
  let payload: Partial<ApiErrorPayload> | null = null;
  try {
    payload = (await response.json()) as Partial<ApiErrorPayload>;
  } catch {
    // Non-JSON error body (for example from a gateway).
  }
  throw new ApiClientError(
    response.status,
    payload?.error?.code ?? `HTTP_${response.status}`,
    payload?.error?.message ?? `请求失败（${response.status}）`,
    payload?.error?.details,
  );
}

export async function apiGet<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      credentials: "same-origin",
      ...init,
      method: "GET",
      headers: apiHeaders(init.headers),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiClientError(0, "NETWORK_ERROR", "网络连接中断，请检查连接后重试。");
  }
  return parseResponse<T>(response);
}

export async function apiSend<T>(
  path: string,
  method: "POST" | "PATCH" | "PUT" | "DELETE",
  body?: unknown,
  init: RequestInit = {},
): Promise<T> {
  const headers = apiHeaders(init.headers);
  let requestBody: BodyInit | undefined;
  if (body !== undefined) {
    headers.set("Content-Type", "application/json");
    requestBody = JSON.stringify(body);
  }
  let response: Response;
  try {
    response = await fetch(path, {
      credentials: "same-origin",
      ...init,
      method,
      headers,
      body: requestBody,
    });
  } catch {
    throw new ApiClientError(0, "NETWORK_ERROR", "网络连接中断，请检查连接后重试。");
  }
  return parseResponse<T>(response);
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}
