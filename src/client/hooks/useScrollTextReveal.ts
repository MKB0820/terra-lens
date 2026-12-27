import { useEffect, type RefObject } from "react";

type RevealGroup = { selector: string; stagger?: boolean };

/**
 * Editorial copy across the public site. Each matched element receives
 * `.tl-scroll-text`; public.css then binds it to a native CSS view() timeline
 * (or to the IntersectionObserver fallback below). We intentionally stop at
 * text: media, form controls, Studio workspaces and dialogs are left stable.
 */
const REVEAL_GROUPS: RevealGroup[] = [
  // Home · section headers, index, manifesto and invitation
  { selector: ".home-section-head .tl-eyebrow" },
  { selector: ".home-section-title:not(.home-section-title--scroll)" },
  { selector: ".home-section-head__aside > p" },
  { selector: ".home-section-head__links" },
  { selector: ".home-index__heading" },
  { selector: ".home-index__list li", stagger: true },
  { selector: ".home-index__all" },
  { selector: ".home-index__by-label" },
  { selector: ".home-index__theme-chip", stagger: true },
  { selector: ".home-about__lead > .tl-eyebrow" },
  { selector: ".home-about__title" },
  { selector: ".home-about__intro" },
  { selector: ".home-about__sign" },
  { selector: ".home-about__principles li", stagger: true },
  { selector: ".home-invite__inner > .tl-eyebrow" },
  { selector: ".home-invite__title" },
  { selector: ".home-invite__copy" },
  { selector: ".home-invite__actions" },
  { selector: ".home-invite__note" },

  // Explore · header, sort status and photo captions
  { selector: ".explore-head .tl-eyebrow" },
  { selector: ".explore-head__title" },
  { selector: ".explore-head__aside > p" },
  { selector: ".explore-head__stats > div", stagger: true },
  { selector: ".explore-grid-head__sort" },
  { selector: ".explore-grid-head__shown" },
  { selector: ".plate-card__caption > *", stagger: true },

  // Collections index
  { selector: ".collections-head .tl-eyebrow" },
  { selector: ".collections-head__title" },
  { selector: ".collections-head__aside > p" },
  { selector: ".collections-head__stats > div", stagger: true },
  { selector: ".collections-lead__no" },
  { selector: ".collections-lead__body > .tl-eyebrow" },
  { selector: ".collections-lead__title" },
  { selector: ".collections-lead__desc" },
  { selector: ".collections-lead__facts" },
  { selector: ".collections-rest__title" },
  { selector: ".collections-rest__head > .tl-eyebrow" },
  { selector: ".collection-card__meta" },
  { selector: ".collection-card__title" },
  { selector: ".collection-card__desc" },
  { selector: ".collection-card__foot" },

  // A single exhibition
  { selector: ".exhibition__titleblock > .tl-eyebrow" },
  { selector: ".exhibition__title" },
  { selector: ".exhibition__theme" },
  { selector: ".exhibition__statement" },
  { selector: ".exhibition__ledger" },
  { selector: ".exhibition__cover-caption" },
  { selector: ".exhibition__gallery-head .tl-eyebrow" },
  { selector: ".exhibition__gallery-head > div > h2" },
  { selector: ".exhibition__gallery-head > p" },
  { selector: ".exhibition-plate__cap-head" },
  { selector: ".exhibition-plate__species" },
  { selector: ".exhibition-plate__meta" },
  { selector: ".exhibition-plate__exif" },
  { selector: ".exhibition__footer-cta > p" },

  // Artwork dossier, plate navigation and related records
  { selector: ".artwork__under .tl-eyebrow" },
  { selector: ".artwork__under-meta" },
  { selector: ".artwork__info > .tl-eyebrow" },
  { selector: ".artwork__collection" },
  { selector: ".artwork__title" },
  { selector: ".artwork__species" },
  { selector: ".artwork__photographer" },
  { selector: ".artwork__facts" },
  { selector: ".artwork__exif" },
  { selector: ".artwork__actions" },
  { selector: ".artwork__step-label" },
  { selector: ".artwork__step-title" },
  { selector: ".artwork-related__head > div" },
  { selector: ".artwork-related__head > p" },
  { selector: ".artwork-missing__inner > .tl-eyebrow" },
  { selector: ".artwork-missing__inner > p:not(.artwork-missing__code)" },

  // 404
  { selector: ".tl-nf__copy > .tl-eyebrow" },
  { selector: ".tl-nf__copy > h1" },
  { selector: ".tl-nf__copy > p:not(.tl-eyebrow)" },
  { selector: ".tl-nf__actions" },

  // Upload · page introduction and side notes (never the form controls)
  { selector: ".upload-hero > .kicker" },
  { selector: ".upload-hero > h1" },
  { selector: ".upload-hero__lede" },
  { selector: ".upload-note", stagger: true },

  // Footer · typography only; the interactive wordmark is handled separately
  // Footer copy sits at the very end of the page, where the cover timeline has
  // less room before max scroll; keep it un-staggered so every line finishes.
  { selector: ".tl-footer__lead > p" },
  { selector: ".tl-footer__col > :is(h2, p, .tl-text-link)" },
];

const REVEAL_CLASS = "tl-scroll-text";

function tagRevealElements(root: HTMLElement): void {
  for (const group of REVEAL_GROUPS) {
    root.querySelectorAll<HTMLElement>(group.selector).forEach((element) => {
      if (element.classList.contains(REVEAL_CLASS)) return;
      // Never lift headings/labels out of an active form dialog or Studio panel.
      if (element.closest("[data-scroll-reveal-skip], .studio-page, .tl-lightbox, .tl-search")) return;
      element.classList.add(REVEAL_CLASS);
      if (group.stagger && element.parentElement) {
        const siblings = Array.from(element.parentElement.children).filter((sibling) =>
          sibling.matches(group.selector),
        );
        const order = Math.min(Math.max(siblings.indexOf(element), 0), 6);
        element.style.setProperty("--tl-scroll-i", String(order));
      }
    });
  }
}

/**
 * Keeps `.tl-scroll-text` on newly mounted content and, only where native
 * view() timelines are unavailable, arms an IntersectionObserver fallback.
 * A fallback element loses `.is-visible` when it leaves the viewport, so
 * scrolling back to the top and descending again replays the rise.
 */
export function useScrollTextReveal(rootRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const supportsNative =
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("(animation-timeline: view()) and (animation-range: entry)");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let observer: IntersectionObserver | null = null;
    let frame = 0;
    let disposed = false;

    const refresh = () => {
      if (disposed) return;
      tagRevealElements(root);
      if (reducedMotion.matches) {
        root.dataset.scrollReveal = "reduced";
        root.classList.remove("tl-scroll-fallback");
        root.querySelectorAll<HTMLElement>(".tl-scroll-text.is-visible").forEach((element) => {
          element.classList.remove("is-visible");
        });
        observer?.disconnect();
        observer = null;
        return;
      }
      if (supportsNative) {
        root.dataset.scrollReveal = "native";
        root.classList.remove("tl-scroll-fallback");
        observer?.disconnect();
        observer = null;
        return;
      }
      if (typeof IntersectionObserver === "undefined") {
        root.dataset.scrollReveal = "static";
        root.classList.remove("tl-scroll-fallback");
        observer?.disconnect();
        observer = null;
        return;
      }
      root.dataset.scrollReveal = "fallback";
      root.classList.add("tl-scroll-fallback");
      observer?.disconnect();
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            entry.target.classList.toggle("is-visible", entry.isIntersecting);
          }
        },
        { threshold: 0.12, rootMargin: "0px 0px -7% 0px" },
      );
      root.querySelectorAll<HTMLElement>(`.${REVEAL_CLASS}`).forEach((element) => observer!.observe(element));
    };

    const scheduleRefresh = () => {
      if (frame || disposed) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        refresh();
      });
    };

    refresh();
    const mutations = new MutationObserver(scheduleRefresh);
    mutations.observe(root, { childList: true, subtree: true });
    const onPreference = () => refresh();
    if (typeof reducedMotion.addEventListener === "function") {
      reducedMotion.addEventListener("change", onPreference);
    } else if (typeof reducedMotion.addListener === "function") {
      reducedMotion.addListener(onPreference);
    }
    return () => {
      disposed = true;
      if (frame) window.cancelAnimationFrame(frame);
      mutations.disconnect();
      observer?.disconnect();
      if (typeof reducedMotion.removeEventListener === "function") {
        reducedMotion.removeEventListener("change", onPreference);
      } else if (typeof reducedMotion.removeListener === "function") {
        reducedMotion.removeListener(onPreference);
      }
    };
  }, [rootRef]);
}
