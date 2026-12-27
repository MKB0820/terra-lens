import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { APIRequestContext, Page } from "@playwright/test";

export const DEMO_IMAGE_BUFFER = readFileSync(resolve("public/demo/egret-1200.jpg"));

export function devHeaders(email?: string): Record<string, string> {
  return email ? { "X-Dev-User-Email": email } : {};
}

export async function gotoHome(page: Page): Promise<void> {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(900);
}

export async function signInAsDev(page: Page, email: string): Promise<void> {
  await page.goto("/");
  await page.evaluate((value) => {
    window.localStorage.setItem("terra-lens:dev-email", value);
  }, email);
}

export async function scrollSectionToTop(page: Page, selector: string, offset = 58): Promise<void> {
  await page.evaluate(
    ({ targetSelector, topOffset }) => {
      const element = document.querySelector(targetSelector);
      if (!element) return;
      const top = element.getBoundingClientRect().top + window.scrollY - topOffset;
      window.scrollTo(0, top);
    },
    { targetSelector: selector, topOffset: offset },
  );
}

export async function createPendingPhoto(
  request: APIRequestContext,
  title: string,
  email?: string,
): Promise<{ id: string; imageId: string; title: string }> {
  const headers = { "Content-Type": "application/json", ...devHeaders(email) };
  const intentResponse = await request.post("/api/upload-url", {
    headers,
    data: {
      turnstileToken: "dev-bypass",
      filename: "e2e-egret.jpg",
      contentType: "image/jpeg",
      size: DEMO_IMAGE_BUFFER.byteLength,
      collectionId: null,
    },
  });
  if (intentResponse.status() !== 201) {
    throw new Error(`upload-url failed: ${intentResponse.status()} ${await intentResponse.text()}`);
  }
  const intent = (await intentResponse.json()) as { imageId: string; uploadURL: string };
  const direct = await request.post(intent.uploadURL, {
    multipart: {
      file: { name: "e2e-egret.jpg", mimeType: "image/jpeg", buffer: DEMO_IMAGE_BUFFER },
    },
  });
  if (!direct.ok()) {
    throw new Error(`direct upload failed: ${direct.status()} ${await direct.text()}`);
  }
  const confirmResponse = await request.post("/api/photos/confirm", {
    headers,
    data: {
      imageId: intent.imageId,
      title,
      speciesName: "大白鹭 · Ardea alba",
      location: "若尔盖 · 花湖湿地",
      shotAt: "2026-09-14",
      exif: { camera: "Nikon Z8", lens: "400mm", aperture: "f/4", shutter: "1/1600s", iso: "ISO 640" },
      collectionId: null,
      width: 1200,
      height: 800,
    },
  });
  if (confirmResponse.status() !== 201) {
    throw new Error(`confirm failed: ${confirmResponse.status()} ${await confirmResponse.text()}`);
  }
  const confirmed = (await confirmResponse.json()) as { photo: { id: string; title: string } };
  return { id: confirmed.photo.id, imageId: intent.imageId, title: confirmed.photo.title };
}
