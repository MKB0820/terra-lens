import { useCallback, useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, ArrowUpRight } from "lucide-react";
import type { PhotoDTO } from "../../shared/types";
import { clamp, formatDate, pad2 } from "../lib/format";
import { useReducedMotion } from "../hooks/useMedia";
import { PlateImage } from "./PlateImage";

type GalleryMetrics = {
  viewport: HTMLDivElement;
  cards: HTMLElement[];
  step: number;
  max: number;
};

/**
 * 新近入档 · uniform horizontal field plates.
 *
 * A native horizontal scroller is the foundation: touch swipes, keyboard
 * scrolling and browser find/AT all work without JavaScript. Desktop wheels
 * over this gallery are mapped 1:1 to horizontal movement and never reach the
 * page's vertical scroll. Prev/next buttons scroll by one card step, a thin
 * rail reports progress, and a polite status announces the visible range when
 * the scroll settles (scrollend, with a debounced fallback).
 */
export function RecentGallery({ photos }: { photos: PhotoDTO[] }) {
  const reducedMotion = useReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const pendingTargetRef = useRef<number | null>(null);
  const lastAnnouncedRef = useRef("");
  const [progress, setProgress] = useState(0);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);
  const [status, setStatus] = useState("");

  const readMetrics = useCallback((): GalleryMetrics | null => {
    const viewport = viewportRef.current;
    if (!viewport) return null;
    const cards = Array.from(viewport.querySelectorAll<HTMLElement>(".recent-card"));
    const first = cards[0];
    if (!first) return null;
    const step = cards[1] ? cards[1].offsetLeft - first.offsetLeft : first.offsetWidth;
    return {
      viewport,
      cards,
      step: Math.max(1, step),
      max: Math.max(0, viewport.scrollWidth - viewport.clientWidth),
    };
  }, []);

  const syncUi = useCallback(() => {
    const metrics = readMetrics();
    if (!metrics) return;
    const { viewport, max } = metrics;
    const left = viewport.scrollLeft;
    setProgress(max > 0 ? clamp(left / max, 0, 1) : 1);
    setCanPrev(left > 1);
    setCanNext(left < max - 1);
  }, [readMetrics]);

  const announceSettled = useCallback(() => {
    const metrics = readMetrics();
    if (!metrics) return;
    const { viewport, cards, max } = metrics;
    if (max <= 0) return;
    const viewportRect = viewport.getBoundingClientRect();
    const visible: number[] = [];
    cards.forEach((card, index) => {
      const rect = card.getBoundingClientRect();
      const overlap = Math.min(rect.right, viewportRect.right) - Math.max(rect.left, viewportRect.left);
      // Count cards the visitor can actually read, not a few-pixel peek of the next one.
      if (overlap >= Math.min(rect.width, viewportRect.width) * 0.3) visible.push(index);
    });
    if (visible.length === 0) return;
    const first = visible[0];
    const last = visible[visible.length - 1];
    const titles = photos
      .slice(first, last + 1)
      .map((photo) => `《${photo.title}》`)
      .join("、");
    const message =
      first === last
        ? `当前显示第 ${first + 1} 张，共 ${photos.length} 张：${titles}。`
        : `当前显示第 ${first + 1} 至 ${last + 1} 张，共 ${photos.length} 张：${titles}。`;
    if (message !== lastAnnouncedRef.current) {
      lastAnnouncedRef.current = message;
      setStatus(message);
    }
  }, [photos, readMetrics]);

  const scrollToLeft = (left: number) => {
    const metrics = readMetrics();
    if (!metrics) return;
    const { viewport, max } = metrics;
    const target = clamp(left, 0, max);
    if (Math.abs(target - viewport.scrollLeft) < 1) {
      // No scroll movement means no `scrollend` will arrive; do not leave a
      // stale pending target that would mis-base the next arrow click after
      // the user scrolls the strip by touch/keyboard in the meantime.
      pendingTargetRef.current = null;
      return;
    }
    pendingTargetRef.current = target;
    viewport.scrollTo({ left: target, behavior: reducedMotion ? "auto" : "smooth" });
  };

  const scrollByCard = (direction: -1 | 1) => {
    const metrics = readMetrics();
    if (!metrics) return;
    const { viewport, step } = metrics;
    // Rapid clicks build on the pending target, not the mid-animation scrollLeft.
    const base = pendingTargetRef.current ?? viewport.scrollLeft;
    scrollToLeft(base + direction * step);
  };

  const onViewportKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    // Native scrolling stays in charge except for an explicit focused-viewport
    // card-step interaction. Keys pressed on links inside cards are untouched.
    if (event.target !== event.currentTarget) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const metrics = readMetrics();
    if (!metrics) return;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      scrollByCard(event.key === "ArrowRight" ? 1 : -1);
    } else if (event.key === "Home") {
      event.preventDefault();
      scrollToLeft(0);
    } else if (event.key === "End") {
      event.preventDefault();
      scrollToLeft(metrics.max);
    }
  };

  // Native wheel capture: only while the pointer is over this gallery. It maps
  // both directions to horizontal scrolling and never lets the page move.
  useEffect(() => {
    const root = rootRef.current;
    const viewport = viewportRef.current;
    if (!root || !viewport) return;

    const onWheel = (event: WheelEvent) => {
      // Keep browser pinch-zoom and modifier shortcuts intact.
      if (event.ctrlKey || event.metaKey) return;
      const max = viewport.scrollWidth - viewport.clientWidth;
      if (max <= 0) return;
      if (event.deltaY === 0 && event.deltaX === 0) return;

      event.preventDefault();
      pendingTargetRef.current = null;
      let delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
      if (event.deltaMode === 1) delta *= 16;
      else if (event.deltaMode === 2) delta *= viewport.clientHeight;
      viewport.scrollLeft = clamp(viewport.scrollLeft + delta, 0, max);
    };

    root.addEventListener("wheel", onWheel, { passive: false });
    return () => root.removeEventListener("wheel", onWheel);
  }, []);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    lastAnnouncedRef.current = "";
    pendingTargetRef.current = null;
    let frame = 0;
    let settleTimer = 0;
    const supportsScrollEnd = "onscrollend" in window;

    const onScroll = () => {
      if (!frame) {
        frame = window.requestAnimationFrame(() => {
          frame = 0;
          syncUi();
        });
      }
      if (!supportsScrollEnd) {
        window.clearTimeout(settleTimer);
        settleTimer = window.setTimeout(() => {
          pendingTargetRef.current = null;
          announceSettled();
        }, 160);
      }
    };
    const onScrollEnd = () => {
      pendingTargetRef.current = null;
      syncUi();
      announceSettled();
    };
    const onManualPointer = () => {
      // A native touch/drag cancels any in-flight button target.
      pendingTargetRef.current = null;
    };

    syncUi();
    viewport.addEventListener("scroll", onScroll, { passive: true });
    viewport.addEventListener("pointerdown", onManualPointer, { passive: true });
    viewport.addEventListener("touchstart", onManualPointer, { passive: true });
    if (supportsScrollEnd) {
      viewport.addEventListener("scrollend", onScrollEnd as EventListener);
    }
    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            pendingTargetRef.current = null;
            syncUi();
          })
        : null;
    resizeObserver?.observe(viewport);
    window.addEventListener("resize", syncUi);

    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.clearTimeout(settleTimer);
      viewport.removeEventListener("scroll", onScroll);
      viewport.removeEventListener("pointerdown", onManualPointer);
      viewport.removeEventListener("touchstart", onManualPointer);
      if (supportsScrollEnd) viewport.removeEventListener("scrollend", onScrollEnd as EventListener);
      resizeObserver?.disconnect();
      window.removeEventListener("resize", syncUi);
    };
  }, [announceSettled, photos, syncUi]);

  if (photos.length === 0) return null;

  return (
    <div
      className="recent-gallery"
      ref={rootRef}
      role="region"
      aria-roledescription="carousel"
      aria-label="新近入档 · 横向画廊"
      data-recent-gallery
      data-progress={progress.toFixed(3)}
    >
      <div className="recent-gallery__controls">
        <div className="recent-gallery__rail" aria-hidden="true">
          <span className="recent-gallery__rail-fill" style={{ transform: `scaleX(${progress})` }} />
        </div>
        <p className="recent-gallery__hint">
          <span className="recent-gallery__hint--mouse">悬停此处 · 滚轮横览</span>
          <span className="recent-gallery__hint--touch">左右滑动翻阅</span>
        </p>
        <div className="recent-gallery__nav">
          <button
            type="button"
            className="recent-gallery__arrow"
            aria-label="向左查看上一张入档影像"
            aria-disabled={!canPrev}
            onClick={() => scrollByCard(-1)}
          >
            <ArrowLeft size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="recent-gallery__arrow"
            aria-label="向右查看下一张入档影像"
            aria-disabled={!canNext}
            onClick={() => scrollByCard(1)}
          >
            <ArrowRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div
        className="recent-gallery__viewport"
        ref={viewportRef}
        tabIndex={0}
        role="group"
        aria-label="新近入档影像卡片带，可使用方向键横向滚动"
        onKeyDown={onViewportKeyDown}
      >
        <div className="recent-gallery__track">
          {photos.map((photo, index) => (
            <article
              key={photo.id}
              className="recent-card"
              role="group"
              aria-roledescription="slide"
              aria-label={`第 ${index + 1} 张，共 ${photos.length} 张：${photo.title}`}
              data-photo-id={photo.id}
            >
              <div className="recent-card__frame">
                <PlateImage
                  images={photo.images}
                  alt={`${photo.title}，${photo.speciesName}，拍摄于${photo.location}，摄影 ${photo.photographer.displayName}`}
                  sizes="(max-width: 640px) 82vw, (max-width: 1000px) 46vw, 31vw"
                  imgClassName="recent-card__img"
                />
                <span className="recent-card__veil" aria-hidden="true" />
                <span className="recent-card__index" aria-hidden="true">
                  {pad2(index + 1)}
                </span>
                <span className="recent-card__badge">{photo.collection?.title ?? "独立影像"}</span>
              </div>
              <div className="recent-card__body">
                <p className="recent-card__kicker">
                  <span>{photo.collection?.theme ?? "野地记录"}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatDate(photo.createdAt)} 入档</span>
                </p>
                <h3 className="recent-card__title">{photo.title}</h3>
                <p className="recent-card__species">{photo.speciesName}</p>
                <div className="recent-card__foot">
                  <span>摄影 {photo.photographer.displayName}</span>
                  <span className="recent-card__open" aria-hidden="true">
                    查看档案 <ArrowUpRight size={14} aria-hidden="true" />
                  </span>
                </div>
              </div>
              <Link
                to={`/photos/${photo.id}`}
                className="recent-card__hit"
                aria-label={`查看作品《${photo.title}》的影像档案`}
              />
            </article>
          ))}
        </div>
      </div>

      <span className="sr-only" role="status" aria-live="polite">
        {status}
      </span>
    </div>
  );
}
