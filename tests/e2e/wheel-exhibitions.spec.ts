import { expect, test, type Page } from "@playwright/test";
import { gotoHome } from "./helpers";

async function centerCarousel(page: Page) {
  await page.locator(".wheel-gallery__viewport").evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(380);
}

test.describe("Hover-wheel exhibition cards", () => {
  test("wheel cycles the cards, keeps the page still inside the band, then hands the last scroll back to the page", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await gotoHome(page);
    const gallery = page.locator(".wheel-gallery");
    const viewport = page.locator(".wheel-gallery__viewport");
    await expect(page.locator(".wheel-card")).toHaveCount(5);
    await expect(gallery).toHaveAttribute("data-active-index", "0");
    await expect(page.locator(".wheel-card.is-active .wheel-card__title")).toContainText("雾线以南");

    await centerCarousel(page);
    const box = await viewport.boundingBox();
    expect(box).not.toBeNull();
    const cx = box!.x + box!.width * 0.42;
    const cy = box!.y + box!.height * 0.48;
    // Real mouse movement over the card band is what arms the wheel.
    await page.mouse.move(cx - 24, cy);
    await page.mouse.move(cx, cy);
    await page.waitForTimeout(120);

    const pageY = await page.evaluate(() => window.scrollY);
    await page.mouse.wheel(0, 110);
    await expect(gallery).toHaveAttribute("data-active-index", "1", { timeout: 3000 });
    await expect(page.locator(".wheel-card.is-active .wheel-card__title")).toHaveText("月相之下");
    expect(await page.evaluate(() => window.scrollY)).toBe(pageY);
    await expect(page.locator(".wheel-card.is-active .tl-image")).toHaveClass(/is-loaded/);
    // Only the active slide is in the desktop tab order.
    await expect(page.locator(".wheel-card.is-active .wheel-card__title a")).not.toHaveAttribute("tabindex", "-1");
    expect(await page.locator(".wheel-card:not(.is-active) .wheel-card__title a[tabindex='-1']").count()).toBe(4);

    // Each new gesture advances exactly one card; the page stays at the same Y.
    for (let index = 2; index < 5; index += 1) {
      await page.waitForTimeout(920);
      await page.mouse.wheel(0, 110);
      await expect(gallery).toHaveAttribute("data-active-index", String(index), { timeout: 3000 });
      expect(await page.evaluate(() => window.scrollY)).toBe(pageY);
    }
    await expect(page.locator(".wheel-card.is-active .wheel-card__title")).toHaveText("雪线之上");
    await expect(page.locator(".wheel-gallery__arrow").nth(1)).toHaveAttribute("aria-disabled", "true");

    // We are at the LAST card. Another downward wheel is not cancelled: native page scrolling continues.
    await page.waitForTimeout(920);
    const lastCardY = await page.evaluate(() => window.scrollY);
    await page.mouse.wheel(0, 110);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(lastCardY + 20);
    await expect(gallery).toHaveAttribute("data-active-index", "4");

    // Still inside the gallery, moving the pointer again re-arms it; wheel up returns to the previous card.
    await page.mouse.move(cx - 4, cy - 4);
    await page.mouse.move(cx + 3, cy + 2);
    await page.waitForTimeout(130);
    const afterBoundaryY = await page.evaluate(() => window.scrollY);
    await page.mouse.wheel(0, -110);
    await expect(gallery).toHaveAttribute("data-active-index", "3", { timeout: 3000 });
    expect(await page.evaluate(() => window.scrollY)).toBe(afterBoundaryY);
  });

  test("capture needs a real pointermove: content sliding under a stationary cursor does not steal the wheel", async ({
    page,
  }) => {
    await gotoHome(page);
    const gallery = page.locator(".wheel-gallery");
    const viewport = page.locator(".wheel-gallery__viewport");
    // Pointer waits over the hero while the page scrolls the card band underneath it.
    await page.mouse.move(720, 450);
    await viewport.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(380);
    const box = await viewport.boundingBox();
    expect(box!.y).toBeLessThan(450);
    expect(box!.y + box!.height).toBeGreaterThan(450);

    const before = await page.evaluate(() => window.scrollY);
    await page.mouse.wheel(0, 110);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before + 20);
    await expect(gallery).toHaveAttribute("data-active-index", "0");

    // A small real move inside the viewport arms the gallery; now the wheel flips a card instead of scrolling.
    await page.mouse.move(722, 452);
    await page.waitForTimeout(130);
    const armedY = await page.evaluate(() => window.scrollY);
    await page.mouse.wheel(0, 110);
    await expect(gallery).toHaveAttribute("data-active-index", "1", { timeout: 3000 });
    expect(await page.evaluate(() => window.scrollY)).toBe(armedY);
  });

  test("dots, prev/next arrows and keyboard offer the same linear sequence with real links", async ({ page }) => {
    await gotoHome(page);
    const gallery = page.locator(".wheel-gallery");
    const viewport = page.locator(".wheel-gallery__viewport");
    await centerCarousel(page);
    await expect(gallery.locator(".wheel-gallery__dot")).toHaveCount(5);

    await page.getByRole("button", { name: "查看第 3 场：苔藓时钟" }).click();
    await expect(gallery).toHaveAttribute("data-active-index", "2");
    await expect(page.locator(".wheel-card.is-active .wheel-card__title")).toHaveText("苔藓时钟");
    await page.waitForTimeout(850);

    await page.getByRole("button", { name: "上一场展览" }).click();
    await expect(gallery).toHaveAttribute("data-active-index", "1");
    await expect(page.locator(".wheel-card.is-active .wheel-card__title")).toHaveText("月相之下");
    await expect(page.locator(".wheel-card.is-active .wheel-card__title a")).toHaveAttribute(
      "href",
      "/collections/beneath-the-moon",
    );
    await expect(page.locator(".wheel-card.is-active .wheel-card__cta a")).toHaveAttribute("href", "/collections/beneath-the-moon");

    // Arrow keys inside a card link keep native link focus and never rotate the aria-hidden slides.
    const activeTitleLink = page.locator(".wheel-card.is-active .wheel-card__title a");
    await activeTitleLink.focus();
    await page.keyboard.press("ArrowRight");
    await expect(gallery).toHaveAttribute("data-active-index", "1");
    await expect(activeTitleLink).toBeFocused();

    await viewport.focus();
    await page.keyboard.press("End");
    await expect(gallery).toHaveAttribute("data-active-index", "4");
    await expect(page.locator(".wheel-card.is-active .wheel-card__title")).toHaveText("雪线之上");
    await expect(page.locator(".wheel-gallery__arrow").nth(1)).toHaveAttribute("aria-disabled", "true");
    await page.keyboard.press("ArrowLeft");
    await expect(gallery).toHaveAttribute("data-active-index", "3");
    await page.keyboard.press("Home");
    await expect(gallery).toHaveAttribute("data-active-index", "0");
    await expect(page.locator(".wheel-gallery__arrow").nth(0)).toHaveAttribute("aria-disabled", "true");
    await expect(gallery.locator("[role=status]")).toContainText("已切换至第 1 场，共 5 场：雾线以南");
    // Linear sequence, not an infinite clone loop: pressing ArrowLeft at the first card stays put.
    await page.keyboard.press("ArrowLeft");
    await expect(gallery).toHaveAttribute("data-active-index", "0");

    // The real CTA on the active slide navigates to the curated exhibition.
    await Promise.all([
      page.waitForURL("**/collections/south-of-the-mist-line"),
      page.locator(".wheel-card.is-active .wheel-card__cta a").click(),
    ]);
    await expect(page.locator(".exhibition__title")).toHaveText("雾线以南");
  });
});

test.describe("Hover-wheel exhibitions · reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("cards still change via wheel, but without transition motion or automatic text animation", async ({ page }) => {
    await gotoHome(page);
    const gallery = page.locator(".wheel-gallery");
    await expect(gallery).toHaveClass(/wheel-gallery--reduced/);
    await centerCarousel(page);
    const viewport = page.locator(".wheel-gallery__viewport");
    const box = await viewport.boundingBox();
    await page.mouse.move(box!.x + box!.width * 0.4, box!.y + box!.height * 0.5);
    await page.mouse.move(box!.x + box!.width * 0.4 + 4, box!.y + box!.height * 0.5 + 2);
    await page.waitForTimeout(120);
    const before = await page.evaluate(() => window.scrollY);
    await page.mouse.wheel(0, 110);
    await expect(gallery).toHaveAttribute("data-active-index", "1", { timeout: 2000 });
    const transition = await page.locator(".wheel-gallery__track").evaluate((el) => getComputedStyle(el).transitionDuration);
    expect(transition.split(",").every((value) => parseFloat(value) === 0)).toBe(true);
    expect(await page.evaluate(() => window.scrollY)).toBe(before);
    await expect(page.locator(".wheel-card.is-active .wheel-card__title")).toHaveText("月相之下");
  });
});
