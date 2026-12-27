import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, ArrowUpRight } from "lucide-react";
import type { ArchiveCollection } from "../lib/archive";
import { useFinePointer, useReducedMotion } from "../hooks/useMedia";
import { cx, pad2 } from "../lib/format";
import { PlateImage } from "./PlateImage";

const WHEEL_THRESHOLD = 42;
const WHEEL_LOCK_MS = 760;
const WHEEL_QUIET_MS = 110;
const TRACK_TRANSITION_MS = 760;

function scrollOrder(order: number): CSSProperties {
  return { "--tl-scroll-i": order } as CSSProperties;
}

function coverPhoto(collection: ArchiveCollection) {
  return (
    collection.photos.find((photo) => photo.imageId === collection.coverImageId) ??
    collection.photos.find((photo) => (photo.width ?? 1) >= (photo.height ?? 1)) ??
    collection.photos[0] ??
    null
  );
}

/**
 * 本期展览 · the restored hover-wheel card gallery.
 *
 * Desktop: once the mouse has genuinely moved over the card band, a wheel
 * gesture flips one exhibition card per gesture with a locked, residual-aware
 * animation. At the last card a downward wheel is NOT cancelled, so the page
 * resumes native downward scrolling (and symmetrically at the first card when
 * scrolling up). Pointer-driven capture never relies on hover alone: if the
 * page scrolls the band under a stationary cursor, it stays uncaptured.
 *
 * Touch/coarse pointers: native horizontal scroll-snap + arrow buttons.
 * Reduced motion: the same wheel logic, but card changes are instantaneous.
 */
export function WheelExhibitions({ collections }: { collections: ArchiveCollection[] }) {
  const count = collections.length;
  const finePointer = useFinePointer();
  const reducedMotion = useReducedMotion();
  const [active, setActive] = useState(0);
  const activeRef = useRef(0);
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);

  const goTo = useCallback(
    (next: number, fromWheel = false) => {
      if (count <= 0) return;
      const clamped = Math.max(0, Math.min(count - 1, next));
      if (fromWheel && clamped === activeRef.current) return;
      activeRef.current = clamped;
      setActive(clamped);
      if (!finePointer) {
        const viewport = viewportRef.current;
        const slide = trackRef.current?.children[clamped] as HTMLElement | undefined;
        if (viewport && slide) {
          viewport.scrollTo({
            left: slide.offsetLeft,
            behavior: reducedMotion ? "auto" : "smooth",
          });
        }
      }
    },
    [count, finePointer, reducedMotion],
  );

  useEffect(() => {
    if (activeRef.current >= count) {
      activeRef.current = 0;
      setActive(0);
    }
  }, [count]);

  // Arm the wheel only after a real mouse pointermove inside the card band.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || !finePointer || count < 2) return;

    let armed = false;
    let released = false;
    let accumulator = 0;
    let lastDirection = 0;
    let lastWheelAt = Number.NEGATIVE_INFINITY;
    let lockedUntil = 0;

    const resetGesture = () => {
      accumulator = 0;
      lastDirection = 0;
    };
    const disarm = () => {
      armed = false;
      resetGesture();
    };
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || released) return;
      armed = true;
    };
    const onPointerLeave = () => {
      armed = false;
      released = false;
      resetGesture();
    };
    const onWindowScroll = () => {
      // A boundary wheel that we let through scrolls the page; never keep
      // capturing after that until the pointer moves over the cards again.
      if (armed) disarm();
    };
    const onWindowBlur = () => {
      armed = false;
      resetGesture();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !armed) return;
      // Esc releases capture immediately; a fresh enter + mouse move re-arms it.
      armed = false;
      released = true;
      resetGesture();
    };
    const onWheel = (event: WheelEvent) => {
      if (!armed || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.deltaY === 0) return;
      if (document.querySelector("dialog[open]")) return;

      let delta = event.deltaY;
      if (event.deltaMode === 1) delta *= 16;
      else if (event.deltaMode === 2) delta *= window.innerHeight;

      const direction = delta > 0 ? 1 : -1;
      const current = activeRef.current;
      const next = current + direction;
      const now = performance.now();

      // Boundary release: let the browser scroll the page normally.
      // Last card + wheel down → continue downward. First card + wheel up → upward.
      if (next < 0 || next >= count) {
        resetGesture();
        return;
      }

      // Interior of the card band: wheel belongs to the gallery.
      event.preventDefault();
      const sinceLastEvent = now - lastWheelAt;
      lastWheelAt = now;
      if (now < lockedUntil) return;
      if (sinceLastEvent < WHEEL_QUIET_MS) return;

      if (Math.sign(accumulator) !== direction) accumulator = 0;
      if (lastDirection !== direction) {
        lastDirection = direction;
        accumulator = 0;
      }
      accumulator += delta;
      if (Math.abs(accumulator) < WHEEL_THRESHOLD) return;
      accumulator = 0;
      lockedUntil = now + WHEEL_LOCK_MS;
      goTo(next, true);
    };

    viewport.addEventListener("pointermove", onPointerMove);
    viewport.addEventListener("pointerleave", onPointerLeave);
    viewport.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("scroll", onWindowScroll, { passive: true });
    window.addEventListener("blur", onWindowBlur);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      viewport.removeEventListener("pointermove", onPointerMove);
      viewport.removeEventListener("pointerleave", onPointerLeave);
      viewport.removeEventListener("wheel", onWheel);
      window.removeEventListener("scroll", onWindowScroll);
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [count, finePointer, goTo]);

  const onViewportScroll = () => {
    if (finePointer) return;
    const viewport = viewportRef.current;
    if (!viewport || !viewport.clientWidth) return;
    const index = Math.max(0, Math.min(count - 1, Math.round(viewport.scrollLeft / viewport.clientWidth)));
    if (index !== activeRef.current) {
      activeRef.current = index;
      setActive(index);
    }
  };

  const onViewportKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    // Card links keep their native keyboard behaviour. Arrow/Home/End stepping
    // only applies while the carousel viewport itself owns focus; otherwise a
    // slide change would leave focus inside a newly aria-hidden card.
    if (event.target !== event.currentTarget) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      goTo(activeRef.current + (event.key === "ArrowRight" ? 1 : -1));
    } else if (event.key === "Home") {
      event.preventDefault();
      goTo(0);
    } else if (event.key === "End") {
      event.preventDefault();
      goTo(count - 1);
    }
  };

  if (count === 0) return null;
  const current = collections[Math.min(active, count - 1)];
  const atStart = active === 0;
  const atEnd = active === count - 1;

  return (
    <div
      className={cx("wheel-gallery", !finePointer && "wheel-gallery--touch", reducedMotion && "wheel-gallery--reduced")}
      data-wheel-gallery
      data-active-index={active}
      data-active-slug={current.slug}
    >
      <div
        className="wheel-gallery__viewport"
        ref={viewportRef}
        tabIndex={0}
        role="region"
        aria-roledescription="carousel"
        aria-label="本期展览 · 悬停滚动翻阅"
        onKeyDown={onViewportKeyDown}
        onScroll={onViewportScroll}
      >
        <div
          className="wheel-gallery__track"
          ref={trackRef}
          style={
            finePointer
              ? {
                  transform: `translate3d(-${active * 100}%, 0, 0)`,
                  transitionDuration: reducedMotion ? "0ms" : `${TRACK_TRANSITION_MS}ms`,
                }
              : undefined
          }
        >
          {collections.map((collection, index) => {
            const isActive = index === active;
            const photo = coverPhoto(collection);
            const hidden = finePointer && !isActive;
            const tabIndex = hidden ? -1 : undefined;
            return (
              <article
                key={collection.id}
                className={cx("wheel-card", isActive && "is-active")}
                aria-hidden={hidden ? true : undefined}
                aria-label={`第 ${index + 1} 场，共 ${count} 场：${collection.title}`}
              >
                <div className="wheel-card__media">
                  <PlateImage
                    images={collection.images}
                    alt={`${collection.title} 作品集封面，摄影 ${collection.photographer.displayName}`}
                    sizes="(max-width: 900px) 94vw, 58vw"
                    imgClassName="wheel-card__img"
                  />
                  <span className="wheel-card__stamp">本期展览</span>
                  <span className="wheel-card__serial" aria-hidden="true">
                    {pad2(index + 1)}
                  </span>
                  {photo && (
                    <span className="wheel-card__credit">
                      摄影 {photo.photographer.displayName} · {photo.location}
                    </span>
                  )}
                  <Link
                    to={`/collections/${collection.slug}`}
                    className="wheel-card__media-hit"
                    aria-hidden="true"
                    tabIndex={-1}
                  />
                </div>

                <div className="wheel-card__body">
                  <p className="wheel-card__eyebrow">
                    <span className="wheel-card__eyebrow-rule" aria-hidden="true" />
                    Exhibition {pad2(index + 1)} / {pad2(count)}
                  </p>
                  <span className="wheel-card__theme tl-scroll-text" style={scrollOrder(0)}>
                    {collection.theme}
                  </span>
                  <h3 className="wheel-card__title tl-scroll-text" style={scrollOrder(1)}>
                    <Link to={`/collections/${collection.slug}`} tabIndex={tabIndex}>
                      {collection.title}
                    </Link>
                  </h3>
                  <p className="wheel-card__desc tl-scroll-text" style={scrollOrder(2)}>
                    {collection.description}
                  </p>
                  <div className="wheel-card__meta tl-scroll-text" style={scrollOrder(3)}>
                    <span>摄影 {collection.photographer.displayName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{pad2(collection.photoCount)} 帧影像</span>
                  </div>
                  <div className="wheel-card__cta tl-scroll-text" style={scrollOrder(4)}>
                    <Link to={`/collections/${collection.slug}`} className="hero__cta" tabIndex={tabIndex}>
                      <span>进入这场展览</span>
                      <ArrowUpRight size={17} aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      <div className="wheel-gallery__controls">
        <div className="wheel-gallery__counter" aria-hidden="true">
          <strong>{pad2(active + 1)}</strong>
          <span>/ {pad2(count)}</span>
        </div>
        <div className="wheel-gallery__dots" role="group" aria-label="选择本期展览">
          {collections.map((collection, index) => (
            <button
              key={collection.id}
              type="button"
              className={cx("wheel-gallery__dot", index === active && "is-active")}
              aria-label={`查看第 ${index + 1} 场：${collection.title}`}
              aria-current={index === active ? "true" : undefined}
              onClick={() => goTo(index)}
            >
              <span aria-hidden="true" />
            </button>
          ))}
        </div>
        <div className="wheel-gallery__aside">
          <p className="wheel-gallery__hint" aria-hidden="true">
            <span className="wheel-gallery__hint--mouse">悬停此处 · 滚动翻阅</span>
            <span className="wheel-gallery__hint--touch">左右滑动翻阅</span>
          </p>
          <div className="wheel-gallery__arrows">
            <button
              type="button"
              className="wheel-gallery__arrow"
              aria-label="上一场展览"
              aria-disabled={atStart}
              onClick={() => goTo(activeRef.current - 1)}
            >
              <ArrowLeft size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="wheel-gallery__arrow"
              aria-label="下一场展览"
              aria-disabled={atEnd}
              onClick={() => goTo(activeRef.current + 1)}
            >
              <ArrowRight size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <span className="sr-only" role="status" aria-live="polite">
        {finePointer ? `已切换至第 ${active + 1} 场，共 ${count} 场：${current.title}，摄影 ${current.photographer.displayName}，${current.photoCount} 帧影像。` : ""}
      </span>
    </div>
  );
}
