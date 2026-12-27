import { useEffect, useRef, useState } from "react";
import { useFinePointer, useReducedMotion } from "../hooks/useMedia";
import { cx } from "../lib/format";

const WORDMARK = "Terra Lens";

type RGBA = [number, number, number, number];

// Resting wordmark: a quiet paper outline with a faint inner wash.
const REST_FILL: RGBA = [242, 239, 231, 0.085];
const REST_STROKE: RGBA = [242, 239, 231, 0.27];
// While the pointer is inside: warmer, brighter ink so the sliced motion reads.
const LIVE_FILL: RGBA = [227, 200, 149, 0.2];
const LIVE_STROKE: RGBA = [227, 200, 149, 0.7];

type TextMetrics = {
  font: string;
  letterSpacing: string;
  baseline: number;
  ascent: number;
  descent: number;
};

function mixColor(from: RGBA, to: RGBA, amount: number): string {
  const r = Math.round(from[0] + (to[0] - from[0]) * amount);
  const g = Math.round(from[1] + (to[1] - from[1]) * amount);
  const b = Math.round(from[2] + (to[2] - from[2]) * amount);
  const a = from[3] + (to[3] - from[3]) * amount;
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
}

function noise(x: number, y: number, salt: number): number {
  const value = Math.sin(x * 127.1 + y * 311.7 + salt * 74.7 + 13.37) * 43758.5453;
  return value - Math.floor(value);
}

/**
 * Footer wordmark — a TRAE-style radial block displacement.
 *
 * The wordmark is rasterised once into a device-pixel source canvas. While the
 * mouse moves over the wordmark, the stage is cleared, every grid cell inside
 * a pointer-centred radius is lifted out of its slot and re-drawn horizontally
 * (plus a tiny vertical drift) by a deterministic offset. The offset uses a
 * smooth radial falloff, so displacement is strongest under the cursor and
 * decays to zero well before the radius edge; cells outside it stay untouched.
 * When the pointer leaves, the energy eases back to the static wordmark.
 *
 * It is deliberately decorative and progressive: no canvas is created for
 * touch or reduced-motion users, and the styled DOM text is always the layout
 * and no-JS fallback. Canvas is transparent vector-like text, not a bitmap of
 * the page, so there is no taint or external asset involved.
 */
export function FooterWordmark() {
  const finePointer = useFinePointer();
  const reducedMotion = useReducedMotion();
  const useCanvas = finePointer && !reducedMotion;
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(false);
    if (!useCanvas) return;
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    const text = stage?.querySelector<HTMLElement>(".tl-footer__wordmark-text");
    if (!stage || !canvas || !text) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let disposed = false;
    let raf = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let metrics: TextMetrics | null = null;
    let grid = 24;
    let columns = 0;
    let rows = 0;
    const source = document.createElement("canvas");
    const sourceCtx = source.getContext("2d");
    if (!sourceCtx) return;

    const pointer = { x: 0, y: 0, active: false, known: false };
    const view = { x: 0, y: 0, strength: 0, last: 0 };
    let resizeObserver: ResizeObserver | null = null;
    let fontLoadRequest = 0;

    const readMetrics = (): TextMetrics | null => {
      const style = window.getComputedStyle(text);
      const fontSize = parseFloat(style.fontSize);
      if (!Number.isFinite(fontSize)) return null;
      const fontStyle = style.fontStyle || "normal";
      const fontWeight = style.fontWeight || "400";
      const fontFamily = style.fontFamily;
      const font = `${fontStyle} ${fontWeight} ${style.fontSize} ${fontFamily}`;
      sourceCtx.font = font;
      const m = sourceCtx.measureText(WORDMARK);
      const ascent = Number.isFinite(m.actualBoundingBoxAscent) ? m.actualBoundingBoxAscent : fontSize * 0.78;
      const descent = Number.isFinite(m.actualBoundingBoxDescent) ? m.actualBoundingBoxDescent : fontSize * 0.22;
      const baseline = (height + ascent - descent) / 2;
      return {
        font,
        letterSpacing: style.letterSpacing === "normal" ? "0px" : style.letterSpacing,
        baseline,
        ascent,
        descent,
      };
    };

    const paintSource = (strength: number) => {
      if (!metrics) return;
      sourceCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      sourceCtx.clearRect(0, 0, width, height);
      sourceCtx.font = metrics.font;
      sourceCtx.textBaseline = "alphabetic";
      sourceCtx.textAlign = "left";
      sourceCtx.lineJoin = "round";
      sourceCtx.fillStyle = mixColor(REST_FILL, LIVE_FILL, strength);
      sourceCtx.strokeStyle = mixColor(REST_STROKE, LIVE_STROKE, strength);
      sourceCtx.lineWidth = 1.15 + strength * 0.35;
      // letterSpacing is supported by current Chromium/WebKit; harmless where ignored.
      try {
        (sourceCtx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = metrics.letterSpacing;
      } catch {
        // Fallback: draw without tracking adjustment.
      }
      sourceCtx.fillText(WORDMARK, 0, metrics.baseline);
      sourceCtx.strokeText(WORDMARK, 0, metrics.baseline);
    };

    const drawFrame = () => {
      if (!metrics) return;
      const strength = Math.max(0, Math.min(1, view.strength));
      stage.dataset.wordmarkEnergy = strength.toFixed(4);
      paintSource(strength);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(source, 0, 0);
      if (strength < 0.004) {
        stage.dataset.wordmarkActive = "false";
        return;
      }

      const cell = Math.max(10, Math.round(grid * dpr));
      const radius = Math.max(210, Math.min(470, width * 0.34)) * dpr;
      const maxDx = Math.max(22, Math.min(68, width * 0.048)) * dpr;
      const maxDy = maxDx * 0.2;
      const px = view.x * dpr;
      const py = view.y * dpr;
      const affected: Array<{ sx: number; sy: number; w: number; h: number; dx: number; dy: number }> = [];

      for (let row = 0; row < rows; row += 1) {
        for (let col = 0; col < columns; col += 1) {
          const sx = col * cell;
          const sy = row * cell;
          const w = Math.min(cell, canvas.width - sx);
          const h = Math.min(cell, canvas.height - sy);
          if (w <= 0 || h <= 0) continue;
          const cx = sx + w / 2;
          const cy = sy + h / 2;
          // A slightly wide vertical falloff matches the wide, horizontal
          // slice character of the reference while staying radially centred.
          const distance = Math.hypot(cx - px, (cy - py) * 1.35);
          if (distance >= radius) continue;
          const falloff = Math.pow(1 - distance / radius, 1.65);
          if (falloff < 0.006) continue;
          const direction = noise(col, row, 1) > 0.5 ? 1 : -1;
          const energy = 0.38 + 0.62 * noise(col, row, 2);
          const drift = (noise(col, row, 3) - 0.5) * 2;
          affected.push({
            sx,
            sy,
            w,
            h,
            dx: Math.round(direction * maxDx * falloff * energy * strength),
            dy: Math.round(drift * maxDy * falloff * strength),
          });
        }
      }

      // Clear the original slot of every displaced cell, then paste its content
      // at the offset destination. That creates the pixel-sliced letter gaps.
      for (const piece of affected) ctx.clearRect(piece.sx, piece.sy, piece.w, piece.h);
      for (const piece of affected) {
        if (piece.dx === 0 && piece.dy === 0) continue;
        ctx.drawImage(
          source,
          piece.sx,
          piece.sy,
          piece.w,
          piece.h,
          piece.sx + piece.dx,
          piece.sy + piece.dy,
          piece.w,
          piece.h,
        );
      }
      stage.dataset.wordmarkActive = "true";
    };

    const tick = (now: number) => {
      raf = 0;
      if (disposed) return;
      const dt = Math.min(48, Math.max(8, now - (view.last || now - 16)));
      view.last = now;
      const target = pointer.active ? 1 : 0;
      const positionEase = 1 - Math.exp(-dt / 62);
      const energyEase = 1 - Math.exp(-dt / (pointer.active ? 58 : 125));
      if (pointer.known) {
        view.x += (pointer.x - view.x) * positionEase;
        view.y += (pointer.y - view.y) * positionEase;
      }
      view.strength += (target - view.strength) * energyEase;
      if (!pointer.active && view.strength < 0.003) view.strength = 0;
      if (pointer.active && Math.abs(target - view.strength) < 0.002) view.strength = target;
      drawFrame();

      const pointerSettled = !pointer.active || !pointer.known || Math.hypot(pointer.x - view.x, pointer.y - view.y) < 0.12;
      const energySettled = Math.abs(target - view.strength) < 0.003;
      if (!pointerSettled || !energySettled) {
        raf = window.requestAnimationFrame(tick);
      } else {
        view.last = 0;
      }
    };

    const wake = () => {
      if (disposed || raf) return;
      raf = window.requestAnimationFrame(tick);
    };

    const setPointer = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const rect = stage.getBoundingClientRect();
      pointer.x = event.clientX - rect.left;
      pointer.y = event.clientY - rect.top;
      if (!pointer.known) {
        view.x = pointer.x;
        view.y = pointer.y;
        pointer.known = true;
      }
      pointer.active = true;
      wake();
    };
    const onPointerEnter = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      setPointer(event);
      stage.dataset.wordmarkActive = "true";
    };
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      setPointer(event);
    };
    const onPointerLeave = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      pointer.active = false;
      wake();
    };
    const onBlur = () => {
      if (!pointer.active) return;
      pointer.active = false;
      wake();
    };

    const measure = () => {
      const nextWidth = Math.round(stage.clientWidth);
      const nextHeight = Math.round(stage.clientHeight);
      if (nextWidth < 20 || nextHeight < 10) return;
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
      const changed = nextWidth !== width || nextHeight !== height || nextDpr !== dpr || !metrics;
      width = nextWidth;
      height = nextHeight;
      dpr = nextDpr;
      if (changed) {
        canvas.width = Math.max(1, Math.round(width * dpr));
        canvas.height = Math.max(1, Math.round(height * dpr));
        source.width = canvas.width;
        source.height = canvas.height;
        metrics = readMetrics();
        grid = Math.max(18, Math.min(32, Math.round(width / 46)));
        const cell = Math.max(10, Math.round(grid * dpr));
        columns = Math.ceil(canvas.width / cell);
        rows = Math.ceil(canvas.height / cell);
      }
      if (metrics) {
        drawFrame();
        setReady(true);
      }
    };

    // The footer sits below the fold, so the italic display face may not have
    // been requested yet when this effect mounts. Explicitly load the computed
    // font, then redraw: otherwise the first resting canvas can stay in a
    // fallback serif until the first pointer movement.
    const ensureDisplayFont = () => {
      const token = ++fontLoadRequest;
      stage.dataset.wordmarkReady = "false";
      if (!document.fonts?.load) {
        stage.dataset.wordmarkReady = "true";
        return;
      }
      const style = window.getComputedStyle(text);
      const font = `${style.fontStyle || "italic"} ${style.fontWeight || "400"} 100px ${style.fontFamily}`;
      void document.fonts
        .load(font, WORDMARK)
        .then(() => {
          if (disposed || token !== fontLoadRequest) return;
          metrics = null;
          measure();
          stage.dataset.wordmarkReady = "true";
        })
        .catch(() => {
          // The fallback serif stack already drew a usable raster.
          if (disposed || token !== fontLoadRequest) return;
          stage.dataset.wordmarkReady = "true";
        });
    };

    stage.addEventListener("pointerenter", onPointerEnter);
    stage.addEventListener("pointermove", onPointerMove);
    stage.addEventListener("pointerleave", onPointerLeave);
    window.addEventListener("blur", onBlur);

    measure();
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(measure);
      resizeObserver.observe(stage);
    }
    ensureDisplayFont();

    return () => {
      disposed = true;
      if (raf) window.cancelAnimationFrame(raf);
      resizeObserver?.disconnect();
      stage.removeEventListener("pointerenter", onPointerEnter);
      stage.removeEventListener("pointermove", onPointerMove);
      stage.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("blur", onBlur);
      delete stage.dataset.wordmarkActive;
      delete stage.dataset.wordmarkReady;
      delete stage.dataset.wordmarkEnergy;
    };
  }, [useCanvas]);

  return (
    <div className="tl-footer__wordmark" aria-hidden="true">
      <div
        ref={stageRef}
        className={cx("tl-footer__wordmark-stage", ready && "is-canvas-ready")}
        data-wordmark-effect={ready ? "canvas" : "static"}
      >
        <span className="tl-footer__wordmark-text">Terra Lens</span>
        {useCanvas && <canvas ref={canvasRef} className="tl-footer__wordmark-canvas" aria-hidden="true" />}
      </div>
    </div>
  );
}
