import type { Env } from "./env";
import { isLocalHostname } from "./auth";

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export interface TurnstileResult {
  success: boolean;
  codes: string[];
  hostname?: string;
  action?: string;
  bypassed?: boolean;
}

interface SiteverifyPayload {
  success?: boolean;
  "error-codes"?: string[];
  hostname?: string;
  action?: string;
  cdata?: string;
  challenge_ts?: string;
}

export function isDevTurnstileBypassAvailable(request: Request, env: Env): boolean {
  return (
    env.ENVIRONMENT === "development" &&
    env.DEV_TURNSTILE_BYPASS === "true" &&
    isLocalHostname(new URL(request.url).hostname)
  );
}

/**
 * Server-side Siteverify. A success requires all of:
 *   success === true, action === "upload", and hostname === request hostname.
 * Tokens are single-use on Cloudflare's side; the SPA also resets its widget
 * after every submission attempt.
 */
export async function verifyTurnstile(
  env: Env,
  token: string,
  options: { remoteIp?: string; expectedHostname: string; devBypass?: boolean },
): Promise<TurnstileResult> {
  if (options.devBypass && token === "dev-bypass") {
    return { success: true, codes: [], bypassed: true, action: "upload", hostname: options.expectedHostname };
  }
  if (!env.TURNSTILE_SECRET) {
    return { success: false, codes: ["missing-secret"] };
  }
  if (!token || token.length > 2048) {
    return { success: false, codes: ["missing-input-response"] };
  }

  let payload: SiteverifyPayload;
  try {
    const body = new URLSearchParams({
      secret: env.TURNSTILE_SECRET,
      response: token,
    });
    if (options.remoteIp) body.set("remoteip", options.remoteIp);
    const response = await fetch(SITEVERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      return { success: false, codes: [`siteverify-http-${response.status}`] };
    }
    payload = (await response.json()) as SiteverifyPayload;
  } catch (error) {
    console.error("[terra-lens] Turnstile Siteverify request failed", error);
    return { success: false, codes: ["internal-error"] };
  }

  const codes = Array.isArray(payload["error-codes"]) ? payload["error-codes"] : [];
  const expectedHostname = options.expectedHostname.trim().toLowerCase();
  const actualHostname = (payload.hostname ?? "").trim().toLowerCase();
  const actionOk = payload.action === "upload";
  const hostnameOk = actualHostname.length > 0 && actualHostname === expectedHostname;
  const success = payload.success === true && actionOk && hostnameOk;

  if (!success) {
    if (payload.success === true && !actionOk) codes.push("action-mismatch");
    if (payload.success === true && !hostnameOk) codes.push("hostname-mismatch");
  }

  return {
    success,
    codes,
    hostname: payload.hostname,
    action: payload.action,
  };
}
