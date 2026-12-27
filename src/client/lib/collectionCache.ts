import type { CollectionDetailResponse } from "../../shared/types";
import { apiGet } from "./api";
import { preloadImage } from "./image";

const cache = new Map<string, CollectionDetailResponse>();
const inflight = new Map<string, Promise<CollectionDetailResponse>>();

export function getCachedCollection(slug: string): CollectionDetailResponse | undefined {
  return cache.get(slug);
}

export async function loadCollection(
  slug: string,
  options: { force?: boolean } = {},
): Promise<CollectionDetailResponse> {
  if (!options.force && cache.has(slug)) return cache.get(slug)!;
  if (!options.force && inflight.has(slug)) return inflight.get(slug)!;
  const request = apiGet<CollectionDetailResponse>(`/api/collections/${encodeURIComponent(slug)}`)
    .then((payload) => {
      cache.set(slug, payload);
      return payload;
    })
    .finally(() => {
      inflight.delete(slug);
    });
  inflight.set(slug, request);
  return request;
}

/**
 * Fetch detail data and decode the hero image before a view transition starts,
 * so the destination snapshot contains the shared element on its first frame.
 */
export async function prefetchCollectionForTransition(slug: string): Promise<void> {
  try {
    const payload = await loadCollection(slug);
    await preloadImage(payload.collection.images.hero);
  } catch {
    // Navigation still proceeds; the detail page shows its own error state.
  }
}
