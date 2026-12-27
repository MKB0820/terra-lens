import type { ExifData } from "../../shared/types";

export function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(" ");
}

export function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const raw = value.includes("T") ? value.slice(0, 10) : value;
  const [year, month, day] = raw.split("-");
  if (!year || !month || !day) return value;
  return `${year}.${month}.${day}`;
}

export function formatDateZh(value: string | null | undefined): string {
  if (!value) return "未填写";
  const raw = value.includes("T") ? value.slice(0, 10) : value;
  const [year, month, day] = raw.split("-").map(Number);
  if (!year || !month || !day) return value;
  return `${year} 年 ${month} 月 ${day} 日`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const EXIF_LABELS: Array<[keyof ExifData, string]> = [
  ["camera", "相机"],
  ["lens", "镜头"],
  ["aperture", "光圈"],
  ["shutter", "快门"],
  ["iso", "感光度"],
];

export function exifEntries(exif: ExifData): Array<{ key: keyof ExifData; label: string; value: string }> {
  return EXIF_LABELS.flatMap(([key, label]) => {
    const value = exif[key];
    return value ? [{ key, label, value }] : [];
  });
}

export function shortExif(exif: ExifData): string {
  return [exif.aperture, exif.shutter, exif.iso].filter(Boolean).join("  ·  ");
}

export function pluralPhotos(count: number): string {
  return `${count} 帧`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
