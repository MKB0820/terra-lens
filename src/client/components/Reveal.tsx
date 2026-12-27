import { useEffect, useLayoutEffect, useRef } from "react";
import type { CSSProperties, ReactNode } from "react";
import { cx } from "../lib/format";

/**
 * Lightweight scroll-in reveal. Default HTML stays fully visible (no hidden
 * content if JS fails, and reduced-motion CSS never applies the initial state).
 */
export function Reveal({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    element.classList.add("reveal");
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          element.classList.add("is-inview");
          observer.disconnect();
        }
      },
      { threshold: 0.1, rootMargin: "0px 0px -7% 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    // Content revealed before hydration/observer setup should never stay hidden.
    const fallback = window.setTimeout(() => {
      if (element.getBoundingClientRect().top < window.innerHeight * 0.92) {
        element.classList.add("is-inview");
      }
    }, 600);
    return () => window.clearTimeout(fallback);
  }, []);

  const style = { "--reveal-delay": `${delay}ms` } as CSSProperties;
  return (
    <div ref={ref} className={cx("reveal-host", className)} style={style}>
      {children}
    </div>
  );
}
