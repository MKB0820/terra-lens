import type { CSSProperties, ReactEventHandler } from "react";
import type { ImageUrls } from "../../shared/types";
import { buildSrcSet } from "../lib/image";

interface ResponsiveImageProps {
  images: ImageUrls;
  alt: string;
  sizes: string;
  className?: string;
  width?: number;
  height?: number;
  loading?: "eager" | "lazy";
  fetchPriority?: "high" | "low";
  decoding?: "async" | "sync" | "auto";
  viewTransitionName?: string;
  style?: CSSProperties;
  onLoad?: ReactEventHandler<HTMLImageElement>;
  onError?: ReactEventHandler<HTMLImageElement>;
  draggable?: boolean;
}

/**
 * Every delivery path goes through the three predefined Images variants:
 * thumb (400w), card (1200w), hero (2400w). No client-side resizing or
 * re-encoding takes place anywhere in the SPA.
 */
export function ResponsiveImage({
  images,
  alt,
  sizes,
  className,
  width,
  height,
  loading = "lazy",
  fetchPriority,
  decoding = "async",
  viewTransitionName,
  style,
  onLoad,
  onError,
  draggable = false,
}: ResponsiveImageProps) {
  const mergedStyle: CSSProperties | undefined =
    viewTransitionName || style
      ? {
          ...style,
          ...(viewTransitionName ? { viewTransitionName } : {}),
        }
      : undefined;
  return (
    <img
      className={className}
      src={images.card}
      srcSet={buildSrcSet(images)}
      sizes={sizes}
      alt={alt}
      width={width}
      height={height}
      loading={loading}
      fetchPriority={fetchPriority}
      decoding={decoding}
      draggable={draggable}
      style={mergedStyle}
      onLoad={onLoad}
      onError={onError}
    />
  );
}
