import type { ImageUrls } from "../shared/types";
import type { Env } from "./env";
import { ApiError } from "./http";

const DEMO_SLUG_RE = /^[a-z0-9-]+$/;

function deliveryBase(env: Env): string {
  const configured = (env.IMAGES_DELIVERY_BASE ?? "").trim().replace(/\/+$/, "");
  if (configured) return configured;
  if (env.ENVIRONMENT === "development") return "/__cf_local/imagedelivery";
  throw new ApiError(
    503,
    "IMAGE_DELIVERY_NOT_CONFIGURED",
    "图片交付域名尚未配置，请设置 IMAGES_DELIVERY_BASE。",
  );
}

/**
 * Build delivery URLs for the three predefined variants.
 *
 * Production default ("named"):   <base>/<imageId>/{thumb|card|hero}
 * Optional ("flexible"):          <base>/<imageId>/w=400,q=75,fit=scale-down,f=auto
 *
 * Hosted named variants already negotiate AVIF/WebP (format=auto is their
 * default) but the Cloudflare API does not expose a quality field for named
 * variants. Enable flexible variants and set IMAGE_DELIVERY_MODE=flexible when
 * exact q=75/82/88 encoding is required. See docs/CLOUDFLARE_SETUP.md.
 */
export function buildImageUrls(env: Env, imageId: string): ImageUrls {
  if (imageId.startsWith("demo:")) {
    const slug = imageId.slice("demo:".length);
    if (!DEMO_SLUG_RE.test(slug)) {
      throw new ApiError(500, "INVALID_DEMO_IMAGE_ID", "演示图片标识无效。");
    }
    return {
      thumb: `/demo/${slug}-400.jpg`,
      card: `/demo/${slug}-1200.jpg`,
      hero: `/demo/${slug}-2000.jpg`,
    };
  }

  const base = deliveryBase(env);
  const id = encodeURIComponent(imageId);
  if (env.IMAGE_DELIVERY_MODE === "flexible" && env.ENVIRONMENT !== "development") {
    return {
      thumb: `${base}/${id}/w=400,q=75,fit=scale-down,f=auto`,
      card: `${base}/${id}/w=1200,q=82,fit=scale-down,f=auto`,
      hero: `${base}/${id}/w=2400,q=88,fit=scale-down,f=auto`,
    };
  }
  return {
    thumb: `${base}/${id}/thumb`,
    card: `${base}/${id}/card`,
    hero: `${base}/${id}/hero`,
  };
}

/**
 * Archive the original bytes in R2 after a confirmed upload. The stream comes
 * from the Cloudflare Images binding, not from a client request body, so the
 * Worker never buffers the user's upload in memory. On success the photo row's
 * r2_key is attached; on failure it stays NULL and can be retried safely.
 */
export async function archiveOriginalToR2(
  env: Env,
  imageId: string,
  photoId: string,
): Promise<boolean> {
  if (!env.UPLOADS || !env.IMAGES?.hosted) return false;
  try {
    const stream = await env.IMAGES.hosted.image(imageId).bytes();
    if (!stream) return false;
    const r2Key = `originals/${imageId}`;
    const stored = await env.UPLOADS.put(r2Key, stream, {
      httpMetadata: {
        contentType: "application/octet-stream",
        cacheControl: "private, max-age=0, no-store",
      },
      customMetadata: {
        source: "cloudflare-images-binding",
        imageId,
        photoId,
      },
    });
    if (!stored) return false;
    await env.DB.prepare("UPDATE photos SET r2_key = ? WHERE id = ? AND r2_key IS NULL")
      .bind(r2Key, photoId)
      .run();
    return true;
  } catch (error) {
    console.error("[terra-lens] R2 original archival failed", { imageId, photoId, error });
    return false;
  }
}
