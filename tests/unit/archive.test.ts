import { describe, expect, it } from "vitest";
import type { CollectionDTO, PhotoDTO } from "../../src/shared/types";
import {
  buildArchiveFacets,
  photoArchiveCode,
  pickHeroSlides,
  queryMatches,
  queryPhotos,
  relatedPhotos,
  type ArchiveCollection,
  type ArchiveData,
} from "../../src/client/lib/archive";

function photo(overrides: Partial<PhotoDTO> & { id: string; title: string }): PhotoDTO {
  const images = { thumb: "t.jpg", card: "c.jpg", hero: "h.jpg" };
  return {
    speciesName: "大白鹭 · Ardea alba",
    location: "若尔盖 · 花湖湿地",
    shotAt: "2026-09-14",
    exif: { camera: "Sony a1 II", aperture: "f/4" },
    width: 2000,
    height: 1334,
    imageId: "demo:egret",
    images,
    photographer: { id: "usr_lin", displayName: "林知遥" },
    collection: { id: "col_mist", title: "雾线以南", slug: "mist", theme: "高原湿地" },
    createdAt: "2026-10-01T00:00:00.000Z",
    ...overrides,
  };
}

const colMist: ArchiveCollection = {
  id: "col_mist",
  title: "雾线以南",
  slug: "mist",
  theme: "高原湿地",
  description: "desc",
  coverImageId: "demo:egret",
  images: { thumb: "t", card: "c", hero: "h" },
  status: "approved",
  featured: true,
  featuredOrder: 1,
  createdAt: "2026-10-01T00:00:00.000Z",
  photographer: { id: "usr_lin", displayName: "林知遥" },
  photoCount: 2,
};

const colMoon: ArchiveCollection = {
  ...colMist,
  id: "col_moon",
  title: "月相之下",
  slug: "moon",
  theme: "夜行性鸟兽",
  coverImageId: "demo:owl",
  featuredOrder: 2,
  photoCount: 1,
};

const photos: PhotoDTO[] = [
  photo({
    id: "ph_egret",
    title: "雾中涉水",
    imageId: "demo:egret",
    createdAt: "2026-10-03T00:00:00.000Z",
    shotAt: "2026-09-16",
  }),
  photo({
    id: "ph_heron",
    title: "芦苇边的哨兵",
    speciesName: "夜鹭 · Nycticorax nycticorax",
    location: "若尔盖 · 黑河牧场",
    imageId: "demo:heron",
    shotAt: "2026-09-12",
    createdAt: "2026-10-02T00:00:00.000Z",
    exif: { camera: "Nikon Z8" },
  }),
  photo({
    id: "ph_owl",
    title: "冷杉深处的凝视",
    speciesName: "长尾林鸮 · Strix uralensis",
    location: "滇西北 · 白马雪山",
    imageId: "demo:owl",
    photographer: { id: "usr_zhou", displayName: "周野" },
    collection: { id: "col_moon", title: "月相之下", slug: "moon", theme: "夜行性鸟兽" },
    shotAt: "2026-10-02",
    createdAt: "2026-10-04T00:00:00.000Z",
    exif: { camera: "Canon R5", lens: "RF 100-500mm" },
  }),
  photo({
    id: "ph_gull",
    title: "浮木上的歇脚",
    speciesName: "黑头鸥 · Chroicocephalus ridibundus",
    location: "洱海 · 龙龛码头",
    imageId: "demo:gull",
    photographer: { id: "usr_jiang", displayName: "江栗" },
    collection: null,
    shotAt: "2026-03-08",
    createdAt: "2026-10-05T00:00:00.000Z",
    exif: {},
  }),
];

const collection = (base: ArchiveCollection, list: PhotoDTO[]): ArchiveCollection => ({
  ...base,
  photos: list,
  photoCount: list.length,
});

const archive: ArchiveData = {
  photos,
  collections: [
    collection(colMist, [photos[0], photos[1]]),
    collection(colMoon, [photos[2]]),
  ],
  featuredCollections: [
    collection(colMist, [photos[0], photos[1]]),
    collection(colMoon, [photos[2]]),
  ],
  loadedAt: Date.now(),
  partial: false,
};

const baseQuery = {
  query: "",
  species: "",
  place: "",
  photographer: "",
  collection: "",
  featuredOnly: false,
  sort: "newest" as const,
};

describe("archive read model", () => {
  it("filters by real fields, composes filters and performs case-insensitive multi-term search", () => {
    expect(queryPhotos(archive, { ...baseQuery, species: "大白鹭 · Ardea alba" }).map((p) => p.id)).toEqual(["ph_egret"]);
    expect(queryPhotos(archive, { ...baseQuery, place: "若尔盖 · 黑河牧场" }).map((p) => p.id)).toEqual(["ph_heron"]);
    expect(queryPhotos(archive, { ...baseQuery, photographer: "usr_zhou" }).map((p) => p.id)).toEqual(["ph_owl"]);
    expect(queryPhotos(archive, { ...baseQuery, collection: "col_moon" }).map((p) => p.id)).toEqual(["ph_owl"]);
    expect(queryPhotos(archive, { ...baseQuery, featuredOnly: true }).map((p) => p.id)).toEqual([
      "ph_owl",
      "ph_egret",
      "ph_heron",
    ]);
    // Both 林知遥 works contain "湿地" somewhere in their real metadata: egret's location/collection and heron's exhibition theme.
    expect(queryPhotos(archive, { ...baseQuery, query: "林知遥 湿地" }).map((p) => p.id)).toEqual(["ph_egret", "ph_heron"]);
    expect(queryPhotos(archive, { ...baseQuery, query: "canon" }).map((p) => p.id)).toEqual(["ph_owl"]);
    expect(queryPhotos(archive, { ...baseQuery, query: "不存在" })).toEqual([]);
    expect(queryMatches("Ardea alba", "ALBA ardea")).toBe(true);
  });

  it("sorts by archive date, actual shot date, title and featured-collection priority", () => {
    expect(queryPhotos(archive, baseQuery).map((p) => p.id)).toEqual(["ph_gull", "ph_owl", "ph_egret", "ph_heron"]);
    expect(queryPhotos(archive, { ...baseQuery, sort: "oldest" }).map((p) => p.id)).toEqual([
      "ph_heron",
      "ph_egret",
      "ph_owl",
      "ph_gull",
    ]);
    expect(queryPhotos(archive, { ...baseQuery, sort: "shot-desc" }).map((p) => p.id)).toEqual([
      "ph_owl",
      "ph_egret",
      "ph_heron",
      "ph_gull",
    ]);
    expect(queryPhotos(archive, { ...baseQuery, sort: "shot-asc" }).map((p) => p.id)).toEqual([
      "ph_gull",
      "ph_heron",
      "ph_egret",
      "ph_owl",
    ]);
    const featured = queryPhotos(archive, { ...baseQuery, sort: "featured" }).map((p) => p.id);
    expect(featured[featured.length - 1]).toBe("ph_gull");
    const titles = queryPhotos(archive, { ...baseQuery, sort: "title" }).map((p) => p.title);
    expect(titles).toEqual([...titles].sort((a, b) => a.localeCompare(b, "zh-Hans-CN")));
  });

  it("builds facets and photographers only from the real archive with accurate counts", () => {
    const facets = buildArchiveFacets(archive);
    expect(facets.species).toHaveLength(4);
    expect(facets.places).toHaveLength(4);
    expect(facets.photographers.map((p) => [p.label, p.count])).toEqual([
      ["林知遥", 2],
      ["周野", 1],
      ["江栗", 1],
    ].sort((a, b) => Number(b[1]) - Number(a[1]) || String(a[0]).localeCompare(String(b[0]), "zh-Hans-CN")));
    expect(facets.collections).toEqual([
      { value: "col_mist", label: "雾线以南", count: 2 },
      { value: "col_moon", label: "月相之下", count: 1 },
    ]);
  });

  it("picks hero slides from featured exhibition covers in curator order", () => {
    const slides = pickHeroSlides(archive);
    expect(slides.map((p) => p.id)).toEqual(["ph_egret", "ph_owl"]);
    // Without a matching cover photo it falls back to the first landscape work.
    const noMatch: ArchiveData = {
      ...archive,
      featuredCollections: [{ ...collection(colMist, [photos[1], photos[0]]), coverImageId: "demo:missing" }],
    };
    expect(pickHeroSlides(noMatch)[0].id).toBe("ph_heron");
  });

  it("derives related works from collection, photographer, species and locality without duplicates or self", () => {
    const related = relatedPhotos(photos[0], archive);
    expect(related.map((p) => p.id)).toEqual(["ph_heron"]);
    expect(related.every((p) => p.id !== photos[0].id)).toBe(true);
    expect(new Set(related.map((p) => p.id)).size).toBe(related.length);
    expect(relatedPhotos(photos[3], archive).map((p) => p.id)).toEqual([]);
  });

  it("derives a readable archive code from the real record id", () => {
    expect(photoArchiveCode(photos[0])).toBe("EGRET");
    expect(photoArchiveCode({ ...photos[0], id: "ph_e2e-abc_123" })).toBe("E2EABC12");
  });
});
