import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, ArrowUpRight, Pause, Play } from "lucide-react";
import type { PhotoDTO } from "../../shared/types";
import { useFinePointer, useReducedMotion } from "../hooks/useMedia";
import { cx, pad2 } from "../lib/format";
import { preloadImage } from "../lib/image";
import { PlateImage } from "./PlateImage";

const AUTOPLAY_MS = 7000;
const FADE_RELEASE_MS = 920;

interface HeroCarouselProps {
  slides: PhotoDTO[];
}

interface PointerStart {
  id: number;
  x: number;
  y: number;
}

/**
 * Full-bleed photographic opening. The real cover of each featured exhibition
 * becomes a slide; users can pause, step, swipe or use the keyboard. There is
 * no wheel interception: native vertical scrolling is never hijacked.
 */
export function HeroCarousel({ slides }: HeroCarouselProps) {
  const reducedMotion = useReducedMotion();
  const finePointer = useFinePointer();
  const sectionRef = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);
  const [previous, setPrevious] = useState<number | null>(null);
  const [playing, setPlaying] = useState(true);
  const [hovered, setHovered] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const [pageHidden, setPageHidden] = useState(
    () => typeof document !== "undefined" && document.hidden,
  );
  const [timerEpoch, setTimerEpoch] = useState(0);
  const [announcement, setAnnouncement] = useState("");
  const pointerStartRef = useRef<PointerStart | null>(null);

  const count = slides.length;
  const safeActive = count > 0 ? active % count : 0;
  const slide = slides[safeActive] ?? null;
  const paused = !playing || hovered || focusWithin || pageHidden || reducedMotion || count <= 1;

  const goTo = useCallback(
    (nextIndex: number, manual: boolean) => {
      if (count <= 1) return;
      const next = ((nextIndex % count) + count) % count;
      if (next === safeActive) {
        if (manual) setTimerEpoch((value) => value + 1);
        return;
      }
      if (!reducedMotion) setPrevious(safeActive);
      setActive(next);
      setTimerEpoch((value) => value + 1);
      if (manual) {
        const target = slides[next];
        setAnnouncement(`第 ${next + 1} 张，共 ${count} 张：${target.title}，${target.speciesName}，摄影 ${target.photographer.displayName}。`);
      }
    },
    [count, reducedMotion, safeActive, slides],
  );

  // Clear the outgoing layer only after the 880ms crossfade has finished.
  useEffect(() => {
    if (previous === null) return;
    const timer = window.setTimeout(() => setPrevious(null), FADE_RELEASE_MS);
    return () => window.clearTimeout(timer);
  }, [previous]);

  // 7s autoplay timer; any pause clears it and resuming starts a fresh interval.
  useEffect(() => {
    if (paused || count <= 1) return;
    const timer = window.setTimeout(() => {
      goTo(safeActive + 1, false);
    }, AUTOPLAY_MS);
    return () => window.clearTimeout(timer);
  }, [paused, safeActive, timerEpoch, count, goTo]);

  // Preload only the next slide's highest variant, after the opener is painted.
  useEffect(() => {
    if (count <= 1) return;
    const next = slides[(safeActive + 1) % count];
    const timer = window.setTimeout(() => {
      if (next && next.id !== slides[safeActive]?.id) void preloadImage(next.images.hero, 6000);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [count, safeActive, slides]);

  useEffect(() => {
    const onVisibility = () => setPageHidden(document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const target = event.target instanceof Element ? event.target : null;
      // Never steal arrows from links/inputs, or from interactive controls
      // outside the carousel (header buttons, skip target, other widgets).
      if (target?.closest("a[href], input, textarea, select, summary, [contenteditable='true']")) return;
      if (
        target &&
        target !== document.body &&
        target !== document.documentElement &&
        !target.closest(".hero")
      ) {
        return;
      }
      if (document.querySelector("dialog[open]")) return;
      const hero = sectionRef.current;
      if (!hero) return;
      const rect = hero.getBoundingClientRect();
      if (rect.bottom < 120 || rect.top > window.innerHeight - 120) return;
      event.preventDefault();
      goTo(safeActive + (event.key === "ArrowRight" ? 1 : -1), true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goTo, safeActive]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if ((event.target as Element).closest("a, button, [role='button']")) return;
    pointerStartRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current;
    pointerStartRef.current = null;
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
    goTo(safeActive + (dx < 0 ? 1 : -1), true);
  };

  if (!slide) return null;

  const leaving = previous !== null && previous !== safeActive && slides[previous] ? slides[previous] : null;
  const titleId = "hero-title";

  const renderSlide = (photo: PhotoDTO, kind: "current" | "leaving") => (
    <div
      key={`${kind}-${photo.id}`}
      className={cx("hero__slide", kind === "current" ? "hero__slide--current" : "hero__slide--leaving")}
      data-orientation={(photo.width ?? 1) < (photo.height ?? 1) ? "portrait" : "landscape"}
      aria-hidden={kind === "leaving" ? "true" : undefined}
    >
      <PlateImage
        images={photo.images}
        alt={
          kind === "current"
            ? `${photo.title}，${photo.speciesName}，摄影 ${photo.photographer.displayName}，拍摄于${photo.location}`
            : ""
        }
        sizes="100vw"
        className="hero__image"
        imgClassName="hero__bg"
        loading="eager"
        fetchPriority={kind === "current" ? "high" : "low"}
        decoding="async"
      />
    </div>
  );

  return (
    <section
      ref={sectionRef}
      className={cx("hero", paused && "is-paused", pageHidden && "is-hidden")}
      aria-roledescription="carousel"
      aria-label="本期精选摄影作品"
      data-active-index={safeActive}
      data-playing={playing && !reducedMotion && count > 1}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") setHovered(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") setHovered(false);
      }}
      onFocusCapture={(event) => {
        setFocusWithin(event.target instanceof Element && event.target.matches(":focus-visible"));
      }}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocusWithin(false);
      }}
    >
      <div
        className="hero__stage"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          pointerStartRef.current = null;
        }}
      >
        {leaving && renderSlide(leaving, "leaving")}
        {renderSlide(slide, "current")}
        <div className="hero__veil" aria-hidden="true" />
        <div className="hero__grain" aria-hidden="true" />
      </div>

      <div className="hero__content container">
        <div className="hero__copy">
          <p key={`kicker-${slide.id}`} className="hero__kicker">
            <span className="hero__kicker-line" aria-hidden="true" />
            Terra Lens · 本期精选
            <span className="hero__kicker-alt">Featured plate</span>
          </p>

          <div key={`copy-${slide.id}`} className="hero__copy-inner">
            <h1 id={titleId} className="hero__title">
              {slide.title}
            </h1>
            <p className="hero__species">{slide.speciesName}</p>
            <div className="hero__byline">
              <span>
                摄影 <strong>{slide.photographer.displayName}</strong>
              </span>
              <span className="hero__byline-sep" aria-hidden="true" />
              <span>{slide.location}</span>
              {slide.collection && (
                <>
                  <span className="hero__byline-sep" aria-hidden="true" />
                  <Link to={`/collections/${slide.collection.slug}`} className="hero__collection-link">
                    {slide.collection.title}
                  </Link>
                </>
              )}
            </div>
            <div className="hero__actions">
              <Link to={`/photos/${slide.id}`} className="hero__cta">
                <span>走进这件作品</span>
                <ArrowUpRight size={17} aria-hidden="true" />
              </Link>
              <Link to="/explore" className="hero__secondary">
                浏览全部影像
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>

        <div className="hero__controls">
          <div className="hero__counter" aria-live="off">
            <span className="hero__counter-now">{pad2(safeActive + 1)}</span>
            <span className="hero__counter-line" aria-hidden="true" />
            <span className="hero__counter-total">{pad2(count)}</span>
          </div>
          <div className="hero__progress" role="group" aria-label="选择精选作品">
            {slides.map((item, index) =>
              finePointer ? (
                <button
                  key={item.id}
                  type="button"
                  className={cx("hero__progress-seg", index === safeActive && "is-active")}
                  aria-label={`查看第 ${index + 1} 张：${item.title}`}
                  aria-current={index === safeActive ? "true" : undefined}
                  onClick={() => goTo(index, true)}
                >
                  {index === safeActive && !paused && (
                    <span key={`${safeActive}-${timerEpoch}`} className="hero__progress-fill" aria-hidden="true" />
                  )}
                </button>
              ) : (
                <span
                  key={item.id}
                  className={cx("hero__progress-seg", index === safeActive && "is-active")}
                  aria-hidden="true"
                >
                  {index === safeActive && !paused && (
                    <span key={`${safeActive}-${timerEpoch}`} className="hero__progress-fill" aria-hidden="true" />
                  )}
                </span>
              ),
            )}
          </div>
          <div className="hero__nav">
            <button
              type="button"
              className="hero__nav-btn"
              aria-label="上一张精选作品"
              onClick={() => goTo(safeActive - 1, true)}
            >
              <ArrowLeft size={19} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="hero__play-btn"
              aria-label={
                reducedMotion
                  ? "已遵循减少动态效果设置，自动轮播已暂停"
                  : playing
                    ? "暂停自动轮播"
                    : "播放自动轮播"
              }
              aria-pressed={!playing}
              disabled={reducedMotion || count <= 1}
              title={reducedMotion ? "已遵循系统的减少动态效果设置" : undefined}
              onClick={() => setPlaying((value) => !value)}
            >
              {playing && !reducedMotion ? (
                <Pause size={17} aria-hidden="true" />
              ) : (
                <Play size={17} aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              className="hero__nav-btn"
              aria-label="下一张精选作品"
              onClick={() => goTo(safeActive + 1, true)}
            >
              <ArrowRight size={19} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>

      <div className="hero__scroll-hint" aria-hidden="true">
        <span>向下翻阅</span>
        <span className="hero__scroll-rule" />
      </div>
    </section>
  );
}
