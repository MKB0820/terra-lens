import { expect, test } from "@playwright/test";
import { gotoHome } from "./helpers";

async function noHorizontalOverflow(page: import("@playwright/test").Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

async function touch(page: import("@playwright/test").Page, type: "pointerdown" | "pointermove" | "pointerup", id: number, x: number, y: number) {
  await page.locator(".lb-stage").dispatchEvent(type, {
    pointerId: id,
    pointerType: "touch",
    isPrimary: id === 1,
    clientX: x,
    clientY: y,
    button: 0,
    buttons: type === "pointerup" ? 0 : 1,
  });
}

test.describe("Mobile & touch experience", () => {
  test("hero fits a phone viewport without overflow; menu is a modal drawer with focus & scroll restoration", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await gotoHome(page);
    await expect(page.locator(".hero__title")).not.toHaveText("");
    const hero = await page.locator(".hero").boundingBox();
    expect(hero).not.toBeNull();
    expect(hero!.width).toBe(390);
    expect(hero!.height).toBe(844);
    expect(parseFloat(await page.locator(".hero__title").evaluate((el) => getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(40);
    await expect(page.locator(".hero__progress-seg")).toHaveCount(5);
    await noHorizontalOverflow(page);

    // One-finger horizontal swipe on the photographic stage advances the carousel.
    await page.locator(".hero__stage").dispatchEvent("pointerdown", {
      pointerId: 21,
      pointerType: "touch",
      clientX: 320,
      clientY: 300,
    });
    await page.locator(".hero__stage").dispatchEvent("pointerup", {
      pointerId: 21,
      pointerType: "touch",
      clientX: 160,
      clientY: 306,
    });
    await expect(page.locator(".hero")).toHaveAttribute("data-active-index", "1");
    await expect(page.locator(".hero__title")).toHaveText("冷杉深处的凝视");

    const trigger = page.getByRole("button", { name: "打开导航菜单" });
    await trigger.click();
    const dialog = page.locator(".tl-mobile-menu");
    await expect(dialog).toHaveJSProperty("open", true);
    await expect(page.locator(".tl-mobile-nav__link")).toHaveCount(5);
    await expect(page.locator(".tl-mobile-search")).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.body.style.position)).toBe("fixed");
    const close = page.getByRole("button", { name: "关闭导航菜单" });
    await expect(close).toBeInViewport();
    await close.click();
    await expect(dialog).not.toHaveJSProperty("open", true);
    await expect.poll(() => page.evaluate(() => document.body.style.position)).toBe("");
    await expect(page.getByRole("button", { name: "打开导航菜单" })).toBeFocused();

    // Backdrop click closes the drawer.
    await trigger.click();
    await page.mouse.click(8, 320);
    await expect(dialog).not.toHaveJSProperty("open", true);

    // Escape closes it (native dialog cancel) and restores the page.
    await trigger.click();
    await page.keyboard.press("Escape");
    await expect(dialog).not.toHaveJSProperty("open", true);
    await expect.poll(() => page.evaluate(() => document.body.style.position)).toBe("");

    // The mobile search entry hands off to the full-screen search palette.
    await trigger.click();
    await page.locator(".tl-mobile-search").click();
    await expect(page.locator(".tl-search")).toHaveJSProperty("open", true);
    await expect(page.locator(".tl-mobile-menu")).not.toHaveJSProperty("open", true);
    const searchBox = await page.locator(".tl-search").boundingBox();
    expect(Math.round(searchBox!.width)).toBe(390);
    expect(Math.round(searchBox!.height)).toBe(844);
    await expect(page.locator(".search-panel__input")).toBeFocused();
    await page.keyboard.press("Escape");

    await trigger.click();
    await page.locator(".tl-mobile-nav__link", { hasText: "探索影像" }).click();
    await page.waitForURL("**/explore");
    await expect(page.locator(".explore-head__title")).toContainText("翻阅生命");
    expect(errors).toEqual([]);
  });

  test("explore filters live in a bottom sheet; chips, sort, URL state and empty recovery work on touch", async ({ page }) => {
    await page.goto("/explore", { waitUntil: "networkidle" });
    await expect(page.locator(".explore-masonry .plate-card").first()).toBeVisible();
    await expect(page.locator(".filter-drawer-trigger")).toBeVisible();
    await expect(page.locator(".explore-filters__fields")).toBeHidden();
    const columns = await page.locator(".explore-masonry").evaluate((el) => getComputedStyle(el).columnCount);
    expect(["1", "2"]).toContain(columns);
    await noHorizontalOverflow(page);
    // Grep-like quick UI: filter row, trigger and sort share one compact row on a 390px screen.
    const triggerBox = await page.locator(".filter-drawer-trigger").boundingBox();
    const sortBox = await page.locator(".filter-sort").boundingBox();
    expect(Math.abs(triggerBox!.y - sortBox!.y)).toBeLessThan(2);

    await page.locator(".filter-drawer-trigger").click();
    const drawer = page.locator(".filter-drawer");
    await expect(drawer).toHaveJSProperty("open", true);
    const fields = page.locator(".filter-drawer__fields select");
    await expect(fields).toHaveCount(4);
    await fields.nth(2).selectOption("东方狍 · Capreolus pygargus");
    await page.getByRole("button", { name: "查看 1 帧影像" }).click();
    await expect(drawer).not.toHaveJSProperty("open", true);
    await expect(page).toHaveURL(/species=/);
    await expect(page.locator(".explore-masonry .plate-card")).toHaveCount(1);
    await expect(page.locator(".explore-filters .filter-chip")).toContainText("物种：东方狍");
    await expect(page.locator(".filter-drawer-trigger__count")).toHaveText("1");

    // Chips can be removed individually and empty results explain how to recover.
    await page.locator("#explore-search").fill("完全不可能的词语xyz");
    await expect(page.locator(".explore-state h2")).toHaveText("没有符合当前条件的影像");
    await page.locator(".explore-state .btn").click();
    await expect(page.locator(".explore-masonry .plate-card")).toHaveCount(12);

    // Sort through the drawer, close with the primary button.
    await page.locator(".filter-drawer-trigger").click();
    await expect(drawer).toHaveJSProperty("open", true);
    await page.locator(".filter-drawer__body select").last().selectOption("shot-asc");
    await page.getByRole("button", { name: /查看 \d+ 帧影像/ }).click();
    await expect(drawer).not.toHaveJSProperty("open", true);
    await expect(page).toHaveURL(/sort=shot-asc/);
    await expect(page.locator(".plate-card__caption-title").first()).toHaveText("雪峰的侧影");
    await noHorizontalOverflow(page);
  });

  test("touch swipes, synthetic pinch zoom, reset and info sheet work in the full-screen viewer", async ({ page }) => {
    await page.goto("/photos/ph_egret", { waitUntil: "networkidle" });
    await expect(page.locator(".artwork__image")).toHaveClass(/is-loaded/);
    await noHorizontalOverflow(page);
    const openButton = page.locator(".artwork__image-button");
    await openButton.click();
    const dialog = page.locator(".tl-lightbox");
    await expect(dialog).toHaveJSProperty("open", true);
    await expect(page.locator(".lb-photo")).toBeVisible();
    // Photo-first on mobile: the info sheet starts closed and is one tap away.
    await expect(page.locator(".lb-info")).not.toHaveClass(/is-open/);
    await expect(page.locator(".lb-close")).toBeInViewport();
    const toolbar = page.locator(".lb-toolbar");
    await expect(toolbar).toBeVisible();
    await expect(page.locator(".lb-toolbar .lb-tool--label")).toContainText("100%");
    await expect(page.locator(".lb-counter")).toContainText("01");

    // One-finger horizontal swipe (pointer events) moves to the next record.
    await touch(page, "pointerdown", 1, 320, 420);
    await touch(page, "pointerup", 1, 170, 430);
    await expect(page.locator(".lb-counter")).toContainText("02");

    // Two real touch pointer streams pinch outward: scale grows, focal translation stays bounded.
    await touch(page, "pointerdown", 1, 180, 380);
    await touch(page, "pointerdown", 2, 220, 380);
    await touch(page, "pointermove", 1, 110, 380);
    await touch(page, "pointermove", 2, 290, 380);
    await expect
      .poll(async () => Number(await page.locator(".lb-stage").getAttribute("data-scale")))
      .toBeGreaterThan(1.8);
    await touch(page, "pointerup", 1, 110, 380);
    await touch(page, "pointerup", 2, 290, 380);
    await expect
      .poll(async () => Number(await page.locator(".lb-stage").getAttribute("data-scale")))
      .toBeGreaterThan(1.8);

    // Zoomed state never accidentally swipes to another photo.
    await touch(page, "pointerdown", 3, 320, 420);
    await touch(page, "pointerup", 3, 150, 420);
    await expect(page.locator(".lb-counter")).toContainText("02");

    await page.locator(".lb-toolbar .lb-tool--label").click();
    await expect
      .poll(async () => await page.locator(".lb-stage").getAttribute("data-scale"))
      .toBe("1.00");

    // With zoom reset, swipe again to the next record and open the info sheet.
    await touch(page, "pointerdown", 4, 330, 420);
    await touch(page, "pointerup", 4, 170, 420);
    await expect(page.locator(".lb-counter")).toContainText("03");
    await page.getByRole("button", { name: "显示作品信息" }).click();
    await expect(page.locator(".lb-info")).toHaveClass(/is-open/);
    await expect(page.locator(".lb-info__title")).toBeVisible();
    await expect(page.locator(".lb-info")).toContainText("拍摄地点");
    await page.locator(".lb-close").click();
    await expect(dialog).not.toHaveJSProperty("open", true);
    await expect.poll(() => page.evaluate(() => document.body.style.position)).toBe("");
  });

  test("collection exhibition keeps the cover inside the mobile column and inside the viewport", async ({ page }) => {
    await page.goto("/collections/south-of-the-mist-line", { waitUntil: "networkidle" });
    await expect(page.locator(".exhibition__title")).toHaveText("雾线以南");
    await expect(page.locator(".exhibition__cover .tl-image")).toHaveClass(/is-loaded/);
    const cover = await page.locator(".exhibition__cover").boundingBox();
    expect(cover).not.toBeNull();
    expect(cover!.x).toBeGreaterThanOrEqual(19);
    expect(cover!.x + cover!.width).toBeLessThanOrEqual(371);
    await noHorizontalOverflow(page);
    await expect(page.locator(".exhibition-plate")).toHaveCount(4);
    await expect(page.locator(".exhibition-plate").first().locator(".tl-image")).toHaveClass(/is-loaded/);
    await expect(page.locator(".exhibition__head .artwork__breadcrumb")).toBeInViewport();
    const plateBox = await page.locator(".exhibition-plate").nth(1).boundingBox();
    expect(plateBox!.x).toBeGreaterThan(0);
    expect(plateBox!.x + plateBox!.width).toBeLessThanOrEqual(390);
  });

  test("restored exhibition carousel becomes a touch scroller; the static footer wordmark fits the phone width", async ({
    page,
  }) => {
    await gotoHome(page);
    await page.locator("#exhibitions").scrollIntoViewIfNeeded();
    const gallery = page.locator(".wheel-gallery");
    const viewport = page.locator(".wheel-gallery__viewport");
    await expect(gallery).toHaveClass(/wheel-gallery--touch/);
    await expect(gallery).toHaveAttribute("data-active-index", "0");
    await expect(page.locator(".wheel-card.is-active .wheel-card__title")).toHaveText("雾线以南");
    const scroller = await viewport.evaluate((el) => ({
      overflowX: getComputedStyle(el).overflowX,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      snap: getComputedStyle(el).scrollSnapType,
    }));
    expect(scroller.overflowX).toBe("auto");
    expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth * 4);
    expect(scroller.snap).toContain("x");
    await noHorizontalOverflow(page);

    // Native horizontal scroll drives the active counter/title (as a finger swipe would).
    await viewport.evaluate((el) => el.scrollTo({ left: el.clientWidth, behavior: "instant" }));
    await expect(gallery).toHaveAttribute("data-active-index", "1");
    await expect(page.locator(".wheel-card.is-active .wheel-card__title")).toHaveText("月相之下");
    await expect(page.locator(".wheel-card.is-active .tl-image")).toHaveClass(/is-loaded/);

    // The arrow button scrolls to the next snap point and updates the same state.
    await page.getByRole("button", { name: "下一场展览" }).click();
    await expect(gallery).toHaveAttribute("data-active-index", "2");
    await expect(page.locator(".wheel-card.is-active .wheel-card__title")).toHaveText("苔藓时钟");
    await expect
      .poll(async () => viewport.evaluate((el) => Math.round(el.scrollLeft / el.clientWidth)))
      .toBe(2);
    await noHorizontalOverflow(page);

    // Touch has no hover: the footer wordmark stays real DOM text, with no canvas created, and fits its column.
    await page.locator(".tl-footer__wordmark").scrollIntoViewIfNeeded();
    await page.waitForTimeout(700);
    const stage = page.locator(".tl-footer__wordmark-stage");
    await expect(stage).toHaveAttribute("data-wordmark-effect", "static");
    await expect(page.locator(".tl-footer__wordmark-canvas")).toHaveCount(0);
    await expect(page.locator(".tl-footer__wordmark-text")).toBeVisible();
    const fit = await stage.evaluate((host) => {
      const text = host.querySelector(".tl-footer__wordmark-text") as HTMLElement;
      const range = document.createRange();
      range.selectNodeContents(text);
      const rect = range.getBoundingClientRect();
      return { textRight: rect.right, hostRight: host.getBoundingClientRect().right, viewportWidth: window.innerWidth };
    });
    expect(fit.textRight).toBeLessThanOrEqual(fit.hostRight + 1);
    expect(fit.textRight).toBeLessThanOrEqual(fit.viewportWidth + 1);
    await noHorizontalOverflow(page);
  });

  test("new arrivals use one touch-scrollable row of identical rectangular cards", async ({ page }) => {
    await gotoHome(page);
    const gallery = page.locator(".recent-gallery");
    const viewport = page.locator(".recent-gallery__viewport");
    const cards = page.locator(".recent-card");
    await expect(cards).toHaveCount(5);
    await gallery.scrollIntoViewIfNeeded();
    await page.waitForTimeout(650);
    const geometry = await cards.evaluateAll((elements) =>
      elements.map((element) => {
        const rect = element.getBoundingClientRect();
        return { width: Math.round(rect.width), height: Math.round(rect.height), top: Math.round(rect.top) };
      }),
    );
    expect(geometry.every((item) => item.width === geometry[0].width)).toBe(true);
    expect(geometry.every((item) => item.height === geometry[0].height)).toBe(true);
    expect(geometry.every((item) => item.top === geometry[0].top)).toBe(true);
    expect(geometry[0].width).toBeGreaterThan(250);
    expect(geometry[0].width).toBeLessThan(320);

    const scroller = await viewport.evaluate((el) => ({
      overflowX: getComputedStyle(el).overflowX,
      snap: getComputedStyle(el).scrollSnapType,
      touchAction: getComputedStyle(el).touchAction,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }));
    expect(scroller.overflowX).toBe("auto");
    expect(scroller.snap).toContain("x");
    // Vertical page scrolling must still start when a finger lands on the strip.
    expect(scroller.touchAction).toContain("pan-x");
    expect(scroller.touchAction).toContain("pan-y");
    expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth * 3);
    await expect(page.locator(".recent-gallery__hint--touch")).toBeVisible();
    await expect(page.locator(".recent-gallery__hint--mouse")).toBeHidden();
    await noHorizontalOverflow(page);

    const prev = page.getByRole("button", { name: "向左查看上一张入档影像" });
    await expect(prev).toHaveAttribute("aria-disabled", "true");
    // `aria-disabled` keeps the button focusable/activatable via AT; activating it at the start is a no-op.
    // It must not leave a stale pending target for the next button press after a native swipe.
    await prev.dispatchEvent("click");

    // Native horizontal movement (equivalent to a finger swipe) followed immediately by Next,
    // before `scrollend` can clear any state: the initial no-op must not leave a pending target at 0.
    const afterSwipe = await viewport.evaluate((el) => {
      el.scrollTo({ left: el.clientWidth, behavior: "instant" });
      const nativeLeft = el.scrollLeft;
      document.querySelectorAll<HTMLButtonElement>(".recent-gallery__arrow")[1]?.click();
      return nativeLeft;
    });
    expect(afterSwipe).toBeGreaterThan(150);
    await expect.poll(() => viewport.evaluate((el) => el.scrollLeft)).toBeGreaterThan(afterSwipe + 20);
    await expect(prev).toHaveAttribute("aria-disabled", "false");
    await expect(page.locator(".recent-card .tl-image.is-loaded").first()).toHaveClass(/is-loaded/);

    // The arrow buttons move by one snapped card step toward the right and back toward zero.
    await page.waitForTimeout(500);
    const beforeBack = await viewport.evaluate((el) => el.scrollLeft);
    await prev.click();
    await expect.poll(() => viewport.evaluate((el) => el.scrollLeft)).toBeLessThan(beforeBack - 20);
    await noHorizontalOverflow(page);
  });
});
