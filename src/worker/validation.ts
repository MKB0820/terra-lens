import type {
  ConfirmPhotoRequest,
  ExifData,
  ExifInput,
  TargetType,
  UploadUrlRequest,
} from "../shared/types";
import { ALLOWED_UPLOAD_TYPES, MAX_UPLOAD_BYTES } from "../shared/types";
import { ApiError } from "./http";

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const COLLECTION_ID_RE = /^[A-Za-z0-9_-]{3,80}$/;

export function isEmail(value: string): boolean {
  return value.length <= 254 && EMAIL_RE.test(value);
}

export function isSlug(value: string): boolean {
  return value.length >= 2 && value.length <= 72 && SLUG_RE.test(value);
}

export function normalizeEmail(value: unknown, field = "email"): string {
  if (typeof value !== "string") {
    throw new ApiError(400, "VALIDATION_ERROR", `${field} 必须是字符串。`);
  }
  const email = value.trim().toLowerCase();
  if (!isEmail(email)) {
    throw new ApiError(400, "VALIDATION_ERROR", "请输入有效的邮箱地址。");
  }
  return email;
}

export function requireString(
  value: unknown,
  field: string,
  options: { min?: number; max?: number } = {},
): string {
  const { min = 1, max = 200 } = options;
  if (typeof value !== "string") {
    throw new ApiError(400, "VALIDATION_ERROR", `${field} 必须是字符串。`);
  }
  const text = value.trim().normalize("NFC");
  if (text.length < min || text.length > max) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      `${field} 长度需在 ${min}–${max} 个字符之间。`,
    );
  }
  if (CONTROL_CHARS.test(text)) {
    throw new ApiError(400, "VALIDATION_ERROR", `${field} 包含无效字符。`);
  }
  return text;
}

export function optionalString(
  value: unknown,
  field: string,
  options: { max?: number } = {},
): string | null {
  const { max = 200 } = options;
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") {
    throw new ApiError(400, "VALIDATION_ERROR", `${field} 必须是字符串。`);
  }
  const text = value.trim().normalize("NFC");
  if (!text) return null;
  if (text.length > max) {
    throw new ApiError(400, "VALIDATION_ERROR", `${field} 不能超过 ${max} 个字符。`);
  }
  if (CONTROL_CHARS.test(text)) {
    throw new ApiError(400, "VALIDATION_ERROR", `${field} 包含无效字符。`);
  }
  return text;
}

export function optionalDate(value: unknown, field: string): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || !DATE_RE.test(value.trim())) {
    throw new ApiError(400, "VALIDATION_ERROR", `${field} 需使用 YYYY-MM-DD 格式。`);
  }
  const date = value.trim();
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new ApiError(400, "VALIDATION_ERROR", `${field} 不是有效日期。`);
  }
  return date;
}

export function optionalDimension(value: unknown, field: string): number | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 30000) {
    throw new ApiError(400, "VALIDATION_ERROR", `${field} 必须是 1–30000 的整数。`);
  }
  return value;
}

export function sanitizeExif(value: unknown): ExifData {
  if (value === undefined || value === null) return {};
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new ApiError(400, "VALIDATION_ERROR", "EXIF 参数格式无效。");
  }
  const input = value as ExifInput;
  const limits: Record<keyof ExifData, number> = {
    camera: 80,
    lens: 100,
    aperture: 32,
    shutter: 32,
    iso: 32,
  };
  const result: ExifData = {};
  for (const key of Object.keys(limits) as Array<keyof ExifData>) {
    const raw = input[key];
    if (raw === undefined || raw === null || raw === "") continue;
    result[key] = requireString(raw, `EXIF ${key}`, {
      min: 1,
      max: limits[key],
    });
  }
  return result;
}

export function validateUploadIntent(input: unknown): UploadUrlRequest {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw new ApiError(400, "INVALID_BODY", "请求体格式无效。");
  }
  const raw = input as Record<string, unknown>;
  const turnstileToken = requireString(raw.turnstileToken, "人机验证令牌", {
    min: 1,
    max: 2048,
  });
  const filename = requireString(raw.filename, "文件名", { min: 1, max: 180 });
  if (/[\\/]/.test(filename) || filename.includes("..")) {
    throw new ApiError(400, "VALIDATION_ERROR", "文件名无效。");
  }
  const contentType = requireString(raw.contentType, "文件类型", { min: 3, max: 80 }).toLowerCase();
  if (!(ALLOWED_UPLOAD_TYPES as readonly string[]).includes(contentType)) {
    throw new ApiError(400, "UNSUPPORTED_FILE_TYPE", "仅支持 JPEG、PNG、WebP 或 AVIF 图片。");
  }
  if (typeof raw.size !== "number" || !Number.isInteger(raw.size) || raw.size < 1) {
    throw new ApiError(400, "VALIDATION_ERROR", "文件大小无效。");
  }
  if (raw.size > MAX_UPLOAD_BYTES) {
    throw new ApiError(413, "FILE_TOO_LARGE", "单张图片不能超过 10 MB。");
  }
  let collectionId: string | null = null;
  if (raw.collectionId !== undefined && raw.collectionId !== null && raw.collectionId !== "") {
    if (typeof raw.collectionId !== "string" || !COLLECTION_ID_RE.test(raw.collectionId)) {
      throw new ApiError(400, "VALIDATION_ERROR", "作品集 ID 无效。");
    }
    collectionId = raw.collectionId;
  }
  return { turnstileToken, filename, contentType, size: raw.size, collectionId };
}

export function validateConfirmPhoto(input: unknown): ConfirmPhotoRequest {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw new ApiError(400, "INVALID_BODY", "请求体格式无效。");
  }
  const raw = input as Record<string, unknown>;
  const imageId = requireString(raw.imageId, "图片 ID", { min: 8, max: 160 });
  if (!/^[A-Za-z0-9_-]+$/.test(imageId)) {
    throw new ApiError(400, "VALIDATION_ERROR", "图片 ID 格式无效。");
  }
  const title = requireString(raw.title, "作品标题", { min: 2, max: 80 });
  const speciesName = requireString(raw.speciesName, "物种名称", { min: 2, max: 100 });
  const location = requireString(raw.location, "拍摄地点", { min: 2, max: 120 });
  const shotAt = optionalDate(raw.shotAt, "拍摄日期");
  const exif = sanitizeExif(raw.exif);
  let collectionId: string | null = null;
  if (raw.collectionId !== undefined && raw.collectionId !== null && raw.collectionId !== "") {
    if (typeof raw.collectionId !== "string" || !COLLECTION_ID_RE.test(raw.collectionId)) {
      throw new ApiError(400, "VALIDATION_ERROR", "作品集 ID 无效。");
    }
    collectionId = raw.collectionId;
  }
  return {
    imageId,
    title,
    speciesName,
    location,
    shotAt,
    exif,
    collectionId,
    width: optionalDimension(raw.width, "宽度"),
    height: optionalDimension(raw.height, "高度"),
  };
}

export function validateReviewAction(input: unknown): {
  action: "approve" | "reject";
  note: string | null;
} {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw new ApiError(400, "INVALID_BODY", "请求体格式无效。");
  }
  const raw = input as Record<string, unknown>;
  if (raw.action !== "approve" && raw.action !== "reject") {
    throw new ApiError(400, "VALIDATION_ERROR", "审核操作只能是 approve 或 reject。");
  }
  const note = optionalString(raw.note, "审核备注", { max: 500 });
  if (raw.action === "reject" && (!note || note.length < 2)) {
    throw new ApiError(400, "VALIDATION_ERROR", "拒绝作品时必须填写审核备注。");
  }
  return { action: raw.action, note };
}

export function validateTargetType(value: string): TargetType {
  if (value !== "photo" && value !== "collection") {
    throw new ApiError(404, "NOT_FOUND", "未知的审核对象类型。");
  }
  return value;
}

export function validateId(value: string, field = "ID"): string {
  if (!/^[A-Za-z0-9_-]{2,100}$/.test(value)) {
    throw new ApiError(400, "VALIDATION_ERROR", `${field} 格式无效。`);
  }
  return value;
}

export function validateSlug(value: unknown): string {
  if (typeof value !== "string" || !isSlug(value.trim().toLowerCase())) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "短链接标识只能包含小写字母、数字与连字符，长度 2–72。",
    );
  }
  return value.trim().toLowerCase();
}

export function validateFeaturedPatch(input: unknown): {
  featured?: boolean;
  featuredOrder?: number | null;
} {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw new ApiError(400, "INVALID_BODY", "请求体格式无效。");
  }
  const raw = input as Record<string, unknown>;
  const patch: { featured?: boolean; featuredOrder?: number | null } = {};
  if (raw.featured !== undefined) {
    if (typeof raw.featured !== "boolean") {
      throw new ApiError(400, "VALIDATION_ERROR", "featured 必须是布尔值。");
    }
    patch.featured = raw.featured;
  }
  if (raw.featuredOrder !== undefined) {
    if (raw.featuredOrder === null) {
      patch.featuredOrder = null;
    } else if (
      typeof raw.featuredOrder === "number" &&
      Number.isInteger(raw.featuredOrder) &&
      raw.featuredOrder >= 0 &&
      raw.featuredOrder <= 9999
    ) {
      patch.featuredOrder = raw.featuredOrder;
    } else {
      throw new ApiError(400, "VALIDATION_ERROR", "featuredOrder 必须是 0–9999 的整数。");
    }
  }
  if (patch.featured === undefined && patch.featuredOrder === undefined) {
    throw new ApiError(400, "VALIDATION_ERROR", "至少提供 featured 或 featuredOrder。");
  }
  if (patch.featured === false && patch.featuredOrder !== undefined && patch.featuredOrder !== null) {
    throw new ApiError(400, "VALIDATION_ERROR", "取消首页展示时不能同时设置排序。");
  }
  if (patch.featured === true && patch.featuredOrder === null) {
    throw new ApiError(400, "VALIDATION_ERROR", "设为首页展示时必须提供有效的排序值。");
  }
  return patch;
}

export function validateReorder(input: unknown): string[] {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw new ApiError(400, "INVALID_BODY", "请求体格式无效。");
  }
  const raw = input as Record<string, unknown>;
  if (!Array.isArray(raw.ids) || raw.ids.length === 0 || raw.ids.length > 50) {
    throw new ApiError(400, "VALIDATION_ERROR", "ids 必须是 1–50 个作品集 ID 的数组。");
  }
  const ids: string[] = [];
  for (const item of raw.ids) {
    if (typeof item !== "string" || !COLLECTION_ID_RE.test(item)) {
      throw new ApiError(400, "VALIDATION_ERROR", "作品集 ID 无效。");
    }
    ids.push(item);
  }
  if (new Set(ids).size !== ids.length) {
    throw new ApiError(400, "VALIDATION_ERROR", "排序列表中存在重复的作品集。");
  }
  return ids;
}

export function validateCreateCollection(input: unknown): {
  title: string;
  slug: string;
  theme: string;
  description: string;
  coverImageId: string;
  photoIds: string[];
} {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw new ApiError(400, "INVALID_BODY", "请求体格式无效。");
  }
  const raw = input as Record<string, unknown>;
  const title = requireString(raw.title, "作品集标题", { min: 2, max: 80 });
  const slug = validateSlug(raw.slug);
  const theme = requireString(raw.theme, "主题标签", { min: 2, max: 40 });
  const description = requireString(raw.description, "作品集简介", { min: 10, max: 800 });
  const coverImageId = requireString(raw.coverImageId, "封面图片", { min: 3, max: 160 });
  if (!/^(demo:[a-z0-9-]+|[A-Za-z0-9_-]+)$/.test(coverImageId)) {
    throw new ApiError(400, "VALIDATION_ERROR", "封面图片 ID 无效。");
  }
  let photoIds: string[] = [];
  if (raw.photoIds !== undefined && raw.photoIds !== null) {
    if (!Array.isArray(raw.photoIds) || raw.photoIds.length > 24) {
      throw new ApiError(400, "VALIDATION_ERROR", "photoIds 必须是最多 24 个照片 ID 的数组。");
    }
    for (const id of raw.photoIds) {
      if (typeof id !== "string" || !/^[A-Za-z0-9_-]{2,100}$/.test(id)) {
        throw new ApiError(400, "VALIDATION_ERROR", "照片 ID 无效。");
      }
    }
    photoIds = raw.photoIds as string[];
  }
  return { title, slug, theme, description, coverImageId, photoIds };
}
