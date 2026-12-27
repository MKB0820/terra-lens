import { expect, test } from "@playwright/test";
import { gotoHome } from "./helpers";

test.describe("Museum homepage", () => {
  test("full-bleed hero opens on a real cover; header turns solid after 60px", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await gotoHome(page);

    const hero = page.locator(".hero");
    const box = await hero.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBe(1440);
    expect(box!.height).toBe(900);
    await expect(page.locator(".hero__title")).not.toHaveText("");
    await expect(page.locator(".hero__species")).not.toHaveText("");
    await expect(page.locator(".hero__progress-seg")).toHaveCount(5);
    const current = page.locator(".hero__slide--current");
    await expect(current.locator(".tl-image")).toHaveClass(/is-loaded/);
    const img = current.locator("img");
    await expect(img).toHaveAttribute("fetchpriority", "high");
    await expect(img).toHaveAttribute("alt", /摄影/);
    const currentAlt = await img.getAttribute("alt");
    expect(currentAlt).toContain((await page.locator(".hero__title").innerText()).trim());

    const header = page.locator(".tl-header");
    await expect(header).toHaveClass(/is-overlay/);
    await page.evaluate(() => window.scrollTo(0, 200));
    await expect(header).toHaveClass(/is-solid/);
    await expect(header).not.toHaveClass(/is-overlay/);
    await expect(page.locator(".tl-header .brand")).toBeVisible();
    await expect(page.locator(".tl-nav__link")).toHaveText(["探索影像", "策展专题", "关于"]);
    await expect(page.locator(".tl-search-trigger")).toBeVisible();
    await expect(page.locator(".tl-header__submit")).toBeVisible();

    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(header).toHaveClass(/is-overlay/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });

  test("hero autoplay is 7s; hover, keyboard focus and pause all hold it", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/");
    const hero = page.locator(".hero");
    await expect(page.locator(".hero__title")).not.toHaveText("");
    const index = async () => Number(await hero.getAttribute("data-active-index"));
    const title = () => page.locator(".hero__title").innerText();

    // 1) Autoplay: initial slide advances without any interaction.
    const firstTitle = await title();
    await expect.poll(index, { timeout: 9000 }).toBe(1);
    await expect(page.locator(".hero__title")).not.toHaveText(firstTitle);

    // 2) Hovering the photographic stage pauses the timer.
    await page.mouse.move(720, 340);
    await expect(hero).toHaveClass(/is-paused/);
    const held = await index();
    await page.waitForTimeout(7400);
    expect(await index()).toBe(held);

    // 3) Leaving the hero resumes from a fresh 7-second interval.
    await page.mouse.move(24, 24);
    await expect(hero).not.toHaveClass(/is-paused/);
    await expect.poll(index, { timeout: 9000 }).not.toBe(held);

    // 4) Explicit pause remains paused even after the pointer leaves.
    const pauseButton = page.getByRole("button", { name: /暂停自动轮播|播放自动轮播/ });
    const heldByPause = await index();
    await pauseButton.click();
    await expect(pauseButton).toHaveAttribute("aria-label", "播放自动轮播");
    await expect(hero).toHaveAttribute("data-playing", "false");
    await page.mouse.move(24, 24);
    await page.waitForTimeout(7400);
    expect(await index()).toBe(heldByPause);

    // 5) Resume, then Tab into the hero controls: keyboard focus-visible pauses.
    await pauseButton.click();
    await expect(hero).toHaveAttribute("data-playing", "true");
    await page.mouse.move(24, 24);
    await page.keyboard.press("Tab");
    for (let step = 0; step < 14; step += 1) {
      const insideHero = await page.evaluate(() => Boolean(document.activeElement?.closest(".hero")));
      if (insideHero) break;
      await page.keyboard.press("Tab");
    }
    expect(await page.evaluate(() => Boolean(document.activeElement?.closest(".hero")))).toBe(true);
    await expect(hero).toHaveClass(/is-paused/);
    const heldByFocus = await index();
    await page.waitForTimeout(7400);
    expect(await index()).toBe(heldByFocus);
  });

  test("manual controls, progress dots, keyboard arrows and no immediate auto-switch after input", async ({ page }) => {
    await gotoHome(page);
    const hero = page.locator(".hero");
    const index = async () => Number(await hero.getAttribute("data-active-index"));
    const before = await index();

    // Global carousel arrows must never hijack focused links or controls outside the hero.
    const heroCta = page.locator(".hero__actions .hero__cta");
    await heroCta.focus();
    await page.keyboard.press("ArrowRight");
    expect(await index()).toBe(before);
    await expect(heroCta).toBeFocused();
    const headerSearch = page.locator(".tl-search-trigger");
    await headerSearch.focus();
    await page.keyboard.press("ArrowRight");
    expect(await index()).toBe(before);
    await expect(headerSearch).toBeFocused();

    await page.getByRole("button", { name: "下一张精选作品" }).click();
    expect(await index()).toBe((before + 1) % 5);
    await expect(page.locator(".hero__title")).toHaveText("冷杉深处的凝视");
    await page.waitForTimeout(1200);
    expect(await index()).toBe((before + 1) % 5);

    await page.getByRole("button", { name: "上一张精选作品" }).click();
    expect(await index()).toBe(before);

    await page.getByRole("button", { name: "查看第 5 张：云上的第一束光" }).click();
    expect(await index()).toBe(4);
    await expect(page.locator(".hero__title")).toHaveText("云上的第一束光");
    await expect(page.locator(".hero__progress-seg").last()).toHaveAttribute("aria-current", "true");

    // Wrap-around from the last slide to the first.
    await page.getByRole("button", { name: "下一张精选作品" }).click();
    expect(await index()).toBe(0);
    await expect(page.locator(".hero__title")).toHaveText("雾中涉水");

    // Keyboard arrows work while the hero is in view and no dialog is open.
    await page.keyboard.press("ArrowRight");
    expect(await index()).toBe(1);
    await expect(page.locator(".hero [role=status]")).toContainText("第 2 张，共 5 张");
    await page.keyboard.press("ArrowLeft");
    expect(await index()).toBe(0);

    // A visible CTA links to the real artwork record.
    const href = await page.locator(".hero__actions .hero__cta").getAttribute("href");
    expect(href).toBe("/photos/ph_egret");
    await Promise.all([page.waitForURL("**/photos/ph_egret"), page.locator(".hero__actions .hero__cta").click()]);
    await expect(page.locator(".artwork__title")).toHaveText("雾中涉水");
  });

  test("editorial sections use only real archive relations and lead to working pages", async ({ page }) => {
    await gotoHome(page);
    await expect(page.locator(".wheel-gallery")).toBeVisible();
    await expect(page.locator(".wheel-card")).toHaveCount(5);
    await expect(page.locator(".wheel-gallery")).toHaveAttribute("data-active-index", "0");
    await expect(page.locator(".wheel-card.is-active .wheel-card__title")).toContainText("雾线以南");
    await expect(page.locator(".wheel-card.is-active .wheel-card__theme")).toContainText("高原湿地");
    await expect(page.locator(".recent-gallery .recent-card")).toHaveCount(5);
    await expect(page.locator(".home-index__col--species .home-index__list li")).toHaveCount(5);
    await expect(page.locator(".home-index__col--places .home-index__list li")).toHaveCount(5);
    await expect(page.locator(".home-index__col--people .home-index__list li")).toHaveCount(5);

    // New arrivals are a uniform rectangular card strip; every image loads as the strip is scrolled through.
    const cards = page.locator(".recent-gallery .recent-card");
    await page.locator(".recent-gallery").scrollIntoViewIfNeeded();
    await page.locator(".recent-gallery__viewport").evaluate((el) => el.scrollTo({ left: el.scrollWidth, behavior: "instant" }));
    await expect(page.locator(".recent-gallery .tl-image.is-loaded")).toHaveCount(5);
    const ratio = await cards.first().locator(".recent-card__frame").evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return rect.width / rect.height;
    });
    expect(ratio).toBeCloseTo(1.5, 1);
    const sizes = await cards.evaluateAll((elements) =>
      elements.map((element) => {
        const rect = element.getBoundingClientRect();
        return { width: Math.round(rect.width), height: Math.round(rect.height), top: Math.round(rect.top) };
      }),
    );
    expect(sizes.every((size) => size.width === sizes[0].width && size.height === sizes[0].height)).toBe(true);
    expect(sizes.every((size) => size.top === sizes[0].top)).toBe(true);

    // Species index is a real link into the filtered gallery.
    const speciesLink = page.locator(".home-index__col--species .home-index__list a").first();
    const speciesText = await speciesLink.locator(".home-index__name").innerText();
    await speciesLink.click();
    await page.waitForURL("**/explore?species=**");
    await expect(page.locator(".explore-filters .filter-chip")).toContainText(`物种：${speciesText}`);
    await expect(page.locator(".explore-masonry .plate-card")).toHaveCount(1);

    await page.goBack();
    await page.waitForURL("http://127.0.0.1:8788/");
    await expect(page.locator(".home-exhibitions")).toBeVisible();

    // Header hash link scrolls to the editorial ethics section.
    await page.locator(".tl-nav__link", { hasText: "关于" }).click();
    await expect(page).toHaveURL(/#about$/);
    await expect
      .poll(async () => page.locator("#about").evaluate((el) => el.getBoundingClientRect().top))
      .toBeLessThan(200);
    await expect(page.locator(".home-about__principles li")).toHaveCount(3);
    await expect(page.locator(".home-invite .hero__cta")).toHaveAttribute("href", "/upload");
  });
});

test.describe("Reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("hero never auto-advances, switches instantly, and no scroll-hijacking smooth scroller exists", async ({ page }) => {
    test.setTimeout(90_000);
    await gotoHome(page);
    const hero = page.locator(".hero");
    await expect(hero).toHaveClass(/is-paused/);
    await expect(hero).toHaveAttribute("data-playing", "false");
    await expect(page.locator(".hero__slide--current .hero__bg")).toHaveCSS("animation-name", "none");
    await expect(page.locator(".hero__play-btn")).toBeDisabled();
    await page.waitForTimeout(7400);
    await expect(hero).toHaveAttribute("data-active-index", "0");

    await page.getByRole("button", { name: "下一张精选作品" }).click();
    await expect(hero).toHaveAttribute("data-active-index", "1");
    await expect(page.locator(".hero__slide--leaving")).toHaveCount(0);
    await expect(page.locator("html")).not.toHaveClass(/lenis/);

    // Native page scrolling still works with the hero present.
    await page.mouse.move(1200, 700);
    await page.mouse.wheel(0, 600);
    await expect.poll(async () => page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
    await expect(page.locator(".home-exhibitions")).toBeVisible();
  });
});
