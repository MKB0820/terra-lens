import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { ImageOff, RotateCcw } from "lucide-react";
import type { ImageUrls } from "../../shared/types";
import { cx } from "../lib/format";
import { ResponsiveImage } from "./ResponsiveImage";

type LoadState = "loading" | "loaded" | "error";

interface PlateImageProps {
  images: ImageUrls;
  alt: string;
  sizes: string;
  className?: string;
  imgClassName?: string;
  style?: CSSProperties;
  loading?: "eager" | "lazy";
  fetchPriority?: "high" | "low";
  decoding?: "async" | "sync" | "auto";
  /** Decode complete even when the browser cached the bitmap before React attached onLoad. */
  transitionName?: string;
  /** Disable the interactive retry when this image sits inside another button/row control. */
  allowRetry?: boolean;
}

/**
 * Image wrapper with a stable media surface, fade-in and a recoverable error
 * placeholder. The retry action remounts the image only; it never invents a
 * replacement photo. Layout size is owned by the parent (aspect-ratio).
 */
export function PlateImage({
  images,
  alt,
  sizes,
  className,
  imgClassName,
  style,
  loading = "lazy",
  fetchPriority,
  decoding = "async",
  transitionName,
  allowRetry = true,
}: PlateImageProps) {
  const [state, setState] = useState<LoadState>("loading");
  const [attempt, setAttempt] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setState("loading");
    setAttempt(0);
  }, [images.card, images.thumb, images.hero]);

  // A cached (memory/HTTP cache) bitmap can already be complete before React
  // attaches onLoad. Without this check its load event never reaches us and the
  // image stays at opacity 0 forever; inspect the live element after commit.
  useEffect(() => {
    if (state === "error") return;
    const img = wrapRef.current?.querySelector("img");
    if (img?.complete) {
      if (img.naturalWidth > 0) setState("loaded");
      else setState("error");
    }
  }, [state, images.card, images.thumb, images.hero, attempt]);

  return (
    <div
      ref={wrapRef}
      className={cx("tl-image", `is-${state}`, className)}
      style={style}
      data-image-state={state}
    >
      {state === "error" ? (
        <div className="tl-image__fallback">
          <ImageOff size={24} aria-hidden="true" />
          <span>影像暂时无法载入</span>
          {allowRetry && (
            <button
              type="button"
              className="tl-image__retry"
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                setState("loading");
                setAttempt((value) => value + 1);
              }}
            >
              <RotateCcw size={13} aria-hidden="true" />
              重试
            </button>
          )}
        </div>
      ) : (
        <ResponsiveImage
          key={attempt}
          images={images}
          alt={alt}
          sizes={sizes}
          loading={loading}
          fetchPriority={fetchPriority}
          decoding={decoding}
          viewTransitionName={transitionName}
          className={cx("tl-image__img", imgClassName)}
          style={style}
          onLoad={() => setState("loaded")}
          onError={() => setState("error")}
        />
      )}
      {state === "loading" && <span className="tl-image__shimmer" aria-hidden="true" />}
    </div>
  );
}
