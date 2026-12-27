import { useEffect } from "react";

let lockCount = 0;
let savedY = 0;
let previous: { position: string; top: string; left: string; right: string; width: string } | null = null;

function acquire(): void {
  if (typeof document === "undefined") return;
  if (lockCount === 0) {
    savedY = window.scrollY;
    const body = document.body.style;
    previous = {
      position: body.position,
      top: body.top,
      left: body.left,
      right: body.right,
      width: body.width,
    };
    body.position = "fixed";
    body.top = `-${savedY}px`;
    body.left = "0";
    body.right = "0";
    body.width = "100%";
  }
  lockCount += 1;
}

function release(): void {
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount > 0 || typeof document === "undefined") return;
  const body = document.body.style;
  if (previous) {
    body.position = previous.position;
    body.top = previous.top;
    body.left = previous.left;
    body.right = previous.right;
    body.width = previous.width;
    previous = null;
  }
  window.scrollTo(0, savedY);
}

/** Shared body scroll lock with iOS-safe fixed body and scroll restoration. */
export function useScrollLock(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    acquire();
    return () => release();
  }, [active]);
}
