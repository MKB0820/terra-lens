import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { ArrowUpRight, Menu, Search, ShieldCheck, X } from "lucide-react";
import { useSite } from "../context/SiteContext";
import { useScrollLock } from "../hooks/useScrollLock";
import { cx } from "../lib/format";
import { BrandMark } from "./BrandMark";
import { DevIdentityInline } from "./DevIdentityInline";

// Search UI, syntax highlighting list and its archive queries load on demand.
const SearchDialog = lazy(() =>
  import("./SearchDialog").then((module) => ({ default: module.SearchDialog })),
);

const PRIMARY_NAV = [
  { to: "/explore", label: "探索影像", caption: "Photographs" },
  { to: "/collections", label: "策展专题", caption: "Exhibitions" },
] as const;

export function SiteHeader() {
  const location = useLocation();
  const { me } = useSite();
  const isHome = location.pathname === "/";
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  // Load the lazy palette once, then keep it mounted while closed so its native
  // <dialog> can run close() and restore focus to the opener.
  const [searchMounted, setSearchMounted] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);

  const studioLink = me?.canAdmin
    ? { href: "/admin/featured", label: "策展台" }
    : me?.canReview
      ? { href: "/review", label: "审核台" }
      : null;

  const shortcutLabel =
    typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K";

  useScrollLock(menuOpen);

  const openSearch = useCallback(() => {
    setSearchMounted(true);
    setSearchOpen(true);
  }, []);

  const toggleSearch = useCallback(() => {
    setSearchMounted(true);
    setSearchOpen((value) => !value);
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 60);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [location.pathname]);

  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        toggleSearch();
      }
    };
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, [toggleSearch]);

  const closeMenu = useCallback(() => {
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    setMenuOpen(false);
  }, []);

  useEffect(() => {
    if (menuOpen) closeMenu();
    // Close the drawer after any navigation, including hash and filter links.
  }, [location.pathname, location.hash, location.search, closeMenu]);

  useEffect(() => {
    return () => {
      if (dialogRef.current?.open) dialogRef.current.close();
    };
  }, []);

  const openMenu = () => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    setMenuOpen(true);
  };

  const openSearchFromMenu = () => {
    closeMenu();
    window.setTimeout(openSearch, 0);
  };

  const solid = !isHome || scrolled || menuOpen;

  return (
    <>
      <header className={cx("tl-header", solid ? "is-solid" : "is-overlay")}>
        <div className="tl-header__inner">
          <Link to="/" className="tl-header__brand" aria-label="Terra Lens 首页">
            <BrandMark />
          </Link>

          <nav className="tl-nav" aria-label="主导航">
            {PRIMARY_NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => cx("tl-nav__link", isActive && "is-active")}
              >
                <span>{item.label}</span>
              </NavLink>
            ))}
            <Link to="/#about" className="tl-nav__link">
              <span>关于</span>
            </Link>
          </nav>

          <div className="tl-header__actions">
            {studioLink && (
              <a href={studioLink.href} className="tl-header__studio">
                <ShieldCheck size={14} aria-hidden="true" />
                {studioLink.label}
              </a>
            )}
            <button
              type="button"
              className="tl-search-trigger"
              aria-label="搜索影像、物种、地点与摄影师"
              aria-haspopup="dialog"
              onClick={openSearch}
            >
              <Search size={16} aria-hidden="true" />
              <span className="tl-search-trigger__label">搜索</span>
              <kbd aria-hidden="true">{shortcutLabel}</kbd>
            </button>
            <Link to="/upload" className="tl-header__submit">
              <span>提交影像</span>
              <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
            <button
              ref={menuTriggerRef}
              type="button"
              className="tl-menu-toggle"
              aria-label="打开导航菜单"
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              onClick={openMenu}
            >
              <Menu size={22} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <dialog
        ref={dialogRef}
        className="tl-mobile-menu"
        aria-labelledby="tl-mobile-title"
        onClose={() => setMenuOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeMenu();
        }}
      >
        <div className="tl-mobile-menu__sheet">
          <div className="tl-mobile-menu__top">
            <span id="tl-mobile-title" className="tl-mobile-menu__brand">
              <BrandMark />
            </span>
            <button type="button" className="tl-icon-button" aria-label="关闭导航菜单" onClick={closeMenu}>
              <X size={20} aria-hidden="true" />
            </button>
          </div>

          <button type="button" className="tl-mobile-search" onClick={openSearchFromMenu}>
            <Search size={18} aria-hidden="true" />
            <span>搜索作品、物种、地点与摄影师</span>
            <kbd>{shortcutLabel}</kbd>
          </button>

          <nav className="tl-mobile-nav" aria-label="移动端主导航">
            <Link to="/" className="tl-mobile-nav__link" onClick={closeMenu}>
              <span className="tl-mobile-nav__index">01</span>
              <span className="tl-mobile-nav__label">首页</span>
              <span className="tl-mobile-nav__caption">Home</span>
            </Link>
            {PRIMARY_NAV.map((item, index) => (
              <Link
                key={item.to}
                to={item.to}
                className="tl-mobile-nav__link"
                onClick={closeMenu}
              >
                <span className="tl-mobile-nav__index">{String(index + 2).padStart(2, "0")}</span>
                <span className="tl-mobile-nav__label">{item.label}</span>
                <span className="tl-mobile-nav__caption">{item.caption}</span>
              </Link>
            ))}
            <Link to="/#about" className="tl-mobile-nav__link" onClick={closeMenu}>
              <span className="tl-mobile-nav__index">04</span>
              <span className="tl-mobile-nav__label">我们为何观看</span>
              <span className="tl-mobile-nav__caption">About</span>
            </Link>
            <Link to="/upload" className="tl-mobile-nav__link tl-mobile-nav__link--accent" onClick={closeMenu}>
              <span className="tl-mobile-nav__index">05</span>
              <span className="tl-mobile-nav__label">提交你的影像</span>
              <span className="tl-mobile-nav__caption">Contribute</span>
            </Link>
          </nav>

          <div className="tl-mobile-menu__foot">
            <div className="tl-mobile-menu__studio">
              <a href="/review" onClick={closeMenu}>
                审核队列
              </a>
              {me?.canAdmin && (
                <a href="/admin/featured" onClick={closeMenu}>
                  首页策展
                </a>
              )}
            </div>
            <DevIdentityInline />
            <p className="tl-mobile-menu__motto">大地无言，影像作证。</p>
          </div>
        </div>
      </dialog>

      {searchMounted && (
        <Suspense fallback={null}>
          <SearchDialog
            open={searchOpen}
            onClose={() => setSearchOpen(false)}
          />
        </Suspense>
      )}
    </>
  );
}
