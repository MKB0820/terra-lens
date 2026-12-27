import { expect, test } from "@playwright/test";
import { devHeaders } from "./helpers";

test.describe("Upload page", () => {
  test("a failed site config stays visible after identity succeeds", async ({ page }) => {
    await page.route("**/api/config", (route) =>
      route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ error: { code: "CONFIG_UNAVAILABLE", message: "站点配置暂时不可用" } }),
      }),
    );
    await page.goto("/upload", { waitUntil: "networkidle" });
    await expect(page.locator(".upload-form")).toBeVisible();
    await expect(page.locator(".form-alert[role=alert]")).toContainText("站点配置载入失败：站点配置暂时不可用");
    await expect(page.locator("#upload-title")).toBeVisible();
  });

  test("Turnstile-aware direct upload writes a pending record and resets the form", async ({
    page,
    request,
  }) => {
    const title = `E2E 上传流程 ${Date.now()}`;
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    await page.goto("/upload");
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByRole("heading", { name: /把你的看见/ })).toBeVisible();
    await expect(page.locator(".turnstile-dev")).toContainText("本地开发");

    await page.getByLabel(/作品标题/).fill(title);
    await page.getByLabel(/物种名称/).fill("夜鹭 · Nycticorax nycticorax");
    await page.getByLabel(/拍摄地点/).fill("若尔盖 · 黑河牧场");
    await page.getByLabel(/拍摄日期/).fill("2026-09-15");
    await page.getByLabel(/加入作品集/).selectOption("col_mist_line");
    await page.locator("#upload-file").setInputFiles("public/demo/heron-1200.jpg");
    await expect(page.locator(".upload-preview")).toContainText("heron-1200.jpg");
    await page.locator(".exif-details summary").click();
    await page.getByLabel("相机", { exact: true }).fill("Nikon Z8");
    await page.getByLabel("镜头", { exact: true }).fill("NIKKOR Z 400mm f/4.5 VR S");
    await page.getByLabel("光圈", { exact: true }).fill("f/4.5");
    await page.getByLabel("快门", { exact: true }).fill("1/1000s");
    await page.getByLabel("感光度", { exact: true }).fill("ISO 800");

    const submit = page.locator(".btn--submit");
    await expect(submit).toBeEnabled();
    await submit.click();
    const success = page.locator(".upload-success");
    await expect(success).toBeVisible({ timeout: 20_000 });
    await expect(success).toContainText("送入待审队列");
    await expect(success).toContainText(title);
    await expect(success).toContainText("待审核");

    // Pending photo is visible to reviewers, linked to the chosen collection, and absent publicly.
    const queue = (await (
      await request.get("/api/review/queue", { headers: devHeaders("reviewer@terra-lens.test") })
    ).json()) as {
      photos: Array<{ title: string; collection: { slug: string } | null; exif: Record<string, string> }>;
    };
    const uploaded = queue.photos.find((photo) => photo.title === title);
    expect(uploaded).toBeTruthy();
    expect(uploaded?.collection?.slug).toBe("south-of-the-mist-line");
    expect(uploaded?.exif.camera).toBe("Nikon Z8");
    expect(uploaded?.exif.lens).toBe("NIKKOR Z 400mm f/4.5 VR S");

    const publicPhotos = (await (await request.get("/api/photos?limit=24")).json()) as {
      photos: Array<{ title: string }>;
    };
    expect(publicPhotos.photos.some((photo) => photo.title === title)).toBe(false);

    // The success view scrolls to its top (so the result heading is in view).
    await expect(success.locator("h2")).toBeInViewport();

    // "Submit another" returns to a clean form with a fresh Turnstile step.
    await page.getByRole("button", { name: /再提交一张/ }).click();
    await expect(page.locator(".upload-form")).toBeVisible();
    await expect(page.locator("#upload-title")).toHaveValue("");
    await expect(page.locator(".upload-preview")).toHaveCount(0);
    await expect(page.locator(".turnstile-dev")).toBeVisible();
    expect(pageErrors).toEqual([]);
  });
});
