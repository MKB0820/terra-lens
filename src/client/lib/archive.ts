import type {
  CollectionDTO,
  CollectionsResponse,
  PhotosResponse,
  PhotoDTO,
  PublicPerson,
} from "../../shared/types";
import { apiGet } from "./api";
import { loadCollection } from "./collectionCache";

export type ArchiveCollection = CollectionDTO & { photos: PhotoDTO[] };

export interface ArchiveData {
  photos: PhotoDTO[];
  collections: ArchiveCollection[];
  featuredCollections: ArchiveCollection[];
  loadedAt: number;
  /** True when one of the public endpoints failed but other data is usable. */
  partial: boolean;
}

export type ArchiveSort = "newest" | "oldest" | "shot-desc" | "shot-asc" | "title" | "featured";

export interface ArchiveQuery {
  query: string;
  species: string;
  place: string;
  photographer: string;
  collection: string;
  featuredOnly: boolean;
  sort: ArchiveSort;
}

export interface FacetOption {
  value: string;
  label: string;
  count: number;
}

export interface PhotographerFacet extends FacetOption {
  person?: PublicPerson;
}

export interface ArchiveFacets {
  species: FacetOption[];
  places: FacetOption[];
  photographers: PhotographerFacet[];
  collections: FacetOption[];
  themes: FacetOption[];
}

/** Public archive cache is deliberately short-lived; reload always re-reads D1. */
export const ARCHIVE_TTL_MS = 30_000;

let archiveCache: ArchiveData | null = null;
let archivePromise: Promise<ArchiveData> | null = null;
let generation = 0;

export function getArchiveCache(): ArchiveData | null {
  return archiveCache;
}

export function clearArchiveCache(): void {
  generation += 1;
  archiveCache = null;
  archivePromise = null;
}

/**
 * Load every publicly reachable image using only existing APIs:
 *   GET /api/collections          -> approved exhibitions (up to 24)
 *   GET /api/collections/:slug    -> each exhibition's approved photos
 *   GET /api/photos?limit=24      -> latest approved photos, incl. uncategorised
 *
 * There is no server-side search/filter/pagination endpoint, so Explore
 * filters, Search, species/habitat indexes and related works are derived
 * from this real, published archive snapshot. No undocumented endpoint or
 * invented data is involved.
 */
export async function loadArchive(force = false): Promise<ArchiveData> {
  if (!force && archiveCache && Date.now() - archiveCache.loadedAt < ARCHIVE_TTL_MS) {
    return archiveCache;
  }
  if (!force && archivePromise) return archivePromise;

  const current = ++generation;
  const request = (async (): Promise<ArchiveData> => {
    const listed = await apiGet<CollectionsResponse>("/api/collections");
    const settled = await Promise.allSettled(
      listed.collections.map((collection) =>
        loadCollection(collection.slug, { force }).then((payload) => payload.collection),
      ),
    );
    let partial = false;
    const collections: ArchiveCollection[] = [];
    const photoMap = new Map<string, PhotoDTO>();

    settled.forEach((result) => {
      if (result.status === "rejected") {
        partial = true;
        return;
      }
      const detail = result.value;
      const photos = (detail.photos ?? []).map((photo) => ({
        ...photo,
        collection: photo.collection ?? {
          id: detail.id,
          title: detail.title,
          slug: detail.slug,
          theme: detail.theme,
        },
      }));
      collections.push({ ...detail, photos });
      photos.forEach((photo) => photoMap.set(photo.id, photo));
    });

    if (listed.collections.length > 0 && collections.length === 0) {
      const firstReason = settled.find((result) => result.status === "rejected");
      throw firstReason && "reason" in firstReason
        ? firstReason.reason
        : new Error("公开作品集暂时无法载入。");
    }

    try {
      const recent = await apiGet<PhotosResponse>("/api/photos?limit=24");
      recent.photos.forEach((photo) => {
        if (!photoMap.has(photo.id)) photoMap.set(photo.id, photo);
      });
    } catch {
      partial = true;
    }

    const photos = Array.from(photoMap.values()).sort(compareNewest);
    const data: ArchiveData = {
      photos,
      collections,
      featuredCollections: collections.filter((collection) => collection.featured),
      loadedAt: Date.now(),
      partial,
    };
    if (current === generation) archiveCache = data;
    return data;
  })();

  archivePromise = request;
  try {
    return await request;
  } finally {
    if (archivePromise === request) archivePromise = null;
  }
}

export function compareNewest(a: PhotoDTO, b: PhotoDTO): number {
  return b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
}

export function photoArchiveCode(photo: PhotoDTO): string {
  return photo.id.replace(/^ph_/, "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
}

/**
 * Pick real cover photos of the currently featured exhibitions for the hero.
 * Curators already chose each cover via admin curation, so no random or
 * hardcoded stock imagery is injected here.
 */
export function pickHeroSlides(data: ArchiveData): PhotoDTO[] {
  const slides: PhotoDTO[] = [];
  const seen = new Set<string>();
  for (const collection of data.featuredCollections) {
    const cover =
      collection.photos.find((photo) => photo.imageId === collection.coverImageId) ??
      collection.photos.find((photo) => (photo.width ?? 1) >= (photo.height ?? 1)) ??
      collection.photos[0];
    if (cover && !seen.has(cover.id)) {
      slides.push(cover);
      seen.add(cover.id);
    }
  }
  return slides.slice(0, 8);
}

export const EMPTY_QUERY: ArchiveQuery = {
  query: "",
  species: "",
  place: "",
  photographer: "",
  collection: "",
  featuredOnly: false,
  sort: "newest",
};

export function buildArchiveFacets(data: ArchiveData): ArchiveFacets {
  const species = new Map<string, FacetOption>();
  const places = new Map<string, FacetOption>();
  const photographers = new Map<string, PhotographerFacet>();
  const collections = new Map<string, FacetOption>();
  const themes = new Map<string, FacetOption>();
  const bump = (map: Map<string, FacetOption>, value: string, label = value) => {
    if (!value) return;
    const current = map.get(value);
    if (current) current.count += 1;
    else map.set(value, { value, label, count: 1 });
  };
  for (const photo of data.photos) {
    bump(species, photo.speciesName);
    bump(places, photo.location);
    const person = photographers.get(photo.photographer.id);
    if (person) person.count += 1;
    else {
      photographers.set(photo.photographer.id, {
        value: photo.photographer.id,
        label: photo.photographer.displayName,
        count: 1,
        person: photo.photographer,
      });
    }
    if (photo.collection) {
      bump(collections, photo.collection.id, photo.collection.title);
      bump(themes, photo.collection.theme);
    }
  }
  const byCount = (a: FacetOption, b: FacetOption) =>
    b.count - a.count || a.label.localeCompare(b.label, "zh-Hans-CN");
  return {
    species: Array.from(species.values()).sort(byCount),
    places: Array.from(places.values()).sort(byCount),
    photographers: Array.from(photographers.values()).sort(byCount),
    collections: Array.from(collections.values()).sort(byCount),
    themes: Array.from(themes.values()).sort(byCount),
  };
}

export function photoSearchHaystack(photo: PhotoDTO): string {
  return [
    photo.title,
    photo.speciesName,
    photo.location,
    photo.photographer.displayName,
    photo.collection?.title,
    photo.collection?.theme,
    photo.exif.camera,
    photo.exif.lens,
    photoArchiveCode(photo),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

export function queryMatches(haystack: string, query: string): boolean {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const text = haystack.toLowerCase();
  return terms.every((term) => text.includes(term));
}

export function queryPhotos(data: ArchiveData, filters: ArchiveQuery): PhotoDTO[] {
  const featuredIds = new Set(data.featuredCollections.map((collection) => collection.id));
  const query = filters.query.trim().toLowerCase();
  const filtered = data.photos.filter((photo) => {
    if (filters.species && photo.speciesName !== filters.species) return false;
    if (filters.place && photo.location !== filters.place) return false;
    if (filters.photographer && photo.photographer.id !== filters.photographer) return false;
    if (filters.collection && photo.collection?.id !== filters.collection) return false;
    if (filters.featuredOnly && !(photo.collection && featuredIds.has(photo.collection.id))) return false;
    if (query && !queryMatches(photoSearchHaystack(photo), query)) return false;
    return true;
  });
  const shotTime = (photo: PhotoDTO) => (photo.shotAt ? Date.parse(photo.shotAt) : 0);
  switch (filters.sort) {
    case "oldest":
      return filtered.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
    case "title":
      return filtered.sort((a, b) => a.title.localeCompare(b.title, "zh-Hans-CN"));
    case "shot-desc":
      return filtered.sort((a, b) => shotTime(b) - shotTime(a) || compareNewest(a, b));
    case "shot-asc":
      return filtered.sort((a, b) => shotTime(a) - shotTime(b) || a.id.localeCompare(b.id));
    case "featured":
      return filtered.sort((a, b) => {
        const af = a.collection && featuredIds.has(a.collection.id) ? 0 : 1;
        const bf = b.collection && featuredIds.has(b.collection.id) ? 0 : 1;
        return af - bf || compareNewest(a, b);
      });
    case "newest":
    default:
      return filtered.sort(compareNewest);
  }
}

export interface RelatedGroups {
  collection: PhotoDTO[];
  photographer: PhotoDTO[];
  species: PhotoDTO[];
  place: PhotoDTO[];
}

/**
 * Related works from real attributes only: same exhibition, photographer,
 * species epithet / common name, or locality prefix.
 */
export function relatedPhotos(photo: PhotoDTO, data: ArchiveData): PhotoDTO[] {
  const others = data.photos.filter((item) => item.id !== photo.id);
  const sameCollection = others.filter(
    (item) => photo.collection && item.collection?.id === photo.collection.id,
  );
  const samePhotographer = others.filter(
    (item) => item.photographer.id === photo.photographer.id && item.collection?.id !== photo.collection?.id,
  );
  const latin = photo.speciesName.split(/[·•]/).pop()?.trim().toLowerCase() ?? "";
  const common = photo.speciesName.split(/[·•]/)[0]?.trim() ?? photo.speciesName;
  const sameSpecies = others.filter((item) => {
    if (sameCollection.includes(item) || samePhotographer.includes(item)) return false;
    const otherLatin = item.speciesName.split(/[·•]/).pop()?.trim().toLowerCase() ?? "";
    const otherCommon = item.speciesName.split(/[·•]/)[0]?.trim() ?? item.speciesName;
    return item.speciesName === photo.speciesName || (latin && otherLatin === latin) || (common && otherCommon === common);
  });
  const region = photo.location.split(/[·•]/)[0]?.trim() ?? photo.location;
  const samePlace = others.filter(
    (item) =>
      !sameCollection.includes(item) &&
      !samePhotographer.includes(item) &&
      !sameSpecies.includes(item) &&
      (item.location === photo.location || item.location.startsWith(region)),
  );
  return [...sameCollection, ...samePhotographer, ...sameSpecies, ...samePlace].slice(0, 6);
}

export function relatedGroups(photo: PhotoDTO, data: ArchiveData): RelatedGroups {
  const others = data.photos.filter((item) => item.id !== photo.id);
  return {
    collection: others.filter((item) => photo.collection && item.collection?.id === photo.collection.id),
    photographer: others.filter((item) => item.photographer.id === photo.photographer.id),
    species: others.filter((item) => item.speciesName === photo.speciesName),
    place: others.filter((item) => item.location === photo.location),
  };
}
