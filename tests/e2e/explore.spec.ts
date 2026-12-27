import { expect, test } from "@playwright/test";

async function gotoExplore(page: import("@playwright/test").Page, query = "") {
  await page.goto(`/explore${query}`, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator(".explore-masonry .plate-card").first()).toBeVisible();
}

test.describe("Explore — the living archive", () => {
  test("filters compose with chips, empty state, clear-all, URL history and back/forward", async ({ page }) => {
    await gotoExplore(page);
    await expect(page.locator(".explore-masonry .plate-card")).toHaveCount(12);
    await expect(page.locator(".explore-filters__count")).toContainText("23");
    await expect(page.locator(".explore-grid-head__shown")).toContainText("12");
    await expect(page.locator(".explore-masonry .tl-image__fallback")).toHaveCount(0);

    const selects = page.locator(".explore-filters__fields select");
    await expect(selects).toHaveCount(4);
    // Species select (third) — real speciesName value from the archive facets.
    await selects.nth(2).selectOption("大白鹭 · Ardea alba");
    await expect(page).toHaveURL(/species=/);
    await expect(page.locator(".explore-masonry .plate-card")).toHaveCount(1);
    await expect(page.locator(".explore-filters .filter-chip")).toContainText("物种：大白鹭 · Ardea alba");
    await expect(page.locator(".explore-masonry .plate-card__caption-title")).toHaveText("雾中涉水");

    // A second filter that leaves no matches: old results do not linger, empty state explains how to recover.
    await selects.nth(1).selectOption("usr_shen");
    await expect(page).toHaveURL(/photographer=usr_shen/);
    await expect(page.locator(".explore-state h2")).toHaveText("没有符合当前条件的影像");
    await expect(page.locator(".explore-filters .filter-chip")).toHaveCount(2);
    await expect(page.locator(".explore-filters__count")).toContainText("0");

    await page.locator(".explore-filters .filter-clear").click();
    await expect(page).toHaveURL(/\/explore$/);
    await expect(page.locator(".explore-masonry .plate-card")).toHaveCount(12);
    await expect(page.locator(".explore-filters .filter-chip")).toHaveCount(0);

    // Collection filter then browser back / forward.
    await selects.nth(0).selectOption("col_tide");
    await expect(page).toHaveURL(/collection=col_tide/);
    await expect(page.locator(".explore-masonry .plate-card")).toHaveCount(5);
    await expect(page.locator(".explore-filters .filter-chip")).toContainText("作品集：潮间带来信");

    await page.goBack();
    await expect(page).toHaveURL(/\/explore$/);
    await expect(page.locator(".explore-masonry .plate-card")).toHaveCount(12);
    await page.goForward();
    await expect(page).toHaveURL(/collection=col_tide/);
    await expect(page.locator(".explore-masonry .plate-card")).toHaveCount(5);
  });

  test("debounced keyword search writes ?q= and can be cleared without a reload", async ({ page }) => {
    await gotoExplore(page);
    const input = page.locator("#explore-search");
    await input.fill("林知遥");
    await expect(page).toHaveURL(/q=/);
    await expect(page.locator(".explore-masonry .plate-card")).toHaveCount(4);
    await expect(page.locator(".explore-filters .filter-chip")).toContainText("关键词：林知遥");
    await expect(page.locator(".explore-filters__count")).toContainText("4");

    await page.locator(".filter-search__clear").click();
    await expect(page).toHaveURL(/\/explore$/);
    await expect(input).toHaveValue("");
    await expect(page.locator(".explore-masonry .plate-card")).toHaveCount(12);

    // Photo-derived facets include species, place, photographer and collection; unknown values yield an explicit empty state with recovery.
    await input.fill("不存在的物种 zzz");
    await expect(page.locator(".explore-state h2")).toHaveText("没有符合当前条件的影像");
    await page.locator(".explore-state .btn").click();
    await expect(page.locator(".explore-masonry .plate-card")).toHaveCount(12);
  });

  test("sorting and load-more paginate the real archive without dropping photos", async ({ page }) => {
    await gotoExplore(page);
    await page.locator(".filter-sort select").selectOption("shot-asc");
    await expect(page).toHaveURL(/sort=shot-asc/);
    await expect(page.locator(".plate-card__caption-title").first()).toHaveText("雪峰的侧影");
    await expect(page.locator(".explore-more__btn")).toContainText("还有 11 帧");

    await page.locator(".explore-more__btn").click();
    await expect(page.locator(".explore-masonry .plate-card")).toHaveCount(23);
    await expect(page.locator(".explore-more__btn")).toHaveCount(0);
    await expect(page.locator(".explore-grid-head__shown")).toContainText("23");
    // Oldest shot is first, newest shot is last in ascending shot-date order.
    await expect(page.locator(".plate-card__caption-title").last()).toHaveText("雾里的两只鹿");

    await page.locator(".filter-sort select").selectOption("featured");
    await expect(page).toHaveURL(/sort=featured/);
    await expect(page.locator(".plate-card")).toHaveCount(12);
    await page.locator(".filter-featured-toggle").first().click();
    await expect(page).toHaveURL(/featured=1/);
    await expect(page.locator(".plate-card")).toHaveCount(12);
    await expect(page.locator(".filter-featured-toggle").first()).toHaveAttribute("aria-pressed", "true");
  });

  test("fullscreen viewer from the gallery: keyboard nav, zoom, pan, reset, info, focus and scroll restore", async ({
    page,
  }) => {
    await gotoExplore(page);
    await page.evaluate(() => window.scrollTo(0, 420));
    await page.waitForTimeout(350);
    const scrollBefore = await page.evaluate(() => window.scrollY);
    expect(scrollBefore).toBeGreaterThan(200);

    const zoomButton = page.locator(".plate-card__zoom").first();
    await zoomButton.click();
    const dialog = page.locator(".tl-lightbox");
    await expect(dialog).toHaveJSProperty("open", true);
    await expect(page.locator(".lb-info__title")).toHaveText("浮木上的歇脚");
    await expect(page.locator(".lb-counter")).toContainText("01");
    await expect(page.locator(".lb-counter")).toContainText("12");
    await expect.poll(() => page.locator(".lb-stage").getAttribute("data-scale")).toBe("1.00");

    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".lb-info__title")).toHaveText("雾里的两只鹿");
    await expect(page.locator(".lb-counter")).toContainText("02");

    const stage = await page.locator(".lb-stage").boundingBox();
    const centerX = stage!.x + stage!.width * 0.42;
    const centerY = stage!.y + stage!.height * 0.42;
    await page.mouse.dblclick(centerX, centerY);
    await expect.poll(async () => Number(await page.locator(".lb-stage").getAttribute("data-scale"))).toBeGreaterThan(2);
    const beforePan = await page.locator(".lb-photo").evaluate((el) => getComputedStyle(el).transform);
    await page.mouse.move(centerX, centerY);
    await page.mouse.down();
    await page.mouse.move(centerX + 55, centerY + 28, { steps: 5 });
    await page.mouse.up();
    const afterPan = await page.locator(".lb-photo").evaluate((el) => getComputedStyle(el).transform);
    expect(afterPan).not.toBe(beforePan);
    // Panning never switches the photo while zoomed.
    await expect(page.locator(".lb-counter")).toContainText("02");

    await page.getByRole("button", { name: "重置缩放" }).click();
    await expect.poll(() => page.locator(".lb-stage").getAttribute("data-scale")).toBe("1.00");
    // The reset control must not drop keyboard focus when it becomes aria-disabled.
    await page.keyboard.press("ArrowLeft");
    await expect(page.locator(".lb-info__title")).toHaveText("浮木上的歇脚");

    await page.getByRole("button", { name: "隐藏作品信息" }).click();
    await expect(page.locator(".lb-info")).not.toHaveClass(/is-open/);
    await page.getByRole("button", { name: "显示作品信息" }).click();
    await expect(page.locator(".lb-info")).toHaveClass(/is-open/);

    // Focus inside the toolbar keeps it from fading.
    await page.getByRole("button", { name: "下一张" }).focus();
    await page.waitForTimeout(3800);
    await expect(page.locator(".lb-toolbar")).not.toHaveClass(/is-idle/);

    await page.getByRole("button", { name: "关闭全屏查看" }).click();
    await expect(dialog).not.toHaveJSProperty("open", true);
    await expect.poll(async () => page.evaluate(() => window.scrollY)).toBe(scrollBefore);
    // Native dialog restores focus to the opener (the plate's zoom control).
    await expect.poll(async () => page.evaluate(() => (document.activeElement as HTMLElement | null)?.getAttribute("aria-label") ?? "")).toContain("全屏查看《浮木上的歇脚》");
  });

  test("viewer share falls back to copying the canonical photo URL, not the explore page URL", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
      try {
        Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
      } catch {
        // Newer Chromium builds may hold clipboard on the prototype; the test below reports that distinctly.
      }
      Object.defineProperty(document, "execCommand", {
        configurable: true,
        value: (command: string) => {
          if (command !== "copy") return false;
          // The open modal <dialog> keeps focus trapped, so the temporary textarea
          // appended to <body> is selected but is not necessarily document.activeElement.
          const field = document.querySelector("textarea");
          (window as unknown as { __copied?: string }).__copied =
            field instanceof HTMLTextAreaElement ? field.value : "";
          return true;
        },
      });
    });
    await gotoExplore(page);
    await page.locator(".plate-card__zoom").first().click();
    const dialog = page.locator(".tl-lightbox");
    await expect(dialog).toHaveJSProperty("open", true);
    await page.getByRole("button", { name: "分享作品" }).click();
    await expect(page.locator(".lb-toast")).toContainText("链接已复制");
    expect(await page.evaluate(() => (window as unknown as { __copied?: string }).__copied)).toBe(
      "http://127.0.0.1:8788/photos/ph_gull",
    );
  });

  test("an image request failure shows a recoverable placeholder and retry restores the photo", async ({ page }) => {
    let blocked = false;
    await page.route("**/demo/gull-*", async (route) => {
      if (!blocked) {
        blocked = true;
        await route.abort();
        return;
      }
      await route.continue();
    });
    await page.goto("/explore", { waitUntil: "domcontentloaded" });
    const firstCard = page.locator(".explore-masonry .plate-card").first();
    await expect(firstCard.locator(".tl-image")).toHaveClass(/is-error/);
    await expect(firstCard.locator(".tl-image__fallback")).toContainText("影像暂时无法载入");
    await firstCard.locator(".tl-image__retry").click();
    await expect(firstCard.locator(".tl-image")).toHaveClass(/is-loaded/);
    await expect(firstCard.locator(".tl-image__fallback")).toHaveCount(0);
    expect(blocked).toBe(true);
    // The rest of the gallery is still usable.
    await expect(page.locator(".explore-masonry .plate-card")).toHaveCount(12);
  });
});
