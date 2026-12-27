import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { useLocation, useNavigationType } from "react-router-dom";
import { cx } from "../lib/format";
import { useScrollTextReveal } from "../hooks/useScrollTextReveal";
import { SiteHeader } from "./SiteHeader";
import { SiteFooter } from "./SiteFooter";

function storeKey(key: string): string {
  return `terra-lens:scroll:${key}`;
}

/**
 * Native scroll only. Saves one position per history entry and restores it on
 * POP (browser back / forward); PUSH navigations start at the top. Search
 * parameter changes on the same pathname keep the gallery's current position.
 */
function ScrollManager() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const previousPath = useRef(location.pathname);
  const previousKey = useRef(location.key);

  useEffect(() => {
    const pathChanged = previousPath.current !== location.pathname;
    if (pathChanged) {
      if (navigationType === "POP") {
        let saved = 0;
        try {
          const raw = window.sessionStorage.getItem(storeKey(location.key));
          if (raw !== null) saved = Number(raw) || 0;
        } catch {
          saved = 0;
        }
        const restore = () => window.scrollTo(0, saved);
        const first = window.requestAnimationFrame(() => {
          window.requestAnimationFrame(restore);
        });
        previousPath.current = location.pathname;
        previousKey.current = location.key;
        return () => window.cancelAnimationFrame(first);
      }
      window.scrollTo(0, 0);
    }
    previousPath.current = location.pathname;
    previousKey.current = location.key;
    return undefined;
  }, [location.key, location.pathname, navigationType]);

  useEffect(() => {
    const key = location.key;
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        try {
          window.sessionStorage.setItem(storeKey(key), String(window.scrollY));
        } catch {
          // Scroll restoration is progressive enhancement; private mode may block storage.
        }
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [location.key]);

  return null;
}

export function Layout({ children }: { children: ReactNode }) {
  const location = useLocation();
  const shellRef = useRef<HTMLDivElement>(null);
  useScrollTextReveal(shellRef);
  const isStudio =
    location.pathname === "/review" ||
    location.pathname.startsWith("/review/") ||
    location.pathname === "/admin" ||
    location.pathname.startsWith("/admin/");
  return (
    <div className={cx("site-shell", isStudio && "site-shell--studio")} ref={shellRef}>
      <a className="skip-link" href="#main-content">
        跳到主要内容
      </a>
      {!isStudio && <SiteHeader />}
      <main id="main-content" tabIndex={-1}>
        {children}
      </main>
      {!isStudio && <SiteFooter />}
      <ScrollManager />
    </div>
  );
}
