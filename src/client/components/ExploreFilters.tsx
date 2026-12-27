import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ArrowUpDown,
  Camera,
  Check,
  Layers,
  MapPin,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  UserRound,
  X,
} from "lucide-react";
import { useScrollLock } from "../hooks/useScrollLock";
import type { ArchiveFacets, ArchiveQuery, ArchiveSort } from "../lib/archive";
import { cx } from "../lib/format";

export const SORT_OPTIONS: Array<{ value: ArchiveSort; label: string }> = [
  { value: "newest", label: "最新入档" },
  { value: "featured", label: "首页精选优先" },
  { value: "shot-desc", label: "拍摄时间：新 → 旧" },
  { value: "shot-asc", label: "拍摄时间：旧 → 新" },
  { value: "title", label: "标题 A–Z" },
];

interface ExploreFiltersProps {
  query: ArchiveQuery;
  queryInput: string;
  onQueryInput: (value: string) => void;
  onChange: (patch: Partial<ArchiveQuery>) => void;
  onReset: () => void;
  facets: ArchiveFacets | null;
  total: number;
  matched: number;
  refreshing: boolean;
  loading: boolean;
}

interface Chip {
  key: string;
  label: string;
  onRemove: () => void;
}

function labelFor(options: Array<{ value: string; label: string }> | undefined, value: string): string {
  return options?.find((option) => option.value === value)?.label ?? value;
}

export function ExploreFilters({
  query,
  queryInput,
  onQueryInput,
  onChange,
  onReset,
  facets,
  total,
  matched,
  refreshing,
  loading,
}: ExploreFiltersProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerRef = useRef<HTMLDialogElement>(null);
  const drawerTitleId = useId();
  useScrollLock(drawerOpen);

  useEffect(() => {
    const dialog = drawerRef.current;
    if (!dialog) return;
    if (drawerOpen) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [drawerOpen]);

  const activeCount =
    (query.query.trim() ? 1 : 0) +
    (query.species ? 1 : 0) +
    (query.place ? 1 : 0) +
    (query.photographer ? 1 : 0) +
    (query.collection ? 1 : 0) +
    (query.featuredOnly ? 1 : 0);

  const chips = useMemo<Chip[]>(() => {
    const output: Chip[] = [];
    if (query.query.trim()) {
      output.push({ key: "query", label: `关键词：${query.query.trim()}`, onRemove: () => onChange({ query: "" }) });
    }
    if (query.species) {
      output.push({
        key: "species",
        label: `物种：${query.species}`,
        onRemove: () => onChange({ species: "" }),
      });
    }
    if (query.place) {
      output.push({ key: "place", label: `地点：${query.place}`, onRemove: () => onChange({ place: "" }) });
    }
    if (query.photographer) {
      output.push({
        key: "photographer",
        label: `摄影师：${labelFor(facets?.photographers, query.photographer)}`,
        onRemove: () => onChange({ photographer: "" }),
      });
    }
    if (query.collection) {
      output.push({
        key: "collection",
        label: `作品集：${labelFor(facets?.collections, query.collection)}`,
        onRemove: () => onChange({ collection: "" }),
      });
    }
    if (query.featuredOnly) {
      output.push({ key: "featured", label: "仅首页精选作品集", onRemove: () => onChange({ featuredOnly: false }) });
    }
    return output;
  }, [facets?.collections, facets?.photographers, onChange, query]);

  const fields = (
    <>
      <label className="filter-field">
        <span className="filter-field__label">
          <Layers size={13} aria-hidden="true" /> 作品集
        </span>
        <select value={query.collection} onChange={(event) => onChange({ collection: event.target.value })}>
          <option value="">全部作品集</option>
          {facets?.collections.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}（{option.count}）
            </option>
          ))}
        </select>
      </label>
      <label className="filter-field">
        <span className="filter-field__label">
          <UserRound size={13} aria-hidden="true" /> 摄影师
        </span>
        <select value={query.photographer} onChange={(event) => onChange({ photographer: event.target.value })}>
          <option value="">全部摄影师</option>
          {facets?.photographers.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}（{option.count}）
            </option>
          ))}
        </select>
      </label>
      <label className="filter-field">
        <span className="filter-field__label">
          <Sparkles size={13} aria-hidden="true" /> 物种
        </span>
        <select value={query.species} onChange={(event) => onChange({ species: event.target.value })}>
          <option value="">全部物种</option>
          {facets?.species.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}（{option.count}）
            </option>
          ))}
        </select>
      </label>
      <label className="filter-field">
        <span className="filter-field__label">
          <MapPin size={13} aria-hidden="true" /> 拍摄地
        </span>
        <select value={query.place} onChange={(event) => onChange({ place: event.target.value })}>
          <option value="">全部地点</option>
          {facets?.places.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}（{option.count}）
            </option>
          ))}
        </select>
      </label>
    </>
  );

  return (
    <>
      <section className="explore-filters" aria-label="筛选与排序公开影像">
        <div className="explore-filters__row">
          <div className="filter-search">
            <Search size={17} aria-hidden="true" />
            <label htmlFor="explore-search" className="sr-only">
              按标题、物种、地点或摄影师搜索公开影像
            </label>
            <input
              id="explore-search"
              type="search"
              value={queryInput}
              onChange={(event) => onQueryInput(event.target.value)}
              placeholder="检索标题、物种、地点、摄影师…"
              autoComplete="off"
              spellCheck={false}
            />
            {queryInput && (
              <button
                type="button"
                className="filter-search__clear"
                aria-label="清除关键词"
                onClick={() => {
                  onQueryInput("");
                  onChange({ query: "" });
                }}
              >
                <X size={15} aria-hidden="true" />
              </button>
            )}
          </div>

          <button
            type="button"
            className="filter-drawer-trigger"
            aria-haspopup="dialog"
            onClick={() => setDrawerOpen(true)}
          >
            <SlidersHorizontal size={16} aria-hidden="true" />
            筛选
            {activeCount > 0 && <span className="filter-drawer-trigger__count">{activeCount}</span>}
          </button>

          <div className="explore-filters__fields">{fields}</div>

          <button
            type="button"
            className={cx("filter-featured-toggle", query.featuredOnly && "is-active")}
            aria-pressed={query.featuredOnly}
            onClick={() => onChange({ featuredOnly: !query.featuredOnly })}
          >
            {query.featuredOnly ? <Check size={14} aria-hidden="true" /> : <Star size={14} aria-hidden="true" />}
            仅首页精选
          </button>

          <label className="filter-sort">
            <ArrowUpDown size={14} aria-hidden="true" />
            <span className="sr-only">排序方式</span>
            <select
              value={query.sort}
              onChange={(event) => onChange({ sort: event.target.value as ArchiveSort })}
              aria-label="排序方式"
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="explore-filters__meta">
          <p className="explore-filters__count" role="status" aria-live="polite" aria-atomic="true">
            {loading && !facets ? (
              "正在读取公开影像档案…"
            ) : refreshing ? (
              <>
                正在更新档案… <strong>{matched}</strong> 帧仍可浏览
              </>
            ) : (
              <>
                显示 <strong>{matched}</strong> <span>/ {total} 帧公开影像</span>
              </>
            )}
          </p>
          {chips.length > 0 && (
            <div className="filter-chips" aria-label="已选筛选条件">
              {chips.map((chip) => (
                <button key={chip.key} type="button" className="filter-chip" onClick={chip.onRemove}>
                  {chip.label}
                  <X size={12} aria-hidden="true" />
                  <span className="sr-only">，移除此条件</span>
                </button>
              ))}
              <button type="button" className="filter-clear" onClick={onReset}>
                清空全部
              </button>
            </div>
          )}
        </div>
      </section>

      <dialog
        ref={drawerRef}
        className="filter-drawer"
        aria-labelledby={drawerTitleId}
        onClose={() => setDrawerOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setDrawerOpen(false);
        }}
      >
        <div className="filter-drawer__sheet">
          <div className="filter-drawer__handle" aria-hidden="true" />
          <header className="filter-drawer__head">
            <div>
              <p className="tl-eyebrow">
                <Camera size={13} aria-hidden="true" /> 影像检索
              </p>
              <h2 id={drawerTitleId}>筛选公开档案</h2>
            </div>
            <button
              type="button"
              className="tl-icon-button"
              aria-label="关闭筛选抽屉"
              onClick={() => setDrawerOpen(false)}
            >
              <X size={19} aria-hidden="true" />
            </button>
          </header>
          <div className="filter-drawer__body">
            <div className="filter-drawer__fields">{fields}</div>
            <label className="filter-field">
              <span className="filter-field__label">
                <ArrowUpDown size={13} aria-hidden="true" /> 排序
              </span>
              <select
                value={query.sort}
                onChange={(event) => onChange({ sort: event.target.value as ArchiveSort })}
                aria-label="排序方式"
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className={cx("filter-featured-toggle filter-featured-toggle--wide", query.featuredOnly && "is-active")}
              aria-pressed={query.featuredOnly}
              onClick={() => onChange({ featuredOnly: !query.featuredOnly })}
            >
              {query.featuredOnly ? <Check size={15} aria-hidden="true" /> : <Star size={15} aria-hidden="true" />}
              仅显示首页精选作品集中的影像
            </button>
            {chips.length > 0 && (
              <div className="filter-chips filter-chips--drawer">
                {chips.map((chip) => (
                  <button key={chip.key} type="button" className="filter-chip" onClick={chip.onRemove}>
                    {chip.label}
                    <X size={12} aria-hidden="true" />
                    <span className="sr-only">，移除此条件</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <footer className="filter-drawer__foot">
            <button
              type="button"
              className="btn btn--quiet btn--small"
              onClick={() => {
                onReset();
                setDrawerOpen(false);
              }}
              disabled={activeCount === 0}
            >
              清空条件
            </button>
            <button type="button" className="btn btn--amber btn--small" onClick={() => setDrawerOpen(false)}>
              查看 {matched} 帧影像
            </button>
          </footer>
        </div>
      </dialog>
    </>
  );
}
