import { expect, test } from "@playwright/test";
import { gotoHome } from "./helpers";

test.describe("Footer wordmark pointer field", () => {
  test("desktop wordmark slices and shifts blocks around the moving pointer, then returns to rest", async ({ page }) => {
    await gotoHome(page);
    const stage = page.locator(".tl-footer__wordmark-stage");
    const canvas = page.locator(".tl-footer__wordmark-canvas");
    const text = page.locator(".tl-footer__wordmark-text");
    await stage.scrollIntoViewIfNeeded();
    await expect(stage).toHaveAttribute("data-wordmark-effect", "canvas");
    await expect(canvas).toBeVisible();
    // The component explicitly loads the italic display face and redraws before signalling ready.
    await expect(stage).toHaveAttribute("data-wordmark-ready", "true");
    await page.waitForTimeout(700);
    // Canvas owns the raster and reads its font from the styled DOM fallback.
    await expect(text).toBeHidden();
    await expect(text).toHaveText("Terra Lens");

    const signature = () =>
      canvas.evaluate((el) => {
        const element = el as HTMLCanvasElement;
        const data = element.getContext("2d")!.getImageData(0, 0, element.width, element.height).data;
        let hash = 2166136261;
        for (let index = 0; index < data.length; index += 4) {
          hash ^= data[index] | (data[index + 1] << 8) | (data[index + 2] << 16) | (data[index + 3] << 24);
          hash = Math.imul(hash, 16777619);
        }
        return (hash >>> 0).toString(16);
      });

    // Let font-ready / ResizeObserver redraws settle before recording the resting raster.
    let previous = await signature();
    await expect
      .poll(
        async () => {
          const current = await signature();
          const stable = current === previous;
          previous = current;
          return stable;
        },
        { timeout: 4000, intervals: [120, 160, 200, 240] },
      )
      .toBe(true);
    const initialHash = previous;
    // Keep a device-pixel copy of the resting frame in the page for the final perceptual check.
    await canvas.evaluate((el) => {
      const element = el as HTMLCanvasElement;
      (window as unknown as Record<string, unknown>).__tlWordmarkRest = element
        .getContext("2d")!
        .getImageData(0, 0, element.width, element.height).data;
    });

    const box = await stage.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThan(1150);

    // Pointer over the left half: blocks near the pointer move, canvas pixels change strongly.
    await page.mouse.move(box!.x + box!.width * 0.32, box!.y + box!.height * 0.54, { steps: 12 });
    await expect(stage).toHaveAttribute("data-wordmark-active", "true");
    await page.waitForTimeout(420);
    const atLeft = await signature();
    expect(atLeft).not.toBe(initialHash);

    // Moving to the right half moves the radial field with the pointer; the image differs again.
    await page.mouse.move(box!.x + box!.width * 0.68, box!.y + box!.height * 0.44, { steps: 16 });
    await expect(stage).toHaveAttribute("data-wordmark-active", "true");
    await page.waitForTimeout(420);
    const atRight = await signature();
    expect(atRight).not.toBe(atLeft);

    // A stationary pointer settles on a stable distorted frame; it does not jitter endlessly.
    await page.waitForTimeout(500);
    const settledA = await signature();
    await page.waitForTimeout(260);
    const settledB = await signature();
    expect(settledB).toBe(settledA);

    // Leaving the wordmark eases all displacement to zero and restores the resting image.
    await page.mouse.move(Math.max(4, box!.x - 120), Math.max(4, box!.y - 100));
    await expect(stage).toHaveAttribute("data-wordmark-active", "false", { timeout: 5000 });
    await expect(stage).toHaveAttribute("data-wordmark-energy", "0.0000");
    await page.waitForTimeout(180);
    const restHash = await signature();
    expect(restHash).not.toBe(atRight);
    expect(restHash).not.toBe(atLeft);
    await page.waitForTimeout(220);
    expect(await signature()).toBe(restHash);
    const diff = await canvas.evaluate((el) => {
      const element = el as HTMLCanvasElement;
      const data = element.getContext("2d")!.getImageData(0, 0, element.width, element.height).data;
      const before = (window as unknown as { __tlWordmarkRest: Uint8ClampedArray }).__tlWordmarkRest;
      let differing = 0;
      let sum = 0;
      for (let index = 0; index < data.length; index += 1) {
        const delta = Math.abs(data[index] - before[index]);
        if (delta) {
          differing += 1;
          sum += delta;
        }
      }
      return { differing, sum, pixels: data.length };
    });
    // Rest returns to the resting picture, not to a hover frame: only a few hundred
    // anti-aliasing samples may round differently (< 0.07% of 1.45M pixels) depending
    // on the software rasterizer's cache state; hover frames differ far more broadly.
    expect(diff.differing).toBeLessThan(900);
    expect(diff.sum).toBeLessThan(18000);

    // Synthetic non-mouse input never activates the effect or mutates the resting canvas.
    await stage.dispatchEvent("pointerenter", { pointerType: "touch", clientX: box!.x + 300, clientY: box!.y + 100 });
    await page.waitForTimeout(220);
    await expect(stage).toHaveAttribute("data-wordmark-active", "false");
    expect(await signature()).toBe(restHash);
  });
});

test.describe("Footer wordmark · reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("shows the static DOM wordmark, creates no canvas and ignores pointer movement", async ({ page }) => {
    await gotoHome(page);
    const stage = page.locator(".tl-footer__wordmark-stage");
    const text = page.locator(".tl-footer__wordmark-text");
    await stage.scrollIntoViewIfNeeded();
    await expect(stage).toHaveAttribute("data-wordmark-effect", "static");
    await expect(page.locator(".tl-footer__wordmark-canvas")).toHaveCount(0);
    await expect(text).toBeVisible();
    const box = await stage.boundingBox();
    await page.mouse.move(box!.x + box!.width * 0.34, box!.y + box!.height * 0.5);
    await page.mouse.move(box!.x + box!.width * 0.62, box!.y + box!.height * 0.5, { steps: 8 });
    await page.waitForTimeout(250);
    await expect(stage).not.toHaveAttribute("data-wordmark-active", "true");
    await expect(page.locator(".tl-footer__wordmark-canvas")).toHaveCount(0);
    await expect(text).toBeVisible();
  });
});
