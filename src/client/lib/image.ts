import type { CSSProperties } from "react";
import type { ImageUrls } from "../../shared/types";

/** Predefined Cloudflare Images variants, widest last. */
export function buildSrcSet(urls: ImageUrls): string {
  return `${urls.thumb} 400w, ${urls.card} 1200w, ${urls.hero} 2400w`;
}

export function preloadImage(url: string, timeoutMs = 3500): Promise<void> {
  if (!url || typeof Image === "undefined") return Promise.resolve();
  return new Promise((resolve) => {
    const image = new Image();
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    image.onload = () => {
      if (typeof image.decode === "function") {
        image.decode().then(finish).catch(finish);
      } else {
        finish();
      }
    };
    image.onerror = finish;
    image.src = url;
    window.setTimeout(finish, timeoutMs);
  });
}

export function imageAspectStyle(width: number | null, height: number | null): CSSProperties | undefined {
  if (!width || !height) return undefined;
  const ratio = Math.min(2.2, Math.max(0.55, width / height));
  return { aspectRatio: String(ratio) };
}
