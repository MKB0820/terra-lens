import type {
  CollectionDTO,
  ExifData,
  ModerationStatus,
  PhotoDTO,
  Role,
} from "../shared/types";
import type { Env } from "./env";
import { buildImageUrls } from "./images";

export interface PhotoRow {
  id: string;
  user_id: string;
  collection_id: string | null;
  r2_key: string | null;
  image_id: string;
  title: string;
  species_name: string;
  location: string;
  shot_at: string | null;
  exif_json: string | null;
  width: number | null;
  height: number | null;
  status: ModerationStatus;
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  photographer_name?: string;
  submitter_email?: string;
  collection_title?: string | null;
  collection_slug?: string | null;
  collection_theme?: string | null;
}

export interface CollectionRow {
  id: string;
  user_id: string;
  title: string;
  slug: string;
  theme: string;
  cover_image_id: string;
  description: string;
  status: ModerationStatus;
  featured: number;
  featured_order: number | null;
  created_at: string;
  updated_at: string;
  photographer_name?: string;
  submitter_email?: string;
  photo_count?: number;
}

export interface UserRowForAdmin {
  id: string;
  email: string;
  display_name: string;
  role: Role;
  created_at: string;
}

export const PHOTO_SELECT = `
  SELECT p.*, u.display_name AS photographer_name, u.email AS submitter_email,
         c.title AS collection_title, c.slug AS collection_slug, c.theme AS collection_theme
  FROM photos p
  JOIN users u ON u.id = p.user_id
  LEFT JOIN collections c ON c.id = p.collection_id
`;

// Public queries only attach collection metadata when that collection is
// approved; an approved photo in a pending/rejected collection must not leak a
// link to an unpublished portfolio.
export const PHOTO_PUBLIC_SELECT = `
  SELECT p.*, u.display_name AS photographer_name, u.email AS submitter_email,
         c.title AS collection_title, c.slug AS collection_slug, c.theme AS collection_theme
  FROM photos p
  JOIN users u ON u.id = p.user_id
  LEFT JOIN collections c ON c.id = p.collection_id AND c.status = 'approved'
`;

export const COLLECTION_SELECT = `
  SELECT c.*, u.display_name AS photographer_name, u.email AS submitter_email,
         (SELECT COUNT(*) FROM photos pc WHERE pc.collection_id = c.id AND pc.status = 'approved') AS photo_count
  FROM collections c
  JOIN users u ON u.id = c.user_id
`;

export function parseExif(exifJson: string | null): ExifData {
  if (!exifJson) return {};
  try {
    const parsed: unknown = JSON.parse(exifJson);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const source = parsed as Record<string, unknown>;
    const result: ExifData = {};
    for (const key of ["camera", "lens", "aperture", "shutter", "iso"] as const) {
      const value = source[key];
      if (typeof value === "string" && value.trim()) result[key] = value;
    }
    return result;
  } catch {
    return {};
  }
}

export function toPhotoDTO(
  row: PhotoRow,
  env: Env,
  options: { moderation?: boolean } = {},
): PhotoDTO {
  const collection =
    row.collection_id && row.collection_slug
      ? {
          id: row.collection_id,
          title: row.collection_title ?? "",
          slug: row.collection_slug,
          theme: row.collection_theme ?? "",
        }
      : null;

  const dto: PhotoDTO = {
    id: row.id,
    title: row.title,
    speciesName: row.species_name,
    location: row.location,
    shotAt: row.shot_at,
    exif: parseExif(row.exif_json),
    width: row.width,
    height: row.height,
    imageId: row.image_id,
    images: buildImageUrls(env, row.image_id),
    photographer: {
      id: row.user_id,
      displayName: row.photographer_name ?? "匿名观察者",
    },
    collection,
    createdAt: row.created_at,
  };

  if (options.moderation) {
    dto.status = row.status;
    dto.reviewNote = row.review_note;
    dto.reviewedAt = row.reviewed_at;
    if (row.submitter_email) dto.submitterEmail = row.submitter_email;
  }
  return dto;
}

export function toCollectionDTO(
  row: CollectionRow,
  env: Env,
  options: { moderation?: boolean } = {},
): CollectionDTO {
  const dto: CollectionDTO = {
    id: row.id,
    title: row.title,
    slug: row.slug,
    theme: row.theme,
    description: row.description,
    coverImageId: row.cover_image_id,
    images: buildImageUrls(env, row.cover_image_id),
    status: row.status,
    featured: row.featured === 1,
    featuredOrder: row.featured_order,
    createdAt: row.created_at,
    photographer: {
      id: row.user_id,
      displayName: row.photographer_name ?? "匿名观察者",
    },
    photoCount: Number(row.photo_count ?? 0),
  };
  if (options.moderation && row.submitter_email) {
    dto.submitterEmail = row.submitter_email;
  }
  return dto;
}
