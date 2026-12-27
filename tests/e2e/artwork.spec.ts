import { expect, test } from "@playwright/test";

test.describe("Artwork record — the digital exhibition room", () => {
  test("real metadata, EXIF, collapsible dossier and pure-image mode", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await page.goto("/photos/ph_egret", { waitUntil: "networkidle" });
    await expect(page.locator(".artwork__title")).toHaveText("雾中涉水");
    await expect(page.locator(".artwork__species")).toHaveText("大白鹭 · Ardea alba");
    await expect(page.locator(".artwork__photographer")).toContainText("林知遥");
    await expect(page.locator(".artwork__collection")).toHaveText(/雾线以南/);
    await expect(page.locator(".artwork__collection")).toHaveAttribute("href", "/collections/south-of-the-mist-line");
    await expect(page.locator(".artwork__image")).toHaveClass(/is-loaded/);
    await expect(page.locator(".artwork__image .tl-image__img")).toHaveCSS("opacity", "1");
    await expect(page.locator(".artwork__image .tl-image__img")).toHaveCSS("object-fit", "contain");
    await expect(page.locator(".artwork__breadcrumb")).toContainText("探索影像");
    await expect(page.locator(".artwork__title")).toBeVisible();

    // Facts and EXIF are exactly the seeded fields; nothing is invented.
    const facts = page.locator(".artwork__facts > div");
    await expect(facts.filter({ hasText: "拍摄地点" })).toContainText("若尔盖 · 花湖湿地");
    await expect(facts.filter({ hasText: "拍摄日期" })).toContainText("2026 年 9 月 14 日");
    await expect(facts.filter({ hasText: "档案编号" })).toContainText("EGRET");
    const exifRows = page.locator(".artwork__exif dl > div");
    await expect(exifRows).toHaveCount(5);
    await expect(exifRows.filter({ hasText: "相机" })).toContainText("Sony α1 II");
    await expect(exifRows.filter({ hasText: "镜头" })).toContainText("FE 600mm F4 GM OSS");
    await expect(exifRows.filter({ hasText: "光圈" })).toContainText("f/4");
    await expect(exifRows.filter({ hasText: "快门" })).toContainText("1/1600s");
    await expect(exifRows.filter({ hasText: "感光度" })).toContainText("ISO 640");

    // No invented narrative description: the page only carries title/species/collection + facts.
    await expect(page.locator(".artwork__info")).not.toContainText("作品描述");

    // Collapse dossier.
    await page.getByRole("button", { name: "收起档案信息" }).click();
    await expect(page.locator(".artwork__info")).toHaveCount(0);
    await expect(page.locator(".artwork")).toHaveClass(/artwork--info-closed/);
    await page.getByRole("button", { name: "展开档案信息" }).click();
    await expect(page.locator(".artwork__info")).toBeVisible();

    // Pure image mode removes everything except the work and its stage bar.
    await page.getByRole("button", { name: "纯影像模式" }).click();
    await expect(page.locator(".artwork")).toHaveClass(/artwork--immersive/);
    await expect(page.locator(".artwork__info")).toHaveCount(0);
    await expect(page.locator(".artwork-related")).toBeHidden();
    await expect(page.locator(".artwork__breadcrumb")).toBeHidden();
    await page.getByRole("button", { name: "退出纯影像" }).click();
    await expect(page.locator(".artwork__info")).toBeVisible();
    await expect(page.locator(".artwork__image .tl-image__img")).toHaveCSS("opacity", "1");
    expect(errors).toEqual([]);
  });

  test("related works are computed from real attributes; prev/next and missing-record states work", async ({ page }) => {
    await page.goto("/photos/ph_egret", { waitUntil: "networkidle" });
    await expect(page.locator(".artwork__title")).toHaveText("雾中涉水");
    const related = page.locator(".artwork-related .plate-card");
    await expect(related).toHaveCount(3);
    const relatedTitles = await related.locator(".plate-card__caption-title").allInnerTexts();
    expect(relatedTitles).toEqual(expect.arrayContaining(["芦苇边的哨兵", "霜地上的鹤", "浅滩上的红额"]));
    await expect(page.locator(".artwork-related__head")).toContainText("同一场策展专题");

    // Related cards are real links to their own artwork records.
    await related.filter({ hasText: "芦苇边的哨兵" }).locator(".plate-card__hit").click();
    await page.waitForURL("**/photos/ph_heron");
    await expect(page.locator(".artwork__title")).toHaveText("芦苇边的哨兵");
    await expect(page.locator(".artwork__facts > div").filter({ hasText: "拍摄地点" })).toContainText("若尔盖 · 黑河牧场");
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    // Prev / next links follow the published order of the exhibition; each points at a real record.
    const steps = page.locator(".artwork__step");
    expect(await steps.count()).toBeGreaterThanOrEqual(1);
    for (const href of await steps.evaluateAll((els) => els.map((el) => el.getAttribute("href")))) {
      expect(href).toMatch(/^\/photos\/ph_[a-z_]+$/);
    }

    // Portrait artwork keeps its own layout class and complete contain image.
    await page.goto("/photos/ph_crane_meadow", { waitUntil: "networkidle" });
    await expect(page.locator(".artwork")).toHaveClass(/artwork--portrait/);
    await expect(page.locator(".artwork__title")).toHaveText("浅滩上的红额");
    await expect(page.locator(".artwork__image")).toHaveClass(/is-loaded/);
    const ratio = await page.locator(".artwork__image .tl-image__img").evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return rect.height / rect.width;
    });
    expect(ratio).toBeGreaterThan(1.1);

    // Unknown or non-public ids land in a designed missing-record state, not a crash.
    await page.goto("/photos/not-a-real-photo", { waitUntil: "networkidle" });
    await expect(page.locator(".artwork-missing h1")).toContainText("这份影像档案尚未公开");
    await expect(page.locator(".artwork-missing .hero__cta")).toHaveAttribute("href", "/explore");
  });

  test("share copies the real canonical URL and reports success to assistive tech", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.addInitScript(() => {
      try {
        Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
      } catch {
        // Some builds expose non-configurable share; the clipboard fallback is still valid if Web Share is absent.
      }
    });
    await page.goto("/photos/ph_egret", { waitUntil: "networkidle" });
    const shareButton = page.locator(".artwork__share");
    await shareButton.click();
    await expect(shareButton).toContainText("链接已复制");
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    expect(clip).toBe("http://127.0.0.1:8788/photos/ph_egret");
    await expect(page.locator(".artwork__info [role=status]")).toContainText("作品链接已复制");
  });
});
