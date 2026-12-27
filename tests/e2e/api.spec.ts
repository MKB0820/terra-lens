import { expect, test } from "@playwright/test";
import { DEMO_IMAGE_BUFFER, createPendingPhoto, devHeaders } from "./helpers";

function uniqueStamp(): string {
  return `${Date.now()}-${Math.floor(Math.random() * 10_000)}`;
}

test.describe("API contract and RBAC", () => {
  test("public feeds only return approved data and sorted featured collections", async ({ request }) => {
    const featuredResponse = await request.get("/api/collections/featured");
    expect(featuredResponse.status()).toBe(200);
    const { collections } = (await featuredResponse.json()) as {
      collections: Array<{
        id: string;
        slug: string;
        status: string;
        featured: boolean;
        featuredOrder: number | null;
      }>;
    };
    expect(collections.length).toBeGreaterThan(0);
    expect(collections.length).toBeLessThanOrEqual(12);
    for (const collection of collections) {
      expect(collection.status).toBe("approved");
      expect(collection.featured).toBe(true);
      expect(typeof collection.featuredOrder).toBe("number");
    }
    const orders = collections.map((collection) => collection.featuredOrder ?? 0);
    expect(orders).toEqual([...orders].sort((a, b) => a - b));

    // The seeded pending collection is never public.
    expect((await request.get("/api/collections/letters-from-the-lake")).status()).toBe(404);

    const photosResponse = await request.get("/api/photos?limit=24");
    expect(photosResponse.status()).toBe(200);
    const { photos } = (await photosResponse.json()) as {
      photos: Array<{ id: string; title: string; collection: { slug: string } | null; images: Record<string, string> }>;
    };
    expect(photos.length).toBeGreaterThan(0);
    for (const photo of photos) {
      expect(photo.id).not.toBe("ph_pending_lakefog");
      expect(photo.id).not.toBe("ph_pending_pier");
      expect(photo.collection?.slug).not.toBe("letters-from-the-lake");
      expect(photo.images).toHaveProperty("thumb");
      expect(photo.images).toHaveProperty("card");
      expect(photo.images).toHaveProperty("hero");
    }
  });

  test("reviewer/admin boundaries are enforced in the Worker, not only the UI", async ({ request }) => {
    expect((await request.get("/api/review/queue")).status()).toBe(401);
    expect(
      (await request.get("/api/review/queue", { headers: devHeaders("visitor@terra-lens.test") })).status(),
    ).toBe(403);

    const reviewerQueue = await request.get("/api/review/queue", {
      headers: devHeaders("reviewer@terra-lens.test"),
    });
    expect(reviewerQueue.status()).toBe(200);
    const queue = (await reviewerQueue.json()) as { photos: unknown[]; collections: unknown[] };
    expect(Array.isArray(queue.photos)).toBe(true);
    expect(Array.isArray(queue.collections)).toBe(true);

    // A reviewer must not be able to touch homepage curation.
    const forbiddenPatch = await request.patch("/api/admin/featured/col_shore", {
      headers: devHeaders("reviewer@terra-lens.test"),
      data: { featured: true },
    });
    expect(forbiddenPatch.status()).toBe(403);
    expect((await request.get("/api/admin/featured", { headers: devHeaders("reviewer@terra-lens.test") })).status()).toBe(403);

    const adminFeatured = await request.get("/api/admin/featured", {
      headers: devHeaders("admin@terra-lens.test"),
    });
    expect(adminFeatured.status()).toBe(200);
    const { collections } = (await adminFeatured.json()) as {
      collections: Array<{ id: string; status: string; featured: boolean }>;
    };
    expect(collections.every((collection) => collection.status === "approved")).toBe(true);
    expect(collections.some((collection) => collection.id === "col_shore" && !collection.featured)).toBe(true);

    // Studio session bootstrap works under the protected-style route in dev bypass.
    const studioMe = await request.get("/api/review/me", {
      headers: devHeaders("admin@terra-lens.test"),
    });
    expect(studioMe.status()).toBe(200);
    const me = (await studioMe.json()) as { role: string; canAdmin: boolean; canReview: boolean; user: { email: string } };
    expect(me.role).toBe("admin");
    expect(me.canAdmin).toBe(true);
    expect(me.canReview).toBe(true);
    expect(me.user.email).toBe("admin@terra-lens.test");
  });

  test("upload chain: Turnstile, direct upload, confirm, private-until-approved, review log", async ({ request }) => {
    const invalidTurnstile = await request.post("/api/upload-url", {
      headers: { "Content-Type": "application/json" },
      data: {
        turnstileToken: "not-a-valid-token",
        filename: "egret.jpg",
        contentType: "image/jpeg",
        size: DEMO_IMAGE_BUFFER.byteLength,
      },
    });
    expect(invalidTurnstile.status()).toBe(403);
    expect((await invalidTurnstile.json()).error.code).toBe("TURNSTILE_FAILED");

    const wrongContentType = await request.post("/api/upload-url", {
      headers: { "Content-Type": "text/plain" },
      data: "hello",
    });
    expect(wrongContentType.status()).toBe(415);

    const stamp = uniqueStamp();
    const title = `E2E API 审核 ${stamp}`;
    const pending = await createPendingPhoto(request, title);

    // Pending uploads never leak to public feeds.
    const publicPhotos = (await (await request.get("/api/photos?limit=24")).json()) as {
      photos: Array<{ id: string; title: string }>;
    };
    expect(publicPhotos.photos.some((photo) => photo.id === pending.id || photo.title === title)).toBe(false);

    const reviewerHeaders = { "Content-Type": "application/json", ...devHeaders("reviewer@terra-lens.test") };
    const queue = (await (
      await request.get("/api/review/queue", { headers: devHeaders("reviewer@terra-lens.test") })
    ).json()) as { photos: Array<{ id: string }> };
    expect(queue.photos.some((photo) => photo.id === pending.id)).toBe(true);

    // Rejecting requires a note.
    const rejectWithoutNote = await request.post(`/api/review/photo/${pending.id}`, {
      headers: reviewerHeaders,
      data: { action: "reject", note: "" },
    });
    expect(rejectWithoutNote.status()).toBe(400);

    const reject = await request.post(`/api/review/photo/${pending.id}`, {
      headers: reviewerHeaders,
      data: { action: "reject", note: "E2E 自动化测试：主体信息不足，拒绝并保留记录。" },
    });
    expect(reject.status()).toBe(200);
    const rejected = (await reject.json()) as { status: string; targetType: string; reviewedBy: { email: string } };
    expect(rejected.status).toBe("rejected");
    expect(rejected.targetType).toBe("photo");
    expect(rejected.reviewedBy.email).toBe("reviewer@terra-lens.test");

    // A reviewed target cannot be processed twice.
    const secondReview = await request.post(`/api/review/photo/${pending.id}`, {
      headers: reviewerHeaders,
      data: { action: "approve", note: "second attempt" },
    });
    expect(secondReview.status()).toBe(409);
    expect((await secondReview.json()).error.code).toBe("ALREADY_REVIEWED");

    const queueAfter = (await (
      await request.get("/api/review/queue", { headers: devHeaders("reviewer@terra-lens.test") })
    ).json()) as { photos: Array<{ id: string }> };
    expect(queueAfter.photos.some((photo) => photo.id === pending.id)).toBe(false);

    const photosAfter = (await (await request.get("/api/photos?limit=24")).json()) as {
      photos: Array<{ id: string; title: string }>;
    };
    expect(photosAfter.photos.some((photo) => photo.id === pending.id || photo.title === title)).toBe(false);

    // Confirm cannot be repeated for the same Images id.
    const confirmAgain = await request.post("/api/photos/confirm", {
      headers: { "Content-Type": "application/json" },
      data: {
        imageId: pending.imageId,
        title,
        speciesName: "大白鹭 · Ardea alba",
        location: "若尔盖 · 花湖湿地",
      },
    });
    expect(confirmAgain.status()).toBe(409);
  });

  test("admin curation lifecycle and reviewer appointment/revocation", async ({ request }) => {
    const adminHeaders = { "Content-Type": "application/json", ...devHeaders("admin@terra-lens.test") };
    const stamp = uniqueStamp();
    const slug = `e2e-curation-${stamp}`;
    const title = `E2E 策展作品集 ${stamp}`;

    const create = await request.post("/api/admin/collections", {
      headers: adminHeaders,
      data: {
        title,
        slug,
        theme: "自动化测试湿地",
        description: "这是一个仅用于端到端测试的作品集，用来验证管理员创建、首页展示切换与排序能力。",
        coverImageId: "demo:egret",
        photoIds: [],
      },
    });
    expect(create.status()).toBe(201);
    const { collection } = (await create.json()) as {
      collection: { id: string; featured: boolean; status: string; slug: string };
    };
    expect(collection.status).toBe("approved");
    expect(collection.featured).toBe(false);
    expect(collection.slug).toBe(slug);

    // Public detail is now available.
    expect((await request.get(`/api/collections/${slug}`)).status()).toBe(200);

    // Reviewer cannot feature it; admin can.
    expect(
      (
        await request.patch(`/api/admin/featured/${collection.id}`, {
          headers: devHeaders("reviewer@terra-lens.test"),
          data: { featured: true },
        })
      ).status(),
    ).toBe(403);

    const feature = await request.patch(`/api/admin/featured/${collection.id}`, {
      headers: adminHeaders,
      data: { featured: true },
    });
    expect(feature.status()).toBe(200);
    const featured = (await feature.json()) as {
      collection: { featured: boolean; featuredOrder: number | null };
    };
    expect(featured.collection.featured).toBe(true);
    expect(featured.collection.featuredOrder).not.toBeNull();

    const publicFeatured = (await (await request.get("/api/collections/featured")).json()) as {
      collections: Array<{ id: string; featuredOrder: number | null }>;
    };
    expect(publicFeatured.collections.some((item) => item.id === collection.id)).toBe(true);
    const ids = publicFeatured.collections.map((item) => item.id);
    // Put the new collection first, then verify the public order follows D1.
    const reorder = await request.put("/api/admin/featured/order", {
      headers: adminHeaders,
      data: { ids: [collection.id, ...ids.filter((id) => id !== collection.id)] },
    });
    expect(reorder.status()).toBe(200);
    const afterReorder = (await (await request.get("/api/collections/featured")).json()) as {
      collections: Array<{ id: string }>;
    };
    expect(afterReorder.collections[0]?.id).toBe(collection.id);

    // Reviewer cannot reorder either.
    expect(
      (
        await request.put("/api/admin/featured/order", {
          headers: devHeaders("reviewer@terra-lens.test"),
          data: { ids: ids.filter((id) => id !== collection.id) },
        })
      ).status(),
    ).toBe(403);

    const unfeature = await request.patch(`/api/admin/featured/${collection.id}`, {
      headers: adminHeaders,
      data: { featured: false },
    });
    expect(unfeature.status()).toBe(200);
    const unfeatured = (await unfeature.json()) as {
      collection: { featured: boolean; featuredOrder: number | null };
    };
    expect(unfeatured.collection.featured).toBe(false);
    expect(unfeatured.collection.featuredOrder).toBeNull();
    const finalFeatured = (await (await request.get("/api/collections/featured")).json()) as {
      collections: Array<{ id: string }>;
    };
    expect(finalFeatured.collections.some((item) => item.id === collection.id)).toBe(false);

    // Appoint a reviewer by email, verify role, then revoke.
    const reviewerEmail = `e2e-reviewer-${stamp}@terra-lens.test`;
    const appoint = await request.post("/api/admin/reviewers", {
      headers: adminHeaders,
      data: { email: reviewerEmail, displayName: "E2E 审核员" },
    });
    expect(appoint.status()).toBe(201);
    const appointed = (await appoint.json()) as { user: { id: string; role: string; email: string } };
    expect(appointed.user.role).toBe("reviewer");
    expect(appointed.user.email).toBe(reviewerEmail);

    const me = (await (await request.get("/api/me", { headers: devHeaders(reviewerEmail) })).json()) as {
      role: string;
      canReview: boolean;
    };
    expect(me.role).toBe("reviewer");
    expect(me.canReview).toBe(true);

    // New reviewer can view the queue, visitor cannot.
    expect((await request.get("/api/review/queue", { headers: devHeaders(reviewerEmail) })).status()).toBe(200);

    const revoke = await request.delete(`/api/admin/reviewers/${appointed.user.id}`, {
      headers: devHeaders("admin@terra-lens.test"),
    });
    expect(revoke.status()).toBe(200);
    expect(((await revoke.json()) as { user: { role: string } }).user.role).toBe("visitor");
    expect((await request.get("/api/review/queue", { headers: devHeaders(reviewerEmail) })).status()).toBe(403);
    expect(
      (
        await request.delete(`/api/admin/reviewers/${appointed.user.id}`, {
          headers: devHeaders("admin@terra-lens.test"),
        })
      ).status(),
    ).toBe(409);

    // Admin accounts cannot be revoked through the reviewer endpoint.
    const adminUser = await request.get("/api/admin/reviewers", { headers: devHeaders("admin@terra-lens.test") });
    const users = (await adminUser.json()) as { admins: Array<{ id: string }> };
    expect(
      (
        await request.delete(`/api/admin/reviewers/${users.admins[0].id}`, {
          headers: devHeaders("admin@terra-lens.test"),
        })
      ).status(),
    ).toBe(403);
  });
});
