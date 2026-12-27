#!/usr/bin/env node
/**
 * Provision the three predefined Cloudflare Images variants used by Terra Lens.
 *
 * Required environment variables:
 *   CLOUDFLARE_ACCOUNT_ID  — your Cloudflare account ID
 *   CLOUDFLARE_API_TOKEN   — API token with "Images Read" + "Images Write"
 *
 * Optional:
 *   FLEXIBLE_VARIANTS=true — also enable flexible variants, required if you set
 *                            IMAGE_DELIVERY_MODE=flexible in wrangler.jsonc
 *
 * Usage:
 *   node scripts/provision-images.mjs
 *   FLEXIBLE_VARIANTS=true node scripts/provision-images.mjs
 *
 * Technical note (Cloudflare API as of 2026):
 *   Predefined named variants accept width / height / fit / metadata only.
 *   Hosted Images automatically negotiate AVIF / WebP per Accept header, which
 *   is Cloudflare's "format=auto" behavior for hosted images. A per-variant
 *   `quality` field is NOT exposed by the named-variant API. If you need the
 *   exact q=75 / 82 / 88 targets from the brief, pass FLEXIBLE_VARIANTS=true,
 *   set IMAGE_DELIVERY_MODE=flexible, and deploy; the Worker will then emit
 *   flexible variant URLs such as w=400,q=75,fit=scale-down,f=auto.
 */

const ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
const API_TOKEN = process.env.CLOUDFLARE_API_TOKEN?.trim();
const FLEXIBLE = /^(1|true|yes)$/i.test(process.env.FLEXIBLE_VARIANTS ?? "");

if (!ACCOUNT_ID || !API_TOKEN) {
  console.error(
    "Missing CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_API_TOKEN.\n" +
      "Create an API token with Images Read + Images Write and run:\n" +
      "  CLOUDFLARE_ACCOUNT_ID=... CLOUDFLARE_API_TOKEN=... node scripts/provision-images.mjs",
  );
  process.exit(2);
}

const API_ROOT = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/images/v1`;

/**
 * Named variants: widths 400 / 1200 / 2400. A very tall bounding box plus
 * fit=scale-down preserves the aspect ratio for both landscape and portrait
 * photographs (height 9999 is Cloudflare's maximum allowed variant dimension).
 */
const VARIANTS = [
  { id: "thumb", width: 400, quality: 75 },
  { id: "card", width: 1200, quality: 82 },
  { id: "hero", width: 2400, quality: 88 },
];

async function api(method, path, body) {
  const response = await fetch(`${API_ROOT}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${API_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = { success: false, errors: [{ message: text.slice(0, 400) }] };
  }
  if (!response.ok || payload.success === false) {
    const messages = Array.isArray(payload.errors)
      ? payload.errors.map((error) => `${error.code ?? ""} ${error.message ?? ""}`.trim()).join("; ")
      : "";
    throw new Error(`${method} ${path} failed (${response.status}): ${messages || text.slice(0, 300)}`);
  }
  return payload;
}

async function run() {
  console.log(`Provisioning Cloudflare Images variants for account ${ACCOUNT_ID.slice(0, 4)}…`);
  const listed = await api("GET", "/variants");
  const existingIds = new Set((listed.result?.variants ?? []).map((variant) => variant.id));

  for (const variant of VARIANTS) {
    const options = {
      fit: "scale-down",
      width: variant.width,
      height: 9999,
      metadata: "none",
    };
    if (existingIds.has(variant.id)) {
      await api("PATCH", `/variants/${variant.id}`, { options });
      console.log(`  updated ${variant.id.padEnd(5)}  →  width ${variant.width}px, fit=scale-down`);
    } else {
      await api("POST", "/variants", {
        id: variant.id,
        options,
        neverRequireSignedURLs: true,
      });
      console.log(`  created ${variant.id.padEnd(5)}  →  width ${variant.width}px, fit=scale-down`);
    }
  }

  if (FLEXIBLE) {
    await api("PATCH", "/config", { flexible_variants: true });
    console.log("Flexible variants enabled. Set IMAGE_DELIVERY_MODE=flexible before deploying.");
    for (const variant of VARIANTS) {
      console.log(
        `  ${variant.id.padEnd(5)} flexible URL segment: w=${variant.width},q=${variant.quality},fit=scale-down,f=auto`,
      );
    }
  }

  console.log("\nDone.");
  console.log("Hosted named variants negotiate AVIF/WebP automatically (format=auto behavior).");
  console.log("Set IMAGES_DELIVERY_BASE=https://imagedelivery.net/<ACCOUNT_HASH> in wrangler.jsonc vars.");
  if (!FLEXIBLE) {
    console.log(
      "Exact q=75/82/88 encoding needs flexible variants: rerun with FLEXIBLE_VARIANTS=true and use IMAGE_DELIVERY_MODE=flexible.",
    );
  }
}

run().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
