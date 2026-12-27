import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowUpRight,
  Clock3,
  CornerDownLeft,
  Image as ImageIcon,
  Layers,
  LoaderCircle,
  MapPin,
  Search,
  Sparkles,
  UserRound,
  X,
} from "lucide-react";
import type { PhotoDTO } from "../../shared/types";
import { useArchive } from "../hooks/useArchive";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import { useScrollLock } from "../hooks/useScrollLock";
import {
  buildArchiveFacets,
  compareNewest,
  photoSearchHaystack,
  queryMatches,
  type ArchiveCollection,
  type ArchiveData,
} from "../lib/archive";
import { cx } from "../lib/format";
import { PlateImage } from "./PlateImage";

const HISTORY_KEY = "terra-lens:search-history";
const MAX_HISTORY = 6;

interface SearchItem {
  key: string;
  group: "作品" | "策展专题" | "生态索引";
  title: string;
  subtitle: string;
  meta?: string;
  href: string;
  kind: "photo" | "collection" | "index";
  indexKind?: "species" | "place" | "photographer";
  photo?: PhotoDTO;
  collection?: ArchiveCollection;
}

interface ResultGroup {
  title: string;
  caption: string;
  items: SearchItem[];
}

function readHistory(): string[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string").slice(0, MAX_HISTORY) : [];
  } catch {
    return [];
  }
}

function writeHistory(items: string[]): void {
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(items));
  } catch {
    // Private browsing can disable storage; history is a convenience only.
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function Highlight({ text, query }: { text: string; query: string }) {
  const terms = query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(escapeRegExp);
  if (terms.length === 0) return <>{text}</>;
  const parts = text.split(new RegExp(`(${terms.join("|")})`, "gi"));
  const normalized = terms.map((term) => term.toLowerCase());
  return (
    <>
      {parts.map((part, index) =>
        normalized.includes(part.toLowerCase()) ? <mark key={`${part}-${index}`}>{part}</mark> : part,
      )}
    </>
  );
}

function collectionHaystack(collection: ArchiveCollection): string {
  return [
    collection.title,
    collection.theme,
    collection.description,
    collection.photographer.displayName,
  ]
    .join(" ")
    .toLowerCase();
}

function buildResults(data: ArchiveData | null, rawQuery: string): ResultGroup[] {
  const query = rawQuery.trim();
  if (!data || !query) return [];
  const facets = buildArchiveFacets(data);
  const photoItems: SearchItem[] = data.photos
    .filter((photo) => queryMatches(photoSearchHaystack(photo), query))
    .sort(compareNewest)
    .slice(0, 7)
    .map((photo) => ({
      key: `photo-${photo.id}`,
      group: "作品",
      title: photo.title,
      subtitle: `${photo.speciesName} · 摄影 ${photo.photographer.displayName}`,
      meta: photo.location,
      href: `/photos/${photo.id}`,
      kind: "photo",
      photo,
    }));

  const collectionItems: SearchItem[] = data.collections
    .filter((collection) => queryMatches(collectionHaystack(collection), query))
    .slice(0, 4)
    .map((collection) => ({
      key: `collection-${collection.id}`,
      group: "策展专题",
      title: collection.title,
      subtitle: `${collection.theme} · ${collection.photoCount} 帧 · 摄影 ${collection.photographer.displayName}`,
      href: `/collections/${collection.slug}`,
      kind: "collection",
      collection,
    }));

  // Index shortcuts are generated from the same public photos on display.
  const indexItems: SearchItem[] = [];
  facets.species
    .filter((option) => queryMatches(option.label.toLowerCase(), query))
    .slice(0, 3)
    .forEach((option) =>
      indexItems.push({
        key: `species-${option.value}`,
        group: "生态索引",
        title: option.label,
        subtitle: `物种索引 · ${option.count} 帧影像`,
        href: `/explore?species=${encodeURIComponent(option.value)}`,
        kind: "index",
        indexKind: "species",
      }),
    );
  facets.places
    .filter((option) => queryMatches(option.label.toLowerCase(), query))
    .slice(0, 3)
    .forEach((option) =>
      indexItems.push({
        key: `place-${option.value}`,
        group: "生态索引",
        title: option.label,
        subtitle: `拍摄地索引 · ${option.count} 帧影像`,
        href: `/explore?place=${encodeURIComponent(option.value)}`,
        kind: "index",
        indexKind: "place",
      }),
    );
  facets.photographers
    .filter((option) => queryMatches(option.label.toLowerCase(), query))
    .slice(0, 3)
    .forEach((option) =>
      indexItems.push({
        key: `photographer-${option.value}`,
        group: "生态索引",
        title: option.label,
        subtitle: `摄影师索引 · ${option.count} 帧影像`,
        href: `/explore?photographer=${encodeURIComponent(option.value)}`,
        kind: "index",
        indexKind: "photographer",
      }),
    );

  const groups: ResultGroup[] = [];
  if (photoItems.length) groups.push({ title: "摄影作品", caption: "Photographs", items: photoItems });
  if (collectionItems.length) groups.push({ title: "策展专题", caption: "Exhibitions", items: collectionItems });
  if (indexItems.length) groups.push({ title: "生态索引", caption: "Field index", items: indexItems });
  return groups;
}

interface SearchDialogProps {
  open: boolean;
  onRequestOpen: () => void;
  onClose: () => void;
}

export function SearchDialog({ open, onRequestOpen, onClose }: SearchDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { data, loading, error, reload } = useArchive();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [history, setHistory] = useState<string[]>(() => readHistory());
  const [activeIndex, setActiveIndex] = useState(0);
  const debouncedQuery = useDebouncedValue(query, 150);

  useScrollLock(open);

  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (open) onClose();
        else onRequestOpen();
      }
    };
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, [open, onClose, onRequestOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) dialog.showModal();
      setQuery("");
      setActiveIndex(0);
      setHistory(readHistory());
      const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
      return () => window.clearTimeout(timer);
    }
    if (dialog.open) dialog.close();
  }, [open]);

  const groups = useMemo(() => buildResults(data, debouncedQuery), [data, debouncedQuery]);
  const flatItems = useMemo(() => groups.flatMap((group) => group.items), [groups]);
  const isDebouncing = query.trim() !== debouncedQuery.trim();
  const facets = useMemo(() => (data ? buildArchiveFacets(data) : null), [data]);

  useEffect(() => {
    setActiveIndex(0);
  }, [debouncedQuery]);

  useEffect(() => {
    if (!open || flatItems.length === 0) return;
    const safeIndex = Math.min(activeIndex, flatItems.length - 1);
    const option = document.getElementById(`search-option-${listId}-${safeIndex}`);
    option?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, flatItems, listId, open]);

  const remember = (value: string) => {
    const nextQuery = value.trim();
    if (!nextQuery) return history;
    const next = [nextQuery, ...history.filter((item) => item !== nextQuery)].slice(0, MAX_HISTORY);
    writeHistory(next);
    setHistory(next);
    return next;
  };

  const choose = (item: SearchItem) => {
    remember(query);
    onClose();
    navigate(item.href);
  };

  const submitQuery = () => {
    if (isDebouncing) return;
    if (flatItems.length > 0) {
      choose(flatItems[Math.min(activeIndex, flatItems.length - 1)]);
    } else if (history[0] !== query.trim() && query.trim()) {
      remember(query);
    }
  };

  const onInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (flatItems.length) setActiveIndex((index) => (index + 1) % flatItems.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (flatItems.length) setActiveIndex((index) => (index - 1 + flatItems.length) % flatItems.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      submitQuery();
    } else if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    }
  };

  let runningIndex = -1;
  const hasQuery = query.trim().length > 0;
  const activeId = flatItems[activeIndex] ? `search-option-${listId}-${activeIndex}` : undefined;

  return (
    <dialog
      ref={dialogRef}
      className="tl-search"
      aria-label="全站搜索"
      onClose={() => {
        if (open) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="search-panel">
        <div className="search-panel__top">
          <Search size={20} aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            className="search-panel__input"
            placeholder="搜索作品、物种、地点或摄影师…"
            aria-label="搜索作品、物种、地点或摄影师"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={activeId}
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onInputKeyDown}
          />
          {query && (
            <button
              type="button"
              className="search-panel__clear"
              aria-label="清除搜索内容"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
          <button type="button" className="search-panel__close" onClick={onClose} aria-label="关闭搜索">
            <kbd>Esc</kbd>
          </button>
        </div>

        <p className="sr-only" role="status" aria-live="polite">
          {isDebouncing || loading
            ? "正在搜索公开影像档案…"
            : hasQuery
              ? `找到 ${flatItems.length} 个结果`
              : "输入关键词开始搜索，或使用下方快捷索引"}
        </p>

        <div className="search-panel__body" ref={listRef}>
          {!hasQuery ? (
            <div className="search-empty">
              {history.length > 0 && (
                <section className="search-suggest" aria-labelledby="search-history-title">
                  <div className="search-suggest__head">
                    <h2 id="search-history-title">
                      <Clock3 size={15} aria-hidden="true" /> 最近搜索
                    </h2>
                    <button
                      type="button"
                      className="search-suggest__clear"
                      onClick={() => {
                        writeHistory([]);
                        setHistory([]);
                      }}
                    >
                      清除记录
                    </button>
                  </div>
                  <div className="search-chips">
                    {history.map((item) => (
                      <button
                        key={item}
                        type="button"
                        className="search-chip"
                        onClick={() => {
                          setQuery(item);
                          inputRef.current?.focus();
                        }}
                      >
                        <Clock3 size={13} aria-hidden="true" />
                        {item}
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {loading && !data ? (
                <div className="search-state" role="status">
                  <LoaderCircle size={22} className="spin" aria-hidden="true" />
                  正在打开公开影像档案…
                </div>
              ) : error && !data ? (
                <div className="search-state search-state--error" role="alert">
                  <p>公开影像档案暂时无法载入。</p>
                  <button type="button" className="tl-inline-btn" onClick={reload}>
                    重新载入
                  </button>
                </div>
              ) : facets ? (
                <div className="search-suggest-grid">
                  <section className="search-suggest" aria-labelledby="search-species-title">
                    <h2 id="search-species-title">
                      <Sparkles size={15} aria-hidden="true" /> 从物种开始
                    </h2>
                    <ul className="search-index-list">
                      {facets.species.slice(0, 5).map((option) => (
                        <li key={option.value}>
                          <button type="button" onClick={() => setQuery(option.label)}>
                            <span>{option.label}</span>
                            <small>{option.count} 帧</small>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                  <section className="search-suggest" aria-labelledby="search-place-title">
                    <h2 id="search-place-title">
                      <MapPin size={15} aria-hidden="true" /> 沿着地点寻找
                    </h2>
                    <ul className="search-index-list">
                      {facets.places.slice(0, 5).map((option) => (
                        <li key={option.value}>
                          <button type="button" onClick={() => setQuery(option.label)}>
                            <span>{option.label}</span>
                            <small>{option.count} 帧</small>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                </div>
              ) : null}
            </div>
          ) : loading && !data ? (
            <div className="search-state" role="status">
              <LoaderCircle size={22} className="spin" aria-hidden="true" />
              正在载入公开影像档案…
            </div>
          ) : error && !data ? (
            <div className="search-state search-state--error" role="alert">
              <p>公开影像档案暂时无法载入，搜索暂不可用。</p>
              <button type="button" className="tl-inline-btn" onClick={reload}>
                重新载入
              </button>
            </div>
          ) : isDebouncing ? (
            <div className="search-state" role="status">
              <LoaderCircle size={20} className="spin" aria-hidden="true" />
              正在匹配公开档案…
            </div>
          ) : flatItems.length === 0 ? (
            <div className="search-state search-state--empty">
              <span className="search-state__icon" aria-hidden="true">
                <Search size={22} />
              </span>
              <h2>没有找到与“{debouncedQuery.trim()}”匹配的公开影像</h2>
              <p>可以尝试更短的物种名、地点，或摄影师姓名。搜索只覆盖已审核发布的公开内容。</p>
              <div className="search-chips">
                {facets?.species.slice(0, 3).map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className="search-chip"
                    onClick={() => setQuery(option.label)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div id={listId} role="listbox" aria-label="搜索结果">
              {groups.map((group) => (
                <div
                  key={group.title}
                  className="search-group"
                  role="group"
                  aria-label={group.title}
                >
                  <div className="search-group__head">
                    <h2>{group.title}</h2>
                    <span>{group.caption}</span>
                  </div>
                  {group.items.map((item) => {
                    runningIndex += 1;
                    const optionIndex = runningIndex;
                    const selected = optionIndex === activeIndex;
                    return (
                      <button
                        key={item.key}
                        id={`search-option-${listId}-${optionIndex}`}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        className={cx("search-result", selected && "is-active")}
                        onMouseMove={() => {
                          if (activeIndex !== optionIndex) setActiveIndex(optionIndex);
                        }}
                        onClick={() => choose(item)}
                      >
                        {item.photo ? (
                          <span className="search-result__thumb" aria-hidden="true">
                            <PlateImage
                              images={item.photo.images}
                              alt=""
                              sizes="56px"
                              imgClassName="search-result__img"
                              allowRetry={false}
                            />
                          </span>
                        ) : item.collection ? (
                          <span className="search-result__thumb" aria-hidden="true">
                            <PlateImage
                              images={item.collection.images}
                              alt=""
                              sizes="56px"
                              imgClassName="search-result__img"
                              allowRetry={false}
                            />
                          </span>
                        ) : (
                          <span className="search-result__icon" aria-hidden="true">
                            {item.indexKind === "species" ? (
                              <Sparkles size={18} />
                            ) : item.indexKind === "place" ? (
                              <MapPin size={18} />
                            ) : (
                              <UserRound size={18} />
                            )}
                          </span>
                        )}
                        <span className="search-result__copy">
                          <span className="search-result__title">
                            <Highlight text={item.title} query={debouncedQuery} />
                          </span>
                          <span className="search-result__sub">
                            <Highlight text={item.subtitle} query={debouncedQuery} />
                          </span>
                          {item.meta && (
                            <span className="search-result__meta">
                              <Highlight text={item.meta} query={debouncedQuery} />
                            </span>
                          )}
                        </span>
                        <span className="search-result__kind" aria-hidden="true">
                          {item.kind === "photo" ? (
                            <ImageIcon size={14} />
                          ) : item.kind === "collection" ? (
                            <Layers size={14} />
                          ) : null}
                          <ArrowUpRight size={15} />
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
          {error && data && (
            <div className="search-inline-warning" role="status">
              正在展示最近一次载入的公开档案（刷新失败，可稍后重试）。
              <button type="button" className="tl-inline-btn" onClick={reload}>
                重试
              </button>
            </div>
          )}
        </div>

        <footer className="search-panel__foot">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> 选择
          </span>
          <span>
            <CornerDownLeft size={13} aria-hidden="true" /> 打开
          </span>
          <span>
            <kbd>Esc</kbd> 关闭
          </span>
          <span className="search-panel__scope">仅搜索已通过审核的公开影像</span>
        </footer>
      </div>
    </dialog>
  );
}
