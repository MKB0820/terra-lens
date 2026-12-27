import { expect, test } from "@playwright/test";
import { gotoHome } from "./helpers";

test.describe("New arrivals — uniform horizontal card strip", () => {
  test("cards share one rectangular size; wheel over the gallery scrolls horizontally only, even at the ends", async ({
    page,
  }) => {
    await gotoHome(page);
    const gallery = page.locator(".recent-gallery");
    const viewport = page.locator(".recent-gallery__viewport");
    const cards = page.locator(".recent-card");
    await expect(cards).toHaveCount(5);
    await gallery.scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);

    const geometry = await cards.evaluateAll((elements) =>
      elements.map((element) => {
        const rect = element.getBoundingClientRect();
        const frame = element.querySelector(".recent-card__frame")!.getBoundingClientRect();
        return {
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          top: Math.round(rect.top),
          left: Math.round(rect.left),
          frameRatio: frame.width / frame.height,
        };
      }),
    );
    expect(geometry.every((item) => item.width === geometry[0].width)).toBe(true);
    expect(geometry.every((item) => item.height === geometry[0].height)).toBe(true);
    expect(geometry.every((item) => item.top === geometry[0].top)).toBe(true);
    expect(geometry.every((item) => Math.abs(item.frameRatio - 1.5) < 0.03)).toBe(true);
    for (let index = 1; index < geometry.length; index += 1) {
      expect(geometry[index].left).toBeGreaterThan(geometry[index - 1].left + geometry[0].width - 1);
    }

    const initial = await viewport.evaluate((el) => ({
      clientWidth: el.clientWidth,
      scrollWidth: el.scrollWidth,
      scrollLeft: el.scrollLeft,
      overflowX: getComputedStyle(el).overflowX,
    }));
    expect(initial.overflowX).toBe("auto");
    expect(initial.scrollWidth).toBeGreaterThan(initial.clientWidth + 200);
    expect(initial.scrollLeft).toBe(0);

    const box = (await viewport.boundingBox())!;
    const cx = box.x + box.width * 0.48;
    const cy = box.y + box.height * 0.45;
    await page.mouse.move(cx, cy);
    await page.mouse.move(cx + 3, cy + 2);
    await page.waitForTimeout(120);
    const pageY = await page.evaluate(() => window.scrollY);

    // Downward wheel: horizontal movement, zero vertical page movement.
    await page.mouse.wheel(0, 220);
    await expect.poll(() => viewport.evaluate((el) => el.scrollLeft)).toBeGreaterThan(140);
    await page.waitForTimeout(180);
    expect(await page.evaluate(() => window.scrollY)).toBe(pageY);

    // Upward wheel: back toward the start, still no vertical page movement.
    const afterDown = await viewport.evaluate((el) => el.scrollLeft);
    await page.mouse.wheel(0, -140);
    await expect.poll(() => viewport.evaluate((el) => el.scrollLeft)).toBeLessThan(afterDown - 80);
    await page.waitForTimeout(180);
    expect(await page.evaluate(() => window.scrollY)).toBe(pageY);

    // At the far right, extra downward wheel must still not escape to the page.
    await page.mouse.wheel(0, 5000);
    await expect
      .poll(() => viewport.evaluate((el) => Math.round(el.scrollWidth - el.clientWidth - el.scrollLeft)))
      .toBeLessThanOrEqual(1);
    const max = await viewport.evaluate((el) => Math.round(el.scrollWidth - el.clientWidth));
    await page.waitForTimeout(220);
    expect(await page.evaluate(() => window.scrollY)).toBe(pageY);
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(220);
    expect(await viewport.evaluate((el) => Math.round(el.scrollLeft))).toBe(max);
    expect(await page.evaluate(() => window.scrollY)).toBe(pageY);

    // The left end is captured too.
    await page.mouse.wheel(0, -100000);
    await expect.poll(() => viewport.evaluate((el) => Math.round(el.scrollLeft))).toBe(0);
    await page.waitForTimeout(220);
    expect(await page.evaluate(() => window.scrollY)).toBe(pageY);

    // Only when the pointer leaves the gallery does the wheel scroll the page again.
    await page.mouse.move(12, 12);
    await page.mouse.wheel(0, 220);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(pageY + 40);
  });

  test("arrows step one card, focused-viewport keys step cards, status settles visibly, and the whole card is a real link", async ({
    page,
  }) => {
    await gotoHome(page);
    const gallery = page.locator(".recent-gallery");
    const viewport = page.locator(".recent-gallery__viewport");
    const prev = page.getByRole("button", { name: "向左查看上一张入档影像" });
    const next = page.getByRole("button", { name: "向右查看下一张入档影像" });
    await gallery.scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);

    await expect(prev).toHaveAttribute("aria-disabled", "true");
    await expect(next).toHaveAttribute("aria-disabled", "false");
    await expect(gallery.locator("[role=status]")).toHaveText("");

    const step = await viewport.evaluate((el) => {
      const cards = el.querySelectorAll<HTMLElement>(".recent-card");
      return cards[1].offsetLeft - cards[0].offsetLeft;
    });
    await next.click();
    await expect.poll(() => viewport.evaluate((el) => Math.round(el.scrollLeft))).toBeGreaterThan(Math.round(step * 0.9));
    await expect(prev).toHaveAttribute("aria-disabled", "false");
    // The polite status is written only after scrolling settles (scrollend).
    await expect(gallery.locator("[role=status]")).toContainText("当前显示第 2 至 4 张，共 5 张");
    const secondTitle = await page.locator(".recent-card").nth(1).locator(".recent-card__title").innerText();
    await expect(gallery.locator("[role=status]")).toContainText(`《${secondTitle}》`);
    // The arrow that reached the end becomes disabled without losing focus.
    await next.click();
    await expect(next).toHaveAttribute("aria-disabled", "true");
    await page.waitForTimeout(900);
    const max = await viewport.evaluate((el) => Math.round(el.scrollWidth - el.clientWidth));
    expect(await viewport.evaluate((el) => Math.round(el.scrollLeft))).toBe(max);
    await expect(gallery.locator("[role=status]")).toContainText("当前显示第 3 至 5 张，共 5 张");
    await expect(next).toBeFocused();

    // Previous returns one step and re-enables Next.
    await prev.click();
    await expect
      .poll(() => viewport.evaluate((el) => Math.round(el.scrollWidth - el.clientWidth - el.scrollLeft)))
      .toBeGreaterThan(Math.round(step * 0.9));
    await expect(next).toHaveAttribute("aria-disabled", "false");

    // Keyboard card-step on the focusable viewport; keys pressed on nested links are left alone.
    await viewport.focus();
    await page.keyboard.press("Home");
    await expect.poll(() => viewport.evaluate((el) => Math.round(el.scrollLeft))).toBe(0);
    await page.waitForTimeout(450);
    await expect(prev).toHaveAttribute("aria-disabled", "true");
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => viewport.evaluate((el) => Math.round(el.scrollLeft))).toBeGreaterThan(Math.round(step * 0.9));
    await expect(next).toHaveAttribute("aria-disabled", "false");
    await page.keyboard.press("End");
    await expect
      .poll(() => viewport.evaluate((el) => Math.round(el.scrollLeft)))
      .toBe(max);
    await page.waitForTimeout(450);
    await expect(next).toHaveAttribute("aria-disabled", "true");
    await expect(gallery.locator("[role=status]")).toContainText("当前显示第 3 至 5 张，共 5 张");
    await page.keyboard.press("Home");
    await expect.poll(() => viewport.evaluate((el) => Math.round(el.scrollLeft))).toBe(0);
    await page.waitForTimeout(500);
    await expect(prev).toHaveAttribute("aria-disabled", "true");

    // The visible card body is covered by one real overlay link with an accessible name.
    const firstCard = page.locator(".recent-card").first();
    await expect(firstCard.locator(".recent-card__hit")).toHaveAttribute("aria-label", "查看作品《浮木上的歇脚》的影像档案");
    await expect(firstCard.locator(".recent-card__title")).toHaveText("浮木上的歇脚");
    await Promise.all([page.waitForURL("**/photos/ph_gull"), firstCard.locator(".recent-card__hit").click()]);
    await expect(page.locator(".artwork__title")).toHaveText("浮木上的歇脚");
  });
});
