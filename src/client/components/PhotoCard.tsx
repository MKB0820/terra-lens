import { Link } from "react-router-dom";
import { ArrowUpRight, Maximize2 } from "lucide-react";
import type { PhotoDTO } from "../../shared/types";
import { cx } from "../lib/format";
import { PlateImage } from "./PlateImage";

interface PhotoCardProps {
  photo: PhotoDTO;
  onZoom?: () => void;
  /** Above-the-fold masonry images may opt out of lazy loading. */
  priority?: boolean;
  className?: string;
  sizes?: string;
}

const MASONRY_SIZES =
  "(max-width: 640px) 92vw, (max-width: 900px) 46vw, (max-width: 1200px) 31vw, (max-width: 1600px) 23vw, 18vw";

/**
 * Museum "plate" card. Images keep their original aspect ratio; nothing crops
 * the subject. Captions remain visible on touch devices; desktop opens a local
 * gradient caption over the photograph only on hover / focus-within.
 */
export function PhotoCard({ photo, onZoom, priority = false, className, sizes = MASONRY_SIZES }: PhotoCardProps) {
  const ratio = photo.width && photo.height ? `${photo.width} / ${photo.height}` : "4 / 3";
  const alt = `${photo.title}，${photo.speciesName}，拍摄于${photo.location}，摄影 ${photo.photographer.displayName}`;
  return (
    <figure className={cx("plate-card", className)} data-photo-id={photo.id}>
      <div className="plate-card__frame" style={{ aspectRatio: ratio }}>
        <PlateImage
          images={photo.images}
          alt={alt}
          sizes={sizes}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : undefined}
          imgClassName="plate-card__img"
        />
        <span className="plate-card__veil" aria-hidden="true" />
        <div className="plate-card__overlay" aria-hidden="true">
          <span className="plate-card__theme">{photo.collection ? photo.collection.theme : "独立影像"}</span>
          <strong className="plate-card__overlay-title">{photo.title}</strong>
          <span className="plate-card__overlay-meta">
            {photo.speciesName} · 摄影 {photo.photographer.displayName}
          </span>
          <span className="plate-card__overlay-link">
            查看作品档案 <ArrowUpRight size={14} />
          </span>
        </div>
        <Link
          to={`/photos/${photo.id}`}
          className="plate-card__hit"
          aria-label={`查看作品《${photo.title}》，${photo.speciesName}，摄影 ${photo.photographer.displayName}`}
        />
        {onZoom && (
          <button
            type="button"
            className="plate-card__zoom"
            aria-label={`全屏查看《${photo.title}》`}
            onClick={onZoom}
          >
            <Maximize2 size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      <figcaption className="plate-card__caption">
        <span className="plate-card__caption-title">{photo.title}</span>
        <span className="plate-card__caption-meta">
          {photo.speciesName}
          <span aria-hidden="true"> · </span>
          {photo.photographer.displayName}
        </span>
      </figcaption>
    </figure>
  );
}
