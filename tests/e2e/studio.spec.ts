import { expect, test } from "@playwright/test";
import { createPendingPhoto, devHeaders, signInAsDev } from "./helpers";

function stamp(): string {
  return `${Date.now()}-${Math.floor(Math.random() * 10_000)}`;
}

test.describe("Studio access, review and curation", () => {
  test("visitor sees an access gate, switches to reviewer locally and loads the queue", async ({ page }) => {
    await signInAsDev(page, "visitor@terra-lens.test");
    await page.goto("/review");
    await page.waitForLoadState("networkidle");
    await expect(page.locator(".studio-access h1")).toHaveText("这里需要审核员权限");
    await expect(page.locator(".studio-access__identity")).toContainText("visitor@terra-lens.test");

    await page.locator(".studio-access select").selectOption("reviewer@terra-lens.test");
    await expect(page.locator(".studio-heading h1")).toHaveText("待审队列", { timeout: 15_000 });
    await expect(page.locator(".studio-bar .role-chip")).toHaveText("审核员");
    await expect(page.locator(".studio-tabs")).toContainText("审核队列");
    await expect(page.locator(".studio-tabs")).not.toContainText("首页策展");
    await expect(page.getByRole("heading", { name: "待审照片" })).toBeVisible();
  });

  test("visitor cannot open the admin workspace even through client navigation", async ({ page }) => {
    await signInAsDev(page, "visitor@terra-lens.test");
    await page.goto("/admin/featured");
    await page.waitForLoadState("networkidle");
    await expect(page.locator(".studio-access h1")).toHaveText("这里需要管理员权限");
    await expect(page.locator(".review-layout, .curator-grid")).toHaveCount(0);
  });

  test("reviewer rejects with a required note, approves public content, and reviews a collection", async ({
    page,
    request,
  }) => {
    const id = stamp();
    const rejectTitle = `E2E 待拒绝照片 ${id}`;
    const approveTitle = `E2E 待通过照片 ${id}`;
    await createPendingPhoto(request, rejectTitle);
    await createPendingPhoto(request, approveTitle);

    await signInAsDev(page, "reviewer@terra-lens.test");
    await page.goto("/review");
    await page.waitForLoadState("networkidle");
    await expect(page.locator(".studio-heading h1")).toHaveText("待审队列");

    // Reject flow: empty note is blocked client-side; a note is required and persisted.
    let card = page.locator(".review-column .review-card").filter({ hasText: rejectTitle });
    await expect(card).toBeVisible();
    await card.getByRole("button", { name: "拒绝" }).click();
    await expect(card.locator(".review-card__error")).toContainText("拒绝作品时");
    await card.locator("textarea").fill("E2E：画面主体细节不足，建议补充更清晰的物种特征。");
    await card.getByRole("button", { name: "拒绝" }).click();
    await expect(card).toHaveCount(0, { timeout: 10_000 });
    await expect(page.locator(".review-log")).toContainText(rejectTitle);
    await expect(page.locator(".review-log")).toContainText("已拒绝");

    const publicAfterReject = (await (await request.get("/api/photos?limit=24")).json()) as {
      photos: Array<{ title: string }>;
    };
    expect(publicAfterReject.photos.some((photo) => photo.title === rejectTitle)).toBe(false);

    // Approve flow: approved photo becomes public immediately.
    card = page.locator(".review-column .review-card").filter({ hasText: approveTitle });
    await expect(card).toBeVisible();
    await card.locator("textarea").fill("E2E：影像真实，物种与地点信息一致，通过。");
    await card.getByRole("button", { name: /通过并公开/ }).click();
    await expect(card).toHaveCount(0, { timeout: 10_000 });
    await expect
      .poll(async () => {
        const payload = (await (await request.get("/api/photos?limit=24")).json()) as {
          photos: Array<{ title: string }>;
        };
        return payload.photos.some((photo) => photo.title === approveTitle);
      })
      .toBe(true);
    await expect(page.locator(".review-log")).toContainText(approveTitle);

    // Pending collection from the demo seed: approve it and confirm public visibility.
    const collectionCard = page.locator(".review-side .review-card").filter({ hasText: "湖心来信" });
    await expect(collectionCard).toBeVisible();
    await collectionCard.locator("textarea").fill("E2E：作品集叙事完整，主题与封面一致，通过。");
    await collectionCard.getByRole("button", { name: "通过作品集" }).click();
    await expect(collectionCard).toHaveCount(0, { timeout: 10_000 });
    const approvedCollection = await request.get("/api/collections/letters-from-the-lake");
    expect(approvedCollection.status()).toBe(200);
  });

  test("admin creates a collection, features/reorders/unfeatures it, and appoints/revokes a reviewer", async ({
    page,
  }) => {
    const id = stamp();
    const slug = `e2e-ui-curation-${id}`;
    const title = `E2E 界面策展 ${id}`;
    const reviewerEmail = `e2e-ui-reviewer-${id}@terra-lens.test`;
    const reviewerName = `E2E 审核员 ${id.slice(-4)}`;
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });

    await signInAsDev(page, "admin@terra-lens.test");
    await page.goto("/admin/featured");
    await page.waitForLoadState("networkidle");
    await expect(page.locator(".studio-heading h1")).toHaveText("首页策展台");
    await expect(page.locator(".curator-list--sortable .curator-row").first()).toBeVisible();

    // New collection dialog.
    await page.getByRole("button", { name: "新建作品集" }).click();
    await expect(page.locator(".create-dialog")).toBeVisible();
    await page.locator("#new-collection-title").fill(title);
    await page.locator("#new-collection-slug").fill(slug);
    await page.locator("#new-collection-theme").fill("E2E 亚高山针叶林");
    await page
      .locator("#new-collection-description")
      .fill("由端到端测试创建的策展作品集：它用于验证创建、设为首页展示、调整顺序与取消展示的完整链路。");
    await page.locator("#new-collection-cover").selectOption("demo:snowpeak-cloud");
    await page.getByRole("button", { name: "创建作品集" }).click();
    await expect(page.locator(".create-dialog")).toBeHidden({ timeout: 10_000 });

    // It appears in the approved-but-not-featured column.
    let availableRow = page.locator(".curator-list--available .curator-row").filter({ hasText: title });
    await expect(availableRow).toBeVisible();

    // Feature it.
    await availableRow.getByRole("button", { name: /设为首页展示/ }).click();
    await expect(
      page.locator(".curator-list--sortable .curator-row").filter({ hasText: title }),
    ).toBeVisible({ timeout: 10_000 });
    await expect(availableRow).toHaveCount(0);
    const orderBefore = await page.locator(".curator-list--sortable .curator-row__info strong").allInnerTexts();
    expect(orderBefore[orderBefore.length - 1]).toBe(title);

    // Reorder it one step up with the keyboard-friendly button.
    let featuredRow = page.locator(".curator-list--sortable .curator-row").filter({ hasText: title });
    await featuredRow.getByRole("button", { name: new RegExp(`将《${title}》上移一位`) }).click();
    await expect
      .poll(async () => {
        const names = await page.locator(".curator-list--sortable .curator-row__info strong").allInnerTexts();
        return names.indexOf(title);
      })
      .toBe(orderBefore.length - 2);

    // Unfeature it again.
    await featuredRow.getByRole("button", { name: "取消展示" }).click();
    await expect(page.locator(".curator-list--sortable .curator-row").filter({ hasText: title })).toHaveCount(0, {
      timeout: 10_000,
    });
    await expect(page.locator(".curator-list--available .curator-row").filter({ hasText: title })).toBeVisible();

    // Appoint a reviewer.
    await page.locator("#appoint-email").fill(reviewerEmail);
    await page.locator("#appoint-name").fill(reviewerName);
    await page.getByRole("button", { name: "任命为审核员" }).click();
    const reviewerRow = page.locator(".reviewers-list").first().locator("li").filter({ hasText: reviewerEmail });
    await expect(reviewerRow).toBeVisible({ timeout: 10_000 });
    await expect(reviewerRow).toContainText(reviewerName);
    await expect(reviewerRow.locator(".role-chip")).toHaveText("审核员");

    // Revoke via the native confirmation dialog.
    await reviewerRow.getByRole("button", { name: /撤销/ }).click();
    await expect(page.locator(".confirm-dialog")).toBeVisible();
    await expect(page.locator(".confirm-dialog")).toContainText(reviewerEmail);
    await page.getByRole("button", { name: "确认撤销" }).click();
    await expect(page.locator(".confirm-dialog")).toBeHidden({ timeout: 10_000 });
    await expect(
      page.locator(".reviewers-list").first().locator("li").filter({ hasText: reviewerEmail }),
    ).toHaveCount(0);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("admin can reorder the homepage carousel by dragging rows", async ({ page, request }) => {
    const adminHeaders = devHeaders("admin@terra-lens.test");
    const originalPayload = (await (
      await request.get("/api/admin/featured", { headers: adminHeaders })
    ).json()) as { collections: Array<{ id: string; featured: boolean; featuredOrder: number | null }> };
    const originalFeatured = originalPayload.collections
      .filter((collection) => collection.featured)
      .sort((a, b) => (a.featuredOrder ?? 0) - (b.featuredOrder ?? 0));
    expect(originalFeatured.length).toBeGreaterThanOrEqual(3);
    const originalIds = originalFeatured.map((collection) => collection.id);

    const consoleErrors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    await signInAsDev(page, "admin@terra-lens.test");
    await page.goto("/admin/featured");
    await page.waitForLoadState("networkidle");

    const rows = page.locator(".curator-list--sortable .curator-row");
    const before = await page.locator(".curator-list--sortable .curator-row__info strong").allInnerTexts();
    expect(before.length).toBe(originalIds.length);
    const movedTitle = before[2];
    const expected = [before[2], before[0], before[1], ...before.slice(3)];

    try {
      await rows.nth(2).dragTo(rows.nth(0));
      await expect(page.locator(".studio-toast")).toContainText(`已把《${movedTitle}》移动到第 1 位`);
      await expect
        .poll(async () => page.locator(".curator-list--sortable .curator-row__info strong").allInnerTexts())
        .toEqual(expected);

      // D1 order matches the optimistic UI after the reorder request settles.
      const persisted = (await (
        await request.get("/api/collections/featured")
      ).json()) as { collections: Array<{ id: string }> };
      expect(persisted.collections.map((collection) => collection.id)).toEqual([
        originalIds[2],
        originalIds[0],
        originalIds[1],
        ...originalIds.slice(3),
      ]);
    } finally {
      // Leave the shared demo archive in its original homepage order.
      const restore = await request.put("/api/admin/featured/order", {
        headers: { "Content-Type": "application/json", ...adminHeaders },
        data: { ids: originalIds },
      });
      expect(restore.status()).toBe(200);
    }
    expect(consoleErrors).toEqual([]);
  });
});
