export type Role = "visitor" | "reviewer" | "admin";
export type ModerationStatus = "pending" | "approved" | "rejected";
export type TargetType = "photo" | "collection";
export type ReviewActionName = "approve" | "reject";
export type ImageVariant = "thumb" | "card" | "hero";
export type ImageDeliveryMode = "named" | "flexible";

export interface ImageUrls {
  thumb: string;
  card: string;
  hero: string;
}

export interface ExifData {
  camera?: string;
  lens?: string;
  aperture?: string;
  shutter?: string;
  iso?: string;
}

export type ExifInput = Partial<Record<keyof ExifData, string>>;

export interface PublicPerson {
  id: string;
  displayName: string;
}

export interface UserSummary {
  id: string;
  email: string;
  displayName: string;
  role: Role;
  createdAt?: string;
}

export interface DevUser {
  email: string;
  displayName: string;
  role: Role;
}

export interface CollectionRef {
  id: string;
  title: string;
  slug: string;
  theme: string;
}

export interface PhotoDTO {
  id: string;
  title: string;
  speciesName: string;
  location: string;
  shotAt: string | null;
  exif: ExifData;
  width: number | null;
  height: number | null;
  imageId: string;
  images: ImageUrls;
  photographer: PublicPerson;
  collection: CollectionRef | null;
  createdAt: string;
  status?: ModerationStatus;
  reviewNote?: string | null;
  reviewedAt?: string | null;
  submitterEmail?: string;
}

export interface CollectionDTO {
  id: string;
  title: string;
  slug: string;
  theme: string;
  description: string;
  coverImageId: string;
  images: ImageUrls;
  status: ModerationStatus;
  featured: boolean;
  featuredOrder: number | null;
  createdAt: string;
  photographer: PublicPerson;
  photoCount: number;
  photos?: PhotoDTO[];
  submitterEmail?: string;
}

export interface MeResponse {
  authenticated: boolean;
  authMode: "access" | "dev" | "guest";
  user: UserSummary | null;
  role: Role;
  canReview: boolean;
  canAdmin: boolean;
  devBypass: {
    enabled: boolean;
    currentEmail: string | null;
    users: DevUser[];
  };
}

export interface PublicConfig {
  turnstileSiteKey: string;
  turnstileBypass: boolean;
  devAuthBypass: boolean;
  uploadDailyLimit: number;
  maxUploadBytes: number;
  environment: string;
  imageDeliveryMode: ImageDeliveryMode;
}

export interface FeaturedCollectionsResponse {
  collections: CollectionDTO[];
}

export interface CollectionsResponse {
  collections: CollectionDTO[];
}

export interface CollectionDetailResponse {
  collection: CollectionDTO & { photos: PhotoDTO[] };
}

export interface PhotosResponse {
  photos: PhotoDTO[];
}

export interface UploadUrlRequest {
  turnstileToken: string;
  filename: string;
  contentType: string;
  size: number;
  collectionId?: string | null;
}

export interface UploadUrlResponse {
  uploadURL: string;
  imageId: string;
  expiresIn: number;
  collectionId: string | null;
  images: ImageUrls;
}

export interface ConfirmPhotoRequest {
  imageId: string;
  title: string;
  speciesName: string;
  location: string;
  shotAt?: string | null;
  exif?: ExifInput | null;
  collectionId?: string | null;
  width?: number | null;
  height?: number | null;
}

export interface ConfirmPhotoResponse {
  photo: PhotoDTO;
}

export interface ReviewQueueResponse {
  photos: PhotoDTO[];
  collections: CollectionDTO[];
  counts: {
    photos: number;
    collections: number;
    total: number;
  };
}

export interface ReviewActionResponse {
  targetType: TargetType;
  id: string;
  status: Exclude<ModerationStatus, "pending">;
  note: string | null;
  reviewedAt: string;
  reviewedBy: Pick<UserSummary, "id" | "email" | "displayName">;
}

export interface AdminFeaturedResponse {
  collections: CollectionDTO[];
}

export interface AdminUsersResponse {
  admins: UserSummary[];
  reviewers: UserSummary[];
  visitors: UserSummary[];
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}

export interface PhotoFilters {
  collectionId?: string;
}

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const DEFAULT_UPLOAD_DAILY_LIMIT = 30;
export const FEATURED_LIMIT = 12;
export const ALLOWED_UPLOAD_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
] as const;

export const IMAGE_VARIANTS: ReadonlyArray<{
  name: ImageVariant;
  width: number;
  quality: number;
}> = [
  { name: "thumb", width: 400, quality: 75 },
  { name: "card", width: 1200, quality: 82 },
  { name: "hero", width: 2400, quality: 88 },
];
