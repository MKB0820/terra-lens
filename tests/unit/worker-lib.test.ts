import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import type { Env } from "../../src/worker/env";
import { ApiError, assertSameOrigin, readJson } from "../../src/worker/http";
import { buildImageUrls } from "../../src/worker/images";
import { verifyAccessJwt, getBootstrapAdmins, isLocalHostname } from "../../src/worker/auth";
import { verifyTurnstile } from "../../src/worker/turnstile";
import { handleStudioMe } from "../../src/worker/routes/public";
import {
  validateConfirmPhoto,
  validateFeaturedPatch,
  validateReorder,
  validateReviewAction,
  validateSlug,
  validateUploadIntent,
} from "../../src/worker/validation";

const baseEnv = {
  IMAGES_DELIVERY_BASE: "https://imagedelivery.net/TEST_HASH",
  IMAGE_DELIVERY_MODE: "named",
  ENVIRONMENT: "production",
} as Env;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("request helpers", () => {
  const endpoint = "https://terra-lens.example.org/api/test";

  it("parses a JSON body delivered across multiple stream chunks", async () => {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('{"title":"'));
        controller.enqueue(encoder.encode("晨雾"));
        controller.enqueue(encoder.encode('","count":3}'));
        controller.close();
      },
    });
    const request = new Request(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: stream,
      duplex: "half",
    } as RequestInit);
    await expect(readJson(request)).resolves.toEqual({ title: "晨雾", count: 3 });
  });

  it("cancels oversized chunked bodies without a Content-Length header", async () => {
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let index = 0; index < 8; index += 1) controller.enqueue(new Uint8Array(16));
      },
      cancel() {
        cancelled = true;
      },
    });
    const request = new Request(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: stream,
      duplex: "half",
    } as RequestInit);
    expect(request.headers.get("content-length")).toBeNull();
    await expect(readJson(request, 32)).rejects.toMatchObject({ status: 413, code: "PAYLOAD_TOO_LARGE" });
    expect(cancelled).toBe(true);
  });

  it("keeps the empty-body and declared-oversize checks", async () => {
    const empty = new Request(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
    });
    await expect(readJson(empty)).rejects.toMatchObject({ status: 400, code: "INVALID_JSON" });
    const declared = new Request(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json", "content-length": "9999" },
    });
    await expect(readJson(declared, 64)).rejects.toMatchObject({ status: 413, code: "PAYLOAD_TOO_LARGE" });
  });

  it("compares the complete origin including scheme and rejects cross-site writes", () => {
    expect(() =>
      assertSameOrigin(
        new Request(endpoint, { method: "POST", headers: { origin: "https://terra-lens.example.org" } }),
      ),
    ).not.toThrow();
    expect(() =>
      assertSameOrigin(
        new Request(endpoint, { method: "POST", headers: { origin: "http://terra-lens.example.org" } }),
      ),
    ).toThrowError(expect.objectContaining({ status: 403, code: "ORIGIN_MISMATCH" }));
    expect(() =>
      assertSameOrigin(
        new Request(endpoint, {
          method: "POST",
          headers: { origin: "https://terra-lens.example.org.evil.example" },
        }),
      ),
    ).toThrowError(expect.objectContaining({ status: 403, code: "ORIGIN_MISMATCH" }));
    expect(() =>
      assertSameOrigin(new Request(endpoint, { method: "POST", headers: { origin: "not a url" } })),
    ).toThrowError(expect.objectContaining({ status: 403, code: "INVALID_ORIGIN" }));
    expect(() =>
      assertSameOrigin(
        new Request(endpoint, { method: "POST", headers: { "sec-fetch-site": "cross-site" } }),
      ),
    ).toThrowError(expect.objectContaining({ status: 403, code: "CROSS_SITE_REQUEST" }));
  });
});

describe("Cloudflare Images delivery URLs", () => {
  it("maps seeded demo ids to local variant files", () => {
    expect(buildImageUrls(baseEnv, "demo:egret")).toEqual({
      thumb: "/demo/egret-400.jpg",
      card: "/demo/egret-1200.jpg",
      hero: "/demo/egret-2000.jpg",
    });
  });

  it("builds named variant URLs and trims a trailing slash on the base", () => {
    const env = { ...baseEnv, IMAGES_DELIVERY_BASE: "https://imagedelivery.net/HASH/" } as Env;
    expect(buildImageUrls(env, "abc-123")).toEqual({
      thumb: "https://imagedelivery.net/HASH/abc-123/thumb",
      card: "https://imagedelivery.net/HASH/abc-123/card",
      hero: "https://imagedelivery.net/HASH/abc-123/hero",
    });
  });

  it("emits quality-controlled flexible variant URLs when requested", () => {
    const env = { ...baseEnv, IMAGE_DELIVERY_MODE: "flexible" } as Env;
    const urls = buildImageUrls(env, "upload-id");
    expect(urls.thumb).toContain("w=400,q=75,fit=scale-down,f=auto");
    expect(urls.card).toContain("w=1200,q=82,fit=scale-down,f=auto");
    expect(urls.hero).toContain("w=2400,q=88,fit=scale-down,f=auto");
  });

  it("uses the local Images mock path in development when no base is configured", () => {
    const env = {
      ...baseEnv,
      ENVIRONMENT: "development",
      IMAGES_DELIVERY_BASE: "",
    } as Env;
    expect(buildImageUrls(env, "id-1").card).toBe("/__cf_local/imagedelivery/id-1/card");
  });

  it("fails closed in production when delivery base is missing", () => {
    const env = { ...baseEnv, IMAGES_DELIVERY_BASE: "" } as Env;
    expect(() => buildImageUrls(env, "id-1")).toThrowError(
      expect.objectContaining({ code: "IMAGE_DELIVERY_NOT_CONFIGURED", status: 503 }),
    );
  });
});

describe("input validation", () => {
  it("normalizes a valid upload intent and rejects dangerous names/types/sizes", () => {
    const valid = validateUploadIntent({
      turnstileToken: "token",
      filename: "egret.jpg",
      contentType: "IMAGE/JPEG",
      size: 120_000,
      collectionId: "col_mist_line",
    });
    expect(valid.contentType).toBe("image/jpeg");
    expect(valid.collectionId).toBe("col_mist_line");

    expect(() =>
      validateUploadIntent({ turnstileToken: "t", filename: "../x.jpg", contentType: "image/jpeg", size: 1 }),
    ).toThrowError(ApiError);
    expect(() =>
      validateUploadIntent({ turnstileToken: "t", filename: "x.svg", contentType: "image/svg+xml", size: 1 }),
    ).toThrowError(expect.objectContaining({ code: "UNSUPPORTED_FILE_TYPE" }));
    expect(() =>
      validateUploadIntent({
        turnstileToken: "t",
        filename: "big.jpg",
        contentType: "image/jpeg",
        size: 11 * 1024 * 1024,
      }),
    ).toThrowError(expect.objectContaining({ code: "FILE_TOO_LARGE" }));
  });

  it("validates confirm payloads and keeps only whitelisted EXIF keys", () => {
    const parsed = validateConfirmPhoto({
      imageId: "abc12345-1234-1234-1234-1234567890ab",
      title: "  晨雾里的白鹭  ",
      speciesName: "大白鹭 · Ardea alba",
      location: "若尔盖 · 花湖湿地",
      shotAt: "2026-09-14",
      exif: {
        camera: "Nikon Z8",
        lens: "400mm",
        aperture: "f/4",
        shutter: "1/1600s",
        iso: "ISO 640",
        secret: "should be dropped",
      },
      width: 2400,
      height: 1600,
      collectionId: "col_mist_line",
    });
    expect(parsed.title).toBe("晨雾里的白鹭");
    expect(parsed.exif).toEqual({
      camera: "Nikon Z8",
      lens: "400mm",
      aperture: "f/4",
      shutter: "1/1600s",
      iso: "ISO 640",
    });
    expect("secret" in (parsed.exif ?? {})).toBe(false);
    expect(parsed.width).toBe(2400);

    expect(() =>
      validateConfirmPhoto({
        imageId: "abc12345",
        title: "x",
        speciesName: "y",
        location: "z",
      }),
    ).toThrowError(ApiError);
    expect(() =>
      validateConfirmPhoto({
        imageId: "abc12345",
        title: "有效标题",
        speciesName: "有效物种",
        location: "有效地点",
        shotAt: "2026-02-31",
      }),
    ).toThrowError(expect.objectContaining({ code: "VALIDATION_ERROR" }));
  });

  it("requires a note when rejecting and validates featured/admin patches", () => {
    expect(() => validateReviewAction({ action: "reject" })).toThrowError(ApiError);
    expect(validateReviewAction({ action: "reject", note: "主体细节不足" })).toEqual({
      action: "reject",
      note: "主体细节不足",
    });
    expect(validateReviewAction({ action: "approve" }).note).toBeNull();

    expect(validateFeaturedPatch({ featured: true })).toEqual({ featured: true });
    expect(validateFeaturedPatch({ featured: false })).toEqual({ featured: false });
    expect(() => validateFeaturedPatch({})).toThrowError(ApiError);
    expect(() => validateFeaturedPatch({ featured: false, featuredOrder: 2 })).toThrowError(ApiError);
    expect(() => validateFeaturedPatch({ featured: true, featuredOrder: null })).toThrowError(ApiError);
    expect(() => validateFeaturedPatch({ featured: "yes" })).toThrowError(ApiError);
  });

  it("rejects duplicate reorder ids and invalid slugs", () => {
    expect(validateReorder({ ids: ["col_a", "col_b"] })).toEqual(["col_a", "col_b"]);
    expect(() => validateReorder({ ids: ["col_a", "col_a"] })).toThrowError(ApiError);
    expect(() => validateReorder({ ids: [] })).toThrowError(ApiError);
    expect(validateSlug("south-of-the-mist-line")).toBe("south-of-the-mist-line");
    expect(() => validateSlug("South Of Mist")).toThrowError(ApiError);
    expect(() => validateSlug("abc--def")).toThrowError(ApiError);
  });
});

describe("Turnstile verification", () => {
  const baseOptions = { expectedHostname: "terra-lens.example.org", remoteIp: "203.0.113.5" };

  it("accepts only the local bypass token when explicitly enabled", async () => {
    const env = { ENVIRONMENT: "production" } as Env;
    const bypass = await verifyTurnstile(env, "dev-bypass", { ...baseOptions, devBypass: true });
    expect(bypass.success).toBe(true);
    expect(bypass.bypassed).toBe(true);
    const notBypassed = await verifyTurnstile(env, "dev-bypass", baseOptions);
    // No secret configured => cannot pass in production mode.
    expect(notBypassed.success).toBe(false);
    expect(notBypassed.codes).toContain("missing-secret");
  });

  it("fails closed without a secret or token", async () => {
    const noSecret = await verifyTurnstile({} as Env, "token", baseOptions);
    expect(noSecret.success).toBe(false);
    expect(noSecret.codes).toContain("missing-secret");
    const noToken = await verifyTurnstile({ TURNSTILE_SECRET: "s" } as Env, "", baseOptions);
    expect(noToken.success).toBe(false);
    expect(noToken.codes).toContain("missing-input-response");
  });

  it("requires success, action=upload and a matching hostname", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        success: true,
        action: "upload",
        hostname: "terra-lens.example.org",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const env = { TURNSTILE_SECRET: "secret" } as Env;
    const valid = await verifyTurnstile(env, "a-token", baseOptions);
    expect(valid.success).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    expect(String(init.body)).toContain("response=a-token");
    expect(String(init.body)).toContain("remoteip=203.0.113.5");
  });

  it("rejects action or hostname mismatches even when Siteverify says success", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ success: true, action: "login", hostname: "terra-lens.example.org" })),
    );
    const env = { TURNSTILE_SECRET: "secret" } as Env;
    const wrongAction = await verifyTurnstile(env, "a-token", baseOptions);
    expect(wrongAction.success).toBe(false);
    expect(wrongAction.codes).toContain("action-mismatch");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ success: true, action: "upload", hostname: "evil.example.net" })),
    );
    const wrongHost = await verifyTurnstile(env, "a-token", baseOptions);
    expect(wrongHost.success).toBe(false);
    expect(wrongHost.codes).toContain("hostname-mismatch");
  });

  it("returns a generic failure if Siteverify is unreachable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("network down"))));
    const env = { TURNSTILE_SECRET: "secret" } as Env;
    const result = await verifyTurnstile(env, "a-token", baseOptions);
    expect(result.success).toBe(false);
    expect(result.codes).toEqual(["internal-error"]);
  });
});

describe("Cloudflare Access JWT validation", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  async function makeSignedToken(options: {
    issuer: string;
    audience: string;
    email?: string;
    expiresIn?: string | number;
    omitExpiration?: boolean;
  }) {
    const { publicKey, privateKey } = await generateKeyPair("RS256", { extractable: true });
    const jwk = await exportJWK(publicKey);
    const kid = `kid-${Math.random().toString(36).slice(2)}`;
    const jwksFetch = vi.fn(async () =>
      Response.json({ keys: [{ ...jwk, kid, alg: "RS256", use: "sig" }] }),
    );
    vi.stubGlobal("fetch", jwksFetch);
    const jwt = new SignJWT({ email: options.email ?? "reviewer@example.org", name: "苏禾" })
      .setProtectedHeader({ alg: "RS256", kid })
      .setIssuer(options.issuer)
      .setAudience(options.audience)
      .setIssuedAt();
    if (!options.omitExpiration) jwt.setExpirationTime(options.expiresIn ?? "5m");
    const token = await jwt.sign(privateKey);
    return { token, jwksFetch };
  }

  it("accepts a correctly signed RS256 token with matching issuer and audience", async () => {
    const issuer = `https://team-${Date.now()}.cloudflareaccess.com`;
    const { token } = await makeSignedToken({ issuer, audience: "aud-123" });
    const env = { TEAM_DOMAIN: issuer, POLICY_AUD: "aud-123" } as Env;
    const verified = await verifyAccessJwt(token, env);
    expect(verified).toEqual({ email: "reviewer@example.org", name: "苏禾" });
  });

  it("rejects wrong audience and wrong issuer", async () => {
    const issuer = `https://team-aud-${Date.now()}.cloudflareaccess.com`;
    const { token } = await makeSignedToken({ issuer, audience: "aud-123" });
    await expect(
      verifyAccessJwt(token, { TEAM_DOMAIN: issuer, POLICY_AUD: "another-aud" } as Env),
    ).rejects.toMatchObject({ status: 401, code: "INVALID_ACCESS_TOKEN" });
    await expect(
      verifyAccessJwt(token, {
        TEAM_DOMAIN: "https://other-team.cloudflareaccess.com",
        POLICY_AUD: "aud-123",
      } as Env),
    ).rejects.toMatchObject({ status: 401, code: "INVALID_ACCESS_TOKEN" });
  });

  it("rejects expired tokens", async () => {
    const issuer = `https://team-exp-${Date.now()}.cloudflareaccess.com`;
    const { token } = await makeSignedToken({
      issuer,
      audience: "aud-123",
      expiresIn: Math.floor(Date.now() / 1000) - 60,
    });
    await expect(
      verifyAccessJwt(token, { TEAM_DOMAIN: issuer, POLICY_AUD: "aud-123" } as Env),
    ).rejects.toMatchObject({ status: 401, code: "INVALID_ACCESS_TOKEN" });
  });

  it("rejects signed tokens that omit the exp claim", async () => {
    const issuer = `https://team-no-exp-${Date.now()}.cloudflareaccess.com`;
    const { token } = await makeSignedToken({
      issuer,
      audience: "aud-123",
      omitExpiration: true,
    });
    await expect(
      verifyAccessJwt(token, { TEAM_DOMAIN: issuer, POLICY_AUD: "aud-123" } as Env),
    ).rejects.toMatchObject({ status: 401, code: "INVALID_ACCESS_TOKEN" });
  });

  it("fails closed when Access is not configured", async () => {
    await expect(
      verifyAccessJwt("token", { TEAM_DOMAIN: "", POLICY_AUD: "" } as Env),
    ).rejects.toMatchObject({ status: 503, code: "ACCESS_NOT_CONFIGURED" });
  });

  it("parses bootstrap admin emails and loopback hostnames", () => {
    const admins = getBootstrapAdmins({ BOOTSTRAP_ADMIN_EMAILS: " A@Example.org, b@example.org ,," });
    expect([...admins]).toEqual(["a@example.org", "b@example.org"]);
    expect(isLocalHostname("localhost")).toBe(true);
    expect(isLocalHostname("127.0.0.1")).toBe(true);
    expect(isLocalHostname("terra-lens.example.org")).toBe(false);
    expect(isLocalHostname("localhost.evil.example")).toBe(false);
  });

  it("studio session bootstrap fails closed without Access identity in production", async () => {
    const env = {
      ENVIRONMENT: "production",
      BOOTSTRAP_ADMIN_EMAILS: "",
      DB: {} as D1Database,
    } as Env;
    const request = new Request("https://terra-lens.example.org/api/review/me");
    await expect(handleStudioMe(request, env)).rejects.toMatchObject({
      status: 401,
      code: "AUTH_REQUIRED",
    });
  });

  it("studio session bootstrap returns guest + switcher metadata only under loopback dev bypass", async () => {
    const fakeDb = {
      prepare: () => ({
        all: async () => ({ results: [] }),
      }),
    };
    const env = {
      ENVIRONMENT: "development",
      DEV_AUTH_BYPASS: "true",
      BOOTSTRAP_ADMIN_EMAILS: "",
      DB: fakeDb as unknown as D1Database,
    } as Env;
    const request = new Request("http://localhost:8788/api/review/me");
    const response = await handleStudioMe(request, env);
    expect(response.status).toBe(200);
    const payload = (await response.json()) as {
      authenticated: boolean;
      devBypass: { enabled: boolean };
    };
    expect(payload.authenticated).toBe(false);
    expect(payload.devBypass.enabled).toBe(true);
  });
});
