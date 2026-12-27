import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, KeyboardEvent as ReactKeyboardEvent } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ImageOff,
  Info,
  LoaderCircle,
  RotateCcw,
  Share2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { PhotoDTO } from "../../shared/types";
import { useScrollLock } from "../hooks/useScrollLock";
import { cx, exifEntries, formatDateZh, pad2 } from "../lib/format";
import { buildSrcSet, preloadImage } from "../lib/image";

const MAX_SCALE = 5;
const MIN_SCALE = 1;
const TOOLBAR_IDLE_MS = 3600;

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

interface LightboxProps {
  photos: PhotoDTO[];
  /** null closes the viewer; otherwise the index in `photos` to open. */
  index: number | null;
  onClose: () => void;
}

interface Point {
  x: number;
  y: number;
}

interface PanGesture {
  mode: "pan";
  pointerId: number;
  startX: number;
  startY: number;
  tx: number;
  ty: number;
}

interface SwipeGesture {
  mode: "swipe";
  pointerId: number;
  startX: number;
  startY: number;
  startedAt: number;
}

interface PinchGesture {
  mode: "pinch";
  d0: number;
  m0: Point;
  s0: number;
  tx0: number;
  ty0: number;
}

type Gesture = PanGesture | SwipeGesture | PinchGesture;

async function copyLink(url: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(url);
    return;
  }
  const input = document.createElement("textarea");
  input.value = url;
  input.setAttribute("readonly", "");
  input.style.position = "fixed";
  input.style.opacity = "0";
  document.body.appendChild(input);
  input.select();
  const ok = document.execCommand("copy");
  input.remove();
  if (!ok) throw new Error("copy unavailable");
}

/**
 * Museum-grade fullscreen viewer built on native <dialog>.
 * - Hero variant (highest public resolution) is loaded on demand per photo.
 * - Wheel / buttons / double click zoom around the focal point; drag pans only
 *   when zoomed, so a swipe at 1x switches photos and can never skip works
 *   by accident while panning.
 * - Two-pointer pinch tracks real distance and midpoint.
 * - Closing restores focus (native dialog) and scroll position (useScrollLock).
 */
export function Lightbox({ photos, index, onClose }: LightboxProps) {
  const open = index !== null;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const naturalRef = useRef({ w: 0, h: 0 });
  const pointersRef = useRef(new Map<number, Point>());
  const gestureRef = useRef<Gesture | null>(null);
  const lastTapRef = useRef<{ at: number; x: number; y: number } | null>(null);
  const wakeRef = useRef(0);

  const [current, setCurrent] = useState(index ?? 0);
  const [scale, setScale] = useState(1);
  const [tx, setTx] = useState(0);
  const [ty, setTy] = useState(0);
  const [imageState, setImageState] = useState<"loading" | "loaded" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const [infoOpen, setInfoOpen] = useState(true);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [toolbarHover, setToolbarHover] = useState(false);
  const [focusInToolbar, setFocusInToolbar] = useState(false);
  const [activity, setActivity] = useState(0);
  const [shareState, setShareState] = useState<"idle" | "copied" | "shared" | "error">("idle");

  const scaleRef = useRef(1);
  const txRef = useRef(0);
  const tyRef = useRef(0);
  const photo = index !== null ? (photos[current] ?? null) : null;

  useScrollLock(open);

  const applyTransform = useCallback((nextScale: number, nextTx: number, nextTy: number) => {
    let nx = nextTx;
    let ny = nextTy;
    if (nextScale <= 1.001) {
      nx = 0;
      ny = 0;
    } else {
      const stage = stageRef.current;
      const natural = naturalRef.current;
      if (stage && natural.w > 0 && natural.h > 0) {
        const fit = Math.min(stage.clientWidth / natural.w, stage.clientHeight / natural.h);
        const displayW = natural.w * fit;
        const displayH = natural.h * fit;
        const maxX = Math.max(0, (displayW * (nextScale - 1)) / 2);
        const maxY = Math.max(0, (displayH * (nextScale - 1)) / 2);
        nx = clampNumber(nx, -maxX, maxX);
        ny = clampNumber(ny, -maxY, maxY);
      }
    }
    scaleRef.current = nextScale;
    txRef.current = nx;
    tyRef.current = ny;
    setScale(nextScale);
    setTx(nx);
    setTy(ny);
  }, []);

  const resetZoom = useCallback(() => applyTransform(1, 0, 0), [applyTransform]);

  const zoomAt = useCallback(
    (targetScale: number, focalX: number, focalY: number) => {
      const stage = stageRef.current;
      const next = clampNumber(targetScale, MIN_SCALE, MAX_SCALE);
      const old = scaleRef.current;
      if (Math.abs(next - old) < 0.001) return;
      if (!stage) {
        applyTransform(next, txRef.current, tyRef.current);
        return;
      }
      const rect = stage.getBoundingClientRect();
      const px = focalX - (rect.left + rect.width / 2);
      const py = focalY - (rect.top + rect.height / 2);
      const ratio = next / old;
      const nextTx = px - (px - txRef.current) * ratio;
      const nextTy = py - (py - tyRef.current) * ratio;
      applyTransform(next, nextTx, nextTy);
    },
    [applyTransform],
  );

  const wake = useCallback(() => {
    const now = performance.now();
    if (now - wakeRef.current < 350) return;
    wakeRef.current = now;
    setChromeVisible(true);
    setActivity((value) => value + 1);
  }, []);

  const goTo = useCallback(
    (nextIndex: number) => {
      if (nextIndex < 0 || nextIndex >= photos.length || nextIndex === current) return;
      setCurrent(nextIndex);
      resetZoom();
      setImageState("loading");
      setAttempt(0);
      setShareState("idle");
      setChromeVisible(true);
      setActivity((value) => value + 1);
    },
    [current, photos.length, resetZoom],
  );

  // Open / close the native modal.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) dialog.showModal();
      setCurrent(clampNumber(index ?? 0, 0, Math.max(0, photos.length - 1)));
      resetZoom();
      // On phones the viewer starts photo-first; the info sheet is one tap away.
      setInfoOpen(!window.matchMedia("(max-width: 760px)").matches);
      setChromeVisible(true);
      setToolbarHover(false);
      setFocusInToolbar(false);
      setShareState("idle");
      const focusTimer = window.setTimeout(() => closeRef.current?.focus(), 30);
      return () => window.clearTimeout(focusTimer);
    }
    if (dialog.open) dialog.close();
  }, [open, index, photos.length, resetZoom]);

  // Reset load state only when the viewer opens or the actual photograph changes.
  // Parent re-renders (e.g. archive refresh) may pass a new `photos` array identity;
  // resetting on that would hide an already-loaded <img> whose onLoad never fires again.
  useEffect(() => {
    if (!open || !photo) return;
    setImageState("loading");
    setAttempt(0);
    naturalRef.current = { w: 0, h: 0 };
  }, [open, photo?.id]);

  // Preload the neighbouring highest-res variants once the user starts looking.
  useEffect(() => {
    if (!open || !photo) return;
    const neighbours = [photos[current - 1], photos[current + 1]].filter(Boolean);
    const timer = window.setTimeout(() => {
      neighbours.forEach((item) => void preloadImage(item.images.hero, 6500));
    }, 220);
    return () => window.clearTimeout(timer);
  }, [open, current, photo?.id, photos]);

  // Native non-passive wheel zoom; prevents page zoom / scroll churn.
  useEffect(() => {
    if (!open) return;
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      wake();
      const factor = Math.exp(-event.deltaY * (event.deltaMode === 1 ? 0.04 : 0.0017));
      zoomAt(scaleRef.current * factor, event.clientX, event.clientY);
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, [open, wake, zoomAt]);

  // Toolbar fades after inactivity unless it is hovered / focused.
  useEffect(() => {
    if (!open || !chromeVisible || toolbarHover || focusInToolbar) return;
    if (toolbarRef.current && toolbarRef.current.contains(document.activeElement)) return;
    const timer = window.setTimeout(() => setChromeVisible(false), TOOLBAR_IDLE_MS);
    return () => window.clearTimeout(timer);
  }, [open, chromeVisible, toolbarHover, focusInToolbar, activity]);

  useEffect(() => {
    if (!open) return;
    const onVisibility = () => {
      if (document.visibilityState === "visible") wake();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [open, wake]);

  const toggleZoomAt = useCallback(
    (x: number, y: number) => {
      if (scaleRef.current > 1.01) resetZoom();
      else zoomAt(2.4, x, y);
      wake();
    },
    [resetZoom, wake, zoomAt],
  );

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    wake();
    const stage = stageRef.current;
    try {
      stage?.setPointerCapture?.(event.pointerId);
    } catch {
      // Synthetic or already-released pointers simply skip capture.
    }
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointersRef.current.size >= 2) {
      const [a, b] = Array.from(pointersRef.current.values());
      const d0 = Math.hypot(b.x - a.x, b.y - a.y);
      const rect = stage?.getBoundingClientRect();
      gestureRef.current = {
        mode: "pinch",
        d0: Math.max(1, d0),
        m0: {
          x: (a.x + b.x) / 2 - (rect ? rect.left + rect.width / 2 : 0),
          y: (a.y + b.y) / 2 - (rect ? rect.top + rect.height / 2 : 0),
        },
        s0: scaleRef.current,
        tx0: txRef.current,
        ty0: tyRef.current,
      };
      return;
    }
    if (scaleRef.current > 1.01) {
      gestureRef.current = {
        mode: "pan",
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        tx: txRef.current,
        ty: tyRef.current,
      };
    } else if (event.pointerType === "touch" || event.pointerType === "pen") {
      gestureRef.current = {
        mode: "swipe",
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startedAt: performance.now(),
      };
    }
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const gesture = gestureRef.current;
    if (!gesture) return;
    if (gesture.mode === "pinch" && pointersRef.current.size >= 2) {
      const [a, b] = Array.from(pointersRef.current.values());
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      const stage = stageRef.current;
      const rect = stage?.getBoundingClientRect();
      const m = {
        x: (a.x + b.x) / 2 - (rect ? rect.left + rect.width / 2 : 0),
        y: (a.y + b.y) / 2 - (rect ? rect.top + rect.height / 2 : 0),
      };
      const rawScale = gesture.s0 * (d / gesture.d0);
      const nextScale = clampNumber(rawScale, MIN_SCALE, MAX_SCALE);
      const ratio = nextScale / gesture.s0;
      const nextTx = m.x - (gesture.m0.x - gesture.tx0) * ratio;
      const nextTy = m.y - (gesture.m0.y - gesture.ty0) * ratio;
      applyTransform(nextScale, nextTx, nextTy);
      return;
    }
    if (gesture.mode === "pan" && gesture.pointerId === event.pointerId) {
      applyTransform(
        scaleRef.current,
        gesture.tx + (event.clientX - gesture.startX),
        gesture.ty + (event.clientY - gesture.startY),
      );
    }
  };

  const finishPointer = (event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.delete(event.pointerId);
    const gesture = gestureRef.current;
    if (gesture?.mode === "pinch") {
      if (pointersRef.current.size < 2) gestureRef.current = null;
      return;
    }
    if (gesture?.mode === "pan") {
      if (pointersRef.current.size === 0) gestureRef.current = null;
      return;
    }
    if (gesture?.mode === "swipe" && gesture.pointerId === event.pointerId) {
      gestureRef.current = null;
      if (cancelled) return;
      const dx = event.clientX - gesture.startX;
      const dy = event.clientY - gesture.startY;
      const moved = Math.hypot(dx, dy);
      if (Math.abs(dx) > 54 && Math.abs(dx) > Math.abs(dy) * 1.15 && scaleRef.current <= 1.01) {
        goTo(current + (dx < 0 ? 1 : -1));
        lastTapRef.current = null;
        return;
      }
      // Manual double-tap zoom for touch/pen (mouse uses onDoubleClick).
      const now = performance.now();
      if (moved < 12 && now - gesture.startedAt < 320) {
        const previous = lastTapRef.current;
        if (previous && now - previous.at < 360 && Math.hypot(previous.x - event.clientX, previous.y - event.clientY) < 34) {
          toggleZoomAt(event.clientX, event.clientY);
          lastTapRef.current = null;
        } else {
          lastTapRef.current = { at: now, x: event.clientX, y: event.clientY };
        }
      }
    }
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDialogElement>) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      goTo(current - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      goTo(current + 1);
    } else if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      const rect = stageRef.current?.getBoundingClientRect();
      zoomAt(scaleRef.current * 1.35, rect ? rect.left + rect.width / 2 : 0, rect ? rect.top + rect.height / 2 : 0);
      wake();
    } else if (event.key === "-" || event.key === "_") {
      event.preventDefault();
      const rect = stageRef.current?.getBoundingClientRect();
      zoomAt(scaleRef.current / 1.35, rect ? rect.left + rect.width / 2 : 0, rect ? rect.top + rect.height / 2 : 0);
      wake();
    } else if (event.key === "0") {
      event.preventDefault();
      resetZoom();
      wake();
    } else if (event.key.toLowerCase() === "i" && !event.metaKey && !event.ctrlKey && !event.altKey) {
      setInfoOpen((value) => !value);
      wake();
    } else if (event.key === "Home") {
      event.preventDefault();
      goTo(0);
    } else if (event.key === "End") {
      event.preventDefault();
      goTo(photos.length - 1);
    }
  };

  const share = async () => {
    wake();
    if (!photo) return;
    const url = `${window.location.origin}/photos/${photo.id}`;
    const shareData = {
      title: `${photo.title} · Terra Lens`,
      text: `${photo.speciesName}，摄影 ${photo.photographer.displayName}`,
      url,
    };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
        setShareState("shared");
      } else {
        if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(url);
        else await copyLink(url);
        setShareState("copied");
      }
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === "AbortError") return;
      setShareState("error");
    }
    window.setTimeout(() => setShareState("idle"), 2600);
  };

  const zoomed = scale > 1.01;
  const exif = photo ? exifEntries(photo.exif) : [];

  return (
    <dialog
      ref={dialogRef}
      className={cx("tl-lightbox", !chromeVisible && "is-idle")}
      aria-label={photo ? `全屏查看：${photo.title}` : "全屏图片查看器"}
      onClose={() => {
        if (open) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={onKeyDown}
    >
      {photo && (
        <div
          className="lb-shell"
          onPointerMove={(event) => {
            if (event.pointerType === "mouse") wake();
          }}
        >
          <div className="lb-top">
            <div className="lb-counter" aria-label={`第 ${current + 1} 张，共 ${photos.length} 张`}>
              <span>{pad2(current + 1)}</span>
              <span className="lb-counter__rule" aria-hidden="true" />
              <span>{pad2(photos.length)}</span>
            </div>
            <button
              ref={closeRef}
              type="button"
              className="lb-close"
              onClick={onClose}
              aria-label="关闭全屏查看"
            >
              <X size={22} aria-hidden="true" />
            </button>
          </div>

          <div
            ref={stageRef}
            className={cx("lb-stage", zoomed && "is-zoomed")}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={(event) => finishPointer(event, false)}
            onPointerCancel={(event) => finishPointer(event, true)}
            onDoubleClick={(event) => toggleZoomAt(event.clientX, event.clientY)}
            data-scale={scale.toFixed(2)}
          >
            {imageState === "error" ? (
              <div className="lb-error" role="alert">
                <ImageOff size={30} aria-hidden="true" />
                <p>高分辨率影像未能载入</p>
                <button
                  type="button"
                  className="lb-error__retry"
                  onClick={() => {
                    setImageState("loading");
                    setAttempt((value) => value + 1);
                  }}
                >
                  <RotateCcw size={15} aria-hidden="true" />
                  重新载入
                </button>
              </div>
            ) : (
              <img
                key={`${photo.id}-${attempt}`}
                className="lb-photo"
                src={photo.images.hero}
                srcSet={buildSrcSet(photo.images)}
                sizes="100vw"
                alt={`${photo.title}，${photo.speciesName}，摄影 ${photo.photographer.displayName}`}
                draggable={false}
                decoding="async"
                onLoad={(event) => {
                  naturalRef.current = {
                    w: event.currentTarget.naturalWidth,
                    h: event.currentTarget.naturalHeight,
                  };
                  setImageState("loaded");
                }}
                onError={() => setImageState("error")}
                style={{
                  transform: `translate3d(${tx}px, ${ty}px, 0) scale(${scale})`,
                  visibility: imageState === "loaded" ? "visible" : "hidden",
                }}
              />
            )}
            {imageState === "loading" && (
              <div className="lb-loading" role="status" aria-live="polite">
                <LoaderCircle size={24} aria-hidden="true" />
                <span>正在载入高分辨率影像…</span>
              </div>
            )}
            {imageState === "loaded" && (
              <span className="sr-only" role="status" aria-live="polite">
                已载入《{photo.title}》
              </span>
            )}
          </div>

          <div
            ref={toolbarRef}
            className={cx("lb-toolbar", !chromeVisible && "is-idle")}
            role="toolbar"
            aria-label="图片查看工具"
            onMouseEnter={() => setToolbarHover(true)}
            onMouseLeave={() => setToolbarHover(false)}
            onFocusCapture={() => {
              setFocusInToolbar(true);
              setChromeVisible(true);
            }}
            onBlurCapture={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                setFocusInToolbar(false);
                setActivity((value) => value + 1);
              }
            }}
          >
            <button
              type="button"
              className="lb-tool"
              onClick={() => goTo(current - 1)}
              aria-disabled={current <= 0}
              aria-label="上一张"
            >
              <ChevronLeft size={20} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="lb-tool"
              onClick={() => {
                const rect = stageRef.current?.getBoundingClientRect();
                zoomAt(scaleRef.current / 1.4, rect ? rect.left + rect.width / 2 : 0, rect ? rect.top + rect.height / 2 : 0);
                wake();
              }}
              aria-disabled={!zoomed}
              aria-label="缩小"
            >
              <ZoomOut size={19} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="lb-tool lb-tool--label"
              onClick={() => {
                resetZoom();
                wake();
              }}
              aria-disabled={!zoomed}
              aria-label="重置缩放"
            >
              <RotateCcw size={17} aria-hidden="true" />
              <span>{Math.round(scale * 100)}%</span>
            </button>
            <button
              type="button"
              className="lb-tool"
              onClick={() => {
                const rect = stageRef.current?.getBoundingClientRect();
                zoomAt(scaleRef.current * 1.4, rect ? rect.left + rect.width / 2 : 0, rect ? rect.top + rect.height / 2 : 0);
                wake();
              }}
              aria-disabled={scale >= MAX_SCALE - 0.01}
              aria-label="放大"
            >
              <ZoomIn size={19} aria-hidden="true" />
            </button>
            <span className="lb-toolbar__rule" aria-hidden="true" />
            <button
              type="button"
              className={cx("lb-tool", infoOpen && "is-on")}
              onClick={() => {
                setInfoOpen((value) => !value);
                wake();
              }}
              aria-pressed={infoOpen}
              aria-label={infoOpen ? "隐藏作品信息" : "显示作品信息"}
            >
              <Info size={19} aria-hidden="true" />
            </button>
            <button type="button" className="lb-tool" onClick={() => void share()} aria-label="分享作品">
              {shareState === "copied" || shareState === "shared" ? (
                <Check size={19} aria-hidden="true" />
              ) : (
                <Share2 size={19} aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              className="lb-tool"
              onClick={() => goTo(current + 1)}
              aria-disabled={current >= photos.length - 1}
              aria-label="下一张"
            >
              <ChevronRight size={20} aria-hidden="true" />
            </button>
          </div>

          <p className="sr-only" role="status" aria-live="polite">
            {shareState === "copied" ? "作品链接已复制到剪贴板。" : shareState === "shared" ? "已打开分享面板。" : shareState === "error" ? "未能自动复制链接，请手动复制地址栏网址。" : ""}
          </p>
          {shareState === "copied" && <div className="lb-toast" role="status">链接已复制</div>}

          <aside className={cx("lb-info", infoOpen && "is-open")} aria-label="作品信息" aria-hidden={!infoOpen}>
            <p className="lb-info__eyebrow">
              {photo.collection ? photo.collection.title : "Terra Lens 影像档案"}
            </p>
            <h2 className="lb-info__title">{photo.title}</h2>
            <p className="lb-info__species">{photo.speciesName}</p>
            <dl className="lb-info__facts">
              <div>
                <dt>摄影</dt>
                <dd>{photo.photographer.displayName}</dd>
              </div>
              <div>
                <dt>拍摄地点</dt>
                <dd>{photo.location}</dd>
              </div>
              <div>
                <dt>拍摄日期</dt>
                <dd>{photo.shotAt ? formatDateZh(photo.shotAt) : "未记录"}</dd>
              </div>
              {exif.map((entry) => (
                <div key={entry.key}>
                  <dt>{entry.label}</dt>
                  <dd>{entry.value}</dd>
                </div>
              ))}
            </dl>
            <p className="lb-info__hint">滚轮或双击缩放 · 放大后拖动平移 · 左右方向键切换 · Esc 退出</p>
          </aside>
        </div>
      )}
    </dialog>
  );
}
