import { expect, test } from "@playwright/test";
import { gotoHome } from "./helpers";

type CopySample = {
  opacity: number;
  translateY: number;
  progress: number;
  timeline: string;
  range: string;
};

test.describe("Scroll-linked editorial copy", () => {
  test("home copy rises progressively with scroll and replays after returning to the top", async ({ page }) => {
    await gotoHome(page);
    const shell = page.locator(".site-shell");
    await expect(shell).toHaveAttribute("data-scroll-reveal", "native");

    const eyebrow = page.locator(".home-exhibitions .tl-eyebrow");
    await expect(eyebrow).toHaveClass(/tl-scroll-text/);
    // Render the section once so its real height (not the content-visibility estimate) is measured.
    await page.locator("#exhibitions").scrollIntoViewIfNeeded();
    await page.waitForTimeout(450);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);

    const sample = (): Promise<CopySample> =>
      eyebrow.evaluate((el) => {
        const cs = getComputedStyle(el);
        const animation = el.getAnimations()[0];
        const timing = animation?.effect?.getComputedTiming?.();
        return {
          opacity: Number(cs.opacity),
          translateY: new DOMMatrixReadOnly(cs.transform).m42,
          progress: Number(timing?.progress ?? 0),
          timeline: cs.animationTimeline,
          range: cs.animationRange,
        };
      });

    const top = await eyebrow.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    const viewportHeight = await page.evaluate(() => window.innerHeight);
    const yMid = Math.round(top - viewportHeight + 100);
    const yFull = Math.round(top - viewportHeight + 430);

    // At the top, the section is below the viewport and its copy is waiting at the start of the timeline.
    const start = await sample();
    expect(start.timeline).toContain("view()");
    expect(start.range).toContain("cover");
    expect(start.opacity).toBeLessThan(0.02);
    expect(start.progress).toBe(0);
    expect(start.translateY).toBeGreaterThan(20);

    // 100px into the viewport: the copy is genuinely mid-rise, not a one-frame pop.
    await page.evaluate((y) => window.scrollTo(0, y), yMid);
    await page.waitForTimeout(180);
    const mid = await sample();
    expect(mid.opacity).toBeGreaterThan(0.1);
    expect(mid.opacity).toBeLessThan(0.95);
    expect(mid.translateY).toBeGreaterThan(2);
    expect(mid.progress).toBeGreaterThan(0.05);
    expect(mid.progress).toBeLessThan(1);

    // Further down: fully risen and resting.
    await page.evaluate((y) => window.scrollTo(0, y), yFull);
    await page.waitForTimeout(180);
    const full = await sample();
    expect(full.opacity).toBeGreaterThan(0.98);
    expect(Math.abs(full.translateY)).toBeLessThan(0.5);
    expect(full.progress).toBe(1);

    // Back at the top, the view timeline rewinds completely.
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(260);
    const reset = await sample();
    expect(reset.opacity).toBeLessThan(0.05);
    expect(reset.progress).toBe(0);

    // Descending again replays the same rise at the same scroll position.
    await page.evaluate((y) => window.scrollTo(0, y), yMid);
    await page.waitForTimeout(180);
    const replay = await sample();
    expect(replay.opacity).toBeGreaterThan(0.1);
    expect(replay.opacity).toBeLessThan(0.95);
    expect(replay.translateY).toBeGreaterThan(2);
    expect(Math.abs(replay.opacity - mid.opacity)).toBeLessThan(0.08);
    await page.evaluate((y) => window.scrollTo(0, y), yFull);
    await page.waitForTimeout(180);
    expect((await sample()).opacity).toBeGreaterThan(0.98);

    // Lower home sections are tagged automatically and complete on arrival.
    const principle = page.locator(".home-about__principles li").first();
    await expect(principle).toHaveClass(/tl-scroll-text/);
    await principle.scrollIntoViewIfNeeded();
    await expect
      .poll(async () => Number(await principle.evaluate((el) => getComputedStyle(el).opacity)))
      .toBeGreaterThan(0.98);

    // Footer typography joins the reveal; the bottom legal line stays static so it never gets stranded at the page edge.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(900);
    const footerHeading = page.locator(".tl-footer__col h2").first();
    await expect(footerHeading).toHaveClass(/tl-scroll-text/);
    expect(Number(await footerHeading.evaluate((el) => getComputedStyle(el).opacity))).toBeGreaterThan(0.98);
    await expect(page.locator(".tl-footer__legal")).not.toHaveClass(/tl-scroll-text/);
    expect(Number(await page.locator(".tl-footer__legal").evaluate((el) => getComputedStyle(el).opacity))).toBe(1);
  });

  test("all public page types reveal copy; form controls and Studio workspaces stay untagged", async ({ page }) => {
    await page.goto("/explore", { waitUntil: "networkidle" });
    await expect(page.locator(".site-shell")).toHaveAttribute("data-scroll-reveal", "native");
    await expect(page.locator(".explore-head__title")).toHaveClass(/tl-scroll-text/);
    await expect(page.locator(".explore-head__stats > div.tl-scroll-text")).toHaveCount(4);
    await expect(page.locator(".explore-masonry .plate-card__caption-title.tl-scroll-text")).toHaveCount(12);
    expect(await page.locator(".explore-filters .tl-scroll-text").count()).toBe(0);
    const lastCaption = page.locator(".explore-masonry .plate-card__caption-title").last();
    await lastCaption.scrollIntoViewIfNeeded();
    await expect
      .poll(async () => Number(await lastCaption.evaluate((el) => getComputedStyle(el).opacity)))
      .toBeGreaterThan(0.98);

    await page.goto("/collections", { waitUntil: "networkidle" });
    await expect(page.locator(".collections-head__title")).toHaveClass(/tl-scroll-text/);
    await expect(page.locator(".collections-lead__title")).toHaveClass(/tl-scroll-text/);
    await expect(page.locator(".collections-lead__desc")).toHaveClass(/tl-scroll-text/);
    await expect(page.locator(".collection-card__title.tl-scroll-text").first()).toBeVisible();

    await page.goto("/collections/south-of-the-mist-line", { waitUntil: "networkidle" });
    await expect(page.locator(".exhibition__title")).toHaveClass(/tl-scroll-text/);
    await expect(page.locator(".exhibition-plate__cap-head.tl-scroll-text")).toHaveCount(4);
    await expect(page.locator(".exhibition-plate__meta.tl-scroll-text")).toHaveCount(4);
    await expect(page.locator(".exhibition__statement")).toHaveClass(/tl-scroll-text/);

    await page.goto("/photos/ph_egret", { waitUntil: "networkidle" });
    await expect(page.locator(".artwork__title")).toHaveClass(/tl-scroll-text/);
    await expect(page.locator(".artwork__facts")).toHaveClass(/tl-scroll-text/);
    await expect(page.locator(".artwork__exif")).toHaveClass(/tl-scroll-text/);
    await expect(page.locator(".artwork-related .plate-card__caption-title.tl-scroll-text").first()).toBeVisible();

    await page.goto("/upload", { waitUntil: "networkidle" });
    await expect(page.locator(".upload-hero > h1")).toHaveClass(/tl-scroll-text/);
    await expect(page.locator(".upload-hero__lede")).toHaveClass(/tl-scroll-text/);
    await expect(page.locator(".upload-note.tl-scroll-text")).toHaveCount(3);
    expect(await page.locator(".upload-form .tl-scroll-text").count()).toBe(0);
    expect(await page.locator(".upload-panel .tl-scroll-text").count()).toBe(0);

    // The internal Studio workspace deliberately keeps all labels and actions stable.
    await page.addInitScript(() => {
      try {
        localStorage.setItem("terra-lens:dev-email", "reviewer@terra-lens.test");
      } catch {
        // Ignore storage availability in private contexts.
      }
    });
    await page.goto("/review", { waitUntil: "networkidle" });
    await expect(page.locator("h1")).toContainText("待审队列");
    expect(await page.locator(".studio-page .tl-scroll-text").count()).toBe(0);
    await expect(page.locator(".tl-footer")).toHaveCount(0);
  });
});

test.describe("Reduced motion · editorial copy", () => {
  test.use({ reducedMotion: "reduce" });

  test("all copy is immediately readable with no view-driven or transition motion", async ({ page }) => {
    await gotoHome(page);
    await expect(page.locator(".site-shell")).toHaveAttribute("data-scroll-reveal", "reduced");
    for (const selector of [
      ".home-exhibitions .tl-eyebrow",
      ".home-recent .home-section-title",
      ".home-index__heading",
      ".home-about__principles li",
      ".home-invite__copy",
    ]) {
      const element = page.locator(selector).first();
      await expect(element).toHaveClass(/tl-scroll-text/);
      const styles = await element.evaluate((el) => {
        const cs = getComputedStyle(el);
        return { animation: cs.animationName, opacity: Number(cs.opacity), transform: cs.transform, transition: cs.transitionDuration };
      });
      expect(styles.animation).toBe("none");
      expect(styles.opacity).toBe(1);
      expect(["none", "matrix(1, 0, 0, 1, 0, 0)"]).toContain(styles.transform);
      expect(styles.transition).toBe("0s");
    }
  });
});
