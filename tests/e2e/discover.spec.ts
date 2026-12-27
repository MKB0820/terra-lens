import { expect, test } from "@playwright/test";
import { gotoHome } from "./helpers";

test.describe("Discovery — command palette and exhibition index", () => {
  test("Ctrl+K searches real photos, exhibitions and field indexes with highlighting and keyboard selection", async ({
    page,
  }) => {
    await gotoHome(page);
    await page.keyboard.press("Control+k");
    const dialog = page.locator(".tl-search");
    await expect(dialog).toHaveJSProperty("open", true);
    await expect(page.locator(".search-panel__input")).toBeFocused();
    await expect(page.locator(".search-suggest h2")).toContainText(["从物种开始", "沿着地点寻找"]);

    await page.locator(".search-panel__input").fill("林知遥");
    await expect(page.locator(".search-result").first()).toBeVisible();
    await expect(page.locator(".search-group__head h2")).toHaveText(["摄影作品", "策展专题", "生态索引"]);
    await expect(page.locator(".search-result mark").first()).toHaveText("林知遥");
    await expect(page.locator(".search-result__kind").first()).toBeVisible();
    await expect(page.locator(".search-result .tl-image.is-loaded")).toHaveCount(5);

    // Two ArrowDown presses select the third photo, Enter opens its real artwork page.
    await page.locator(".search-panel__input").press("ArrowDown");
    await page.locator(".search-panel__input").press("ArrowDown");
    await page.locator(".search-panel__input").press("Enter");
    await page.waitForURL("**/photos/ph_heron");
    await expect(page.locator(".artwork__title")).toHaveText("芦苇边的哨兵");
    // The lazy palette stays mounted behind the header so native <dialog>.close() can restore focus.
    await expect(dialog).toHaveCount(1);
    await expect(dialog).toHaveJSProperty("open", false);

    // History survives reopening and localStorage; a fresh query finds exhibitions and field indexes.
    await page.keyboard.press("Control+k");
    await expect(page.locator(".search-empty")).toContainText("最近搜索");
    await expect(page.locator(".search-chip").first()).toContainText("林知遥");
    await page.locator(".search-panel__input").fill("潮间带");
    await expect(page.locator(".search-result").filter({ hasText: "潮间带来信" })).toBeVisible();
    await page.locator(".search-result").filter({ hasText: "潮间带来信" }).first().click();
    await page.waitForURL("**/collections/letters-from-the-intertidal");
    await expect(page.locator(".exhibition__title")).toHaveText("潮间带来信");
    const stored = await page.evaluate(() => JSON.parse(window.localStorage.getItem("terra-lens:search-history") ?? "[]"));
    expect(stored[0]).toBe("潮间带");

    // Unmatched queries explain the scope and never fabricate results; Esc closes and restores focus.
    await page.keyboard.press("Control+k");
    await page.locator(".search-panel__input").fill("不存在的物种zzz");
    await expect(page.locator(".search-state--empty")).toContainText("没有找到与“不存在的物种zzz”匹配的公开影像");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveJSProperty("open", false);
    await expect(page.getByRole("button", { name: "搜索影像、物种、地点与摄影师" })).toBeVisible();
  });

  test("header search button and backdrop close work; clearing history is real", async ({ page }) => {
    await gotoHome(page);
    const trigger = page.getByRole("button", { name: "搜索影像、物种、地点与摄影师" });
    const dialog = page.locator(".tl-search");
    await trigger.click();
    await expect(dialog).toHaveJSProperty("open", true);
    await page.locator(".search-panel__close").click();
    await expect(dialog).toHaveJSProperty("open", false);
    await expect(trigger).toBeFocused();
    await trigger.click();
    await expect(dialog).toHaveJSProperty("open", true);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveJSProperty("open", false);
    await expect(trigger).toBeFocused();

    // Seed a history entry via a completed search then clear it from the palette.
    await trigger.click();
    await page.locator(".search-panel__input").fill("江栗");
    await expect(page.locator(".search-result").first()).toBeVisible();
    await page.locator(".search-result").first().click();
    await page.waitForURL("**/photos/ph_gull");
    await page.keyboard.press("Control+k");
    await expect(page.locator(".search-chip")).toContainText("江栗");
    await page.locator(".search-suggest__clear").click();
    await expect(page.locator(".search-chip")).toHaveCount(0);
    expect(await page.evaluate(() => JSON.parse(window.localStorage.getItem("terra-lens:search-history") ?? "[]"))).toEqual([]);
    await page.mouse.click(8, 8);
    await expect(dialog).toHaveJSProperty("open", false);
  });

  test("collections index lists every approved exhibition and opens the real exhibition with its plates", async ({
    page,
    request,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await page.goto("/collections", { waitUntil: "networkidle" });
    const apiCollections = ((await (await request.get("/api/collections")).json()) as {
      collections: Array<{ title: string }>;
    }).collections;
    expect(apiCollections.length).toBeGreaterThanOrEqual(6);
    await expect(page.locator(".collections-lead__title")).toHaveText("雾线以南");
    await expect(page.locator(".collection-card")).toHaveCount(apiCollections.length - 1);
    for (const title of ["月相之下", "苔藓时钟", "潮间带来信", "雪线之上", "湖岸拾遗"]) {
      await expect(page.locator(".collections-body")).toContainText(title);
    }
    await expect(page.locator(".collection-card").filter({ hasText: "湖岸拾遗" }).locator(".collection-card__status")).toHaveText("专题档案");

    await page.locator(".collections-lead__hit").click();
    await page.waitForURL("**/collections/south-of-the-mist-line");
    await expect(page.locator(".exhibition__title")).toHaveText("雾线以南");
    await expect(page.locator(".exhibition__cover .tl-image")).toHaveClass(/is-loaded/);
    await expect(page.locator(".exhibition-plate")).toHaveCount(4);
    await expect(page.locator(".exhibition-plate__cap-head h3").first()).toHaveText("雾中涉水");
    await expect(page.locator(".exhibition-plate__exif").first()).toContainText("Sony α1 II");
    // Every plate image is lazy/eager loaded into a stable frame.
    for (let index = 0; index < 4; index += 1) {
      await page.locator(".exhibition-plate").nth(index).scrollIntoViewIfNeeded();
    }
    await expect(page.locator(".exhibition-plate .tl-image.is-loaded")).toHaveCount(4);

    // Opening the gallery viewer from an exhibition keeps that exhibition as context.
    const zoom = page.locator(".exhibition-plate__zoom").nth(1);
    await zoom.click();
    await expect(page.locator(".tl-lightbox")).toHaveJSProperty("open", true);
    await expect(page.locator(".lb-info__title")).toHaveText("芦苇边的哨兵");
    await expect(page.locator(".lb-counter")).toContainText("04");
    await page.keyboard.press("Escape");
    await expect(page.locator(".tl-lightbox")).not.toHaveJSProperty("open", true);

    // Missing / unpublished exhibition slugs show the designed error state.
    await page.goto("/collections/not-a-real-exhibition", { waitUntil: "networkidle" });
    await expect(page.locator(".explore-state h2")).toContainText("尚未公开展出");
    // The intentional missing-record probe logs the browser's own 404 resource error; no script errors are allowed.
    expect(errors.filter((message) => !message.includes("404"))).toEqual([]);
  });
});
