import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowDown, Compass, RotateCcw, SlidersHorizontal } from "lucide-react";
import {
  buildArchiveFacets,
  queryPhotos,
  type ArchiveQuery,
  type ArchiveSort,
} from "../lib/archive";
import { useArchive } from "../hooks/useArchive";
import { usePageTitle } from "../hooks/usePageTitle";
import { ExploreFilters, SORT_OPTIONS } from "../components/ExploreFilters";
import { Lightbox } from "../components/Lightbox";
import { PhotoCard } from "../components/PhotoCard";
import { cx, pad2 } from "../lib/format";

const PAGE_SIZE = 12;
const SORTS = new Set(SORT_OPTIONS.map((option) => option.value));

function parseQuery(params: URLSearchParams): ArchiveQuery {
  const sort = params.get("sort") as ArchiveSort | null;
  return {
    query: params.get("q") ?? "",
    species: params.get("species") ?? "",
    place: params.get("place") ?? "",
    photographer: params.get("photographer") ?? "",
    collection: params.get("collection") ?? "",
    featuredOnly: params.get("featured") === "1",
    sort: sort && SORTS.has(sort) ? sort : "newest",
  };
}

export function ExplorePage() {
  usePageTitle(
    "探索影像",
    "在 Terra Lens 公开影像档案中按物种、拍摄地、摄影师、作品集与时间浏览生态摄影作品。",
  );
  const [searchParams, setSearchParams] = useSearchParams();
  const { data, loading, refreshing, error, reload } = useArchive();
  const query = useMemo(() => parseQuery(searchParams), [searchParams]);
  const [queryInput, setQueryInput] = useState(() => query.query);
  // The last ?q= value written by the input itself. URL updates we authored
  // must never echo back and overwrite characters typed while the timer ran.
  const lastPushedQueryRef = useRef(query.query);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const queryKey = searchParams.toString();

  // External changes (back/forward, chips, reset) sync into the field; our own
  // debounced URL writes are ignored so they cannot clobber new keystrokes.
  useEffect(() => {
    if (query.query === lastPushedQueryRef.current) return;
    lastPushedQueryRef.current = query.query;
    setQueryInput(query.query);
  }, [query.query]);

  // All filtering happens on the real archive snapshot, so there are no
  // per-keystroke requests to race. URL changes are replace-only while typing.
  useEffect(() => {
    const trimmed = queryInput.trim();
    if (trimmed === query.query.trim()) return;
    const timer = window.setTimeout(() => {
      lastPushedQueryRef.current = trimmed;
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (trimmed) next.set("q", trimmed);
          else next.delete("q");
          return next;
        },
        { replace: true },
      );
    }, 200);
    return () => window.clearTimeout(timer);
  }, [queryInput, query.query, setSearchParams]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
    setLightboxIndex(null);
  }, [queryKey]);

  const onChange = useCallback(
    (patch: Partial<ArchiveQuery>) => {
      if (patch.query !== undefined) {
        setQueryInput(patch.query);
        lastPushedQueryRef.current = patch.query.trim();
      }
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (patch.query !== undefined) {
            const trimmed = patch.query.trim();
            if (trimmed) next.set("q", trimmed);
            else next.delete("q");
          }
          if (patch.species !== undefined) {
            if (patch.species) next.set("species", patch.species);
            else next.delete("species");
          }
          if (patch.place !== undefined) {
            if (patch.place) next.set("place", patch.place);
            else next.delete("place");
          }
          if (patch.photographer !== undefined) {
            if (patch.photographer) next.set("photographer", patch.photographer);
            else next.delete("photographer");
          }
          if (patch.collection !== undefined) {
            if (patch.collection) next.set("collection", patch.collection);
            else next.delete("collection");
          }
          if (patch.featuredOnly !== undefined) {
            if (patch.featuredOnly) next.set("featured", "1");
            else next.delete("featured");
          }
          if (patch.sort !== undefined) {
            if (patch.sort !== "newest") next.set("sort", patch.sort);
            else next.delete("sort");
          }
          return next;
        },
        { replace: false },
      );
    },
    [setSearchParams],
  );

  const onReset = useCallback(() => {
    setQueryInput("");
    lastPushedQueryRef.current = "";
    setSearchParams(new URLSearchParams(), { replace: false });
  }, [setSearchParams]);

  const facets = useMemo(() => (data ? buildArchiveFacets(data) : null), [data]);
  const results = useMemo(() => (data ? queryPhotos(data, query) : []), [data, query]);
  const visible = results.slice(0, visibleCount);
  const hasFilters =
    Boolean(query.query.trim()) ||
    Boolean(query.species || query.place || query.photographer || query.collection || query.featuredOnly);
  const activeSortLabel = SORT_OPTIONS.find((option) => option.value === query.sort)?.label ?? "最新入档";

  return (
    <div className="explore-page">
      <header className="explore-head">
        <div className="container explore-head__inner">
          <div className="explore-head__main">
            <p className="tl-eyebrow">
              <span className="tl-eyebrow__rule" aria-hidden="true" />
              The Living Archive · 探索影像
            </p>
            <h1 className="explore-head__title">
              在野地之间，
              <br />
              <em>翻阅生命。</em>
            </h1>
          </div>
          <div className="explore-head__aside">
            <p>
              这里收录了所有通过人工审核的生态影像。沿着物种、地点、摄影师或一场策展专题，按自己的方式进入。照片保留原始宽高比，档案信息只呈现真实记录下来的内容。
            </p>
            <dl className="explore-head__stats" aria-label="公开档案概览">
              <div>
                <dt>公开影像</dt>
                <dd>{data ? pad2(data.photos.length) : "—"}</dd>
              </div>
              <div>
                <dt>公开专题</dt>
                <dd>{data ? pad2(data.collections.length) : "—"}</dd>
              </div>
              <div>
                <dt>物种索引</dt>
                <dd>{facets ? pad2(facets.species.length) : "—"}</dd>
              </div>
              <div>
                <dt>摄影师</dt>
                <dd>{facets ? pad2(facets.photographers.length) : "—"}</dd>
              </div>
            </dl>
          </div>
        </div>
      </header>

      <div className="container explore-container">
        <ExploreFilters
          query={query}
          queryInput={queryInput}
          onQueryInput={setQueryInput}
          onChange={onChange}
          onReset={onReset}
          facets={facets}
          total={data?.photos.length ?? 0}
          matched={results.length}
          refreshing={refreshing}
          loading={loading}
        />

        {error && data && (
          <div className="tl-notice tl-notice--warning" role="status">
            正在展示上一次成功载入的公开档案；最新数据刷新失败。
            <button type="button" className="tl-inline-btn" onClick={reload}>
              重新载入
            </button>
          </div>
        )}

        {!data && loading ? (
          <>
            <div className="explore-grid-head" role="status" aria-live="polite">
              <span className="tl-eyebrow">正在读取公开档案…</span>
            </div>
            <div className="explore-masonry explore-masonry--skeleton" aria-hidden="true">
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((item) => (
                <div
                  key={item}
                  className={cx("tl-skeleton", "explore-skeleton", item % 3 === 1 ? "is-tall" : item % 3 === 2 ? "is-square" : "is-wide")}
                />
              ))}
            </div>
          </>
        ) : !data && error ? (
          <div className="explore-state" role="alert">
            <span className="explore-state__icon" aria-hidden="true">
              <Compass size={26} />
            </span>
            <h2>公开影像档案暂时无法打开</h2>
            <p>{error.message || "网络连接可能中断，或者服务正在重新部署。"}</p>
            <button type="button" className="btn btn--amber btn--small" onClick={reload}>
              <RotateCcw size={15} aria-hidden="true" /> 重新载入档案
            </button>
          </div>
        ) : results.length === 0 ? (
          <div className="explore-state">
            <span className="explore-state__icon" aria-hidden="true">
              {hasFilters ? <SlidersHorizontal size={25} /> : <Compass size={25} />}
            </span>
            <h2>{hasFilters ? "没有符合当前条件的影像" : "公开档案里还没有影像"}</h2>
            <p>
              {hasFilters
                ? "尝试移除一个条件，或换用更短的物种名、地点与摄影师姓名。当前筛选只针对已通过审核并公开的作品。"
                : "第一张影像通过人工审核后，会出现在这里。你也可以先提交一张真实的野外记录。"}
            </p>
            {hasFilters ? (
              <button type="button" className="btn btn--amber btn--small" onClick={onReset}>
                清空全部筛选
              </button>
            ) : (
              <a href="/upload" className="btn btn--amber btn--small">
                提交一张影像
              </a>
            )}
          </div>
        ) : (
          <>
            <div className="explore-grid-head">
              <p className="explore-grid-head__sort">
                <span className="tl-eyebrow">Gallery</span>
                <span>按「{activeSortLabel}」排列</span>
              </p>
              <p className="explore-grid-head__shown" role="status" aria-live="polite">
                已展示 <strong>{visible.length}</strong> / {results.length} 帧
                {refreshing && <span className="tl-status-note"> · 正在更新档案</span>}
              </p>
            </div>

            <div className="explore-masonry" aria-label="探索影像画廊">
              {visible.map((photo, index) => (
                <PhotoCard
                  key={photo.id}
                  photo={photo}
                  onZoom={() => setLightboxIndex(index)}
                  priority={index < 4}
                />
              ))}
            </div>

            {visible.length < results.length && (
              <div className="explore-more">
                <button
                  type="button"
                  className="explore-more__btn"
                  onClick={() => setVisibleCount((value) => value + PAGE_SIZE)}
                >
                  <span>展开更多影像</span>
                  <span className="explore-more__count">
                    还有 {results.length - visible.length} 帧
                    <ArrowDown size={16} aria-hidden="true" />
                  </span>
                </button>
              </div>
            )}
            <div className="sr-only" role="status" aria-live="polite">
              已展示 {visible.length} 帧，共 {results.length} 帧符合条件。
            </div>
          </>
        )}
      </div>

      <Lightbox photos={visible} index={lightboxIndex} onClose={() => setLightboxIndex(null)} />
    </div>
  );
}
