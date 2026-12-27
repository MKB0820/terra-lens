import { useEffect, useMemo } from "react";
import type { CSSProperties } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Compass,
  Leaf,
  MapPin,
  RotateCcw,
  Sparkles,
  UserRound,
} from "lucide-react";
import {
  buildArchiveFacets,
  compareNewest,
  pickHeroSlides,
} from "../lib/archive";
import { cx, pad2 } from "../lib/format";
import { useArchive } from "../hooks/useArchive";
import { usePageTitle } from "../hooks/usePageTitle";
import { HeroCarousel } from "../components/HeroCarousel";
import { PlateImage } from "../components/PlateImage";
import { RecentGallery } from "../components/RecentGallery";
import { Reveal } from "../components/Reveal";
import { WheelExhibitions } from "../components/WheelExhibitions";

/** Stagger order for the scroll-linked exhibition copy (read by public.css). */
function scrollOrder(order: number): CSSProperties {
  return { "--tl-scroll-i": order } as CSSProperties;
}

function HeroFallback({
  variant,
  onRetry,
}: {
  variant: "loading" | "error" | "empty";
  onRetry?: () => void;
}) {
  return (
    <section className={cx("hero", "hero--fallback", variant === "loading" && "is-loading")} aria-label="Terra Lens 生态影像档案">
      <div className="hero-fallback__wash" aria-hidden="true" />
      <div className="hero-fallback__contours" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((ring) => (
          <span key={ring} />
        ))}
      </div>
      <div className="hero-fallback container">
        <p className="hero__kicker">
          <span className="hero__kicker-line" aria-hidden="true" />
          Terra Lens · 生态影像档案
        </p>
        <h1 className="hero-fallback__title">
          {variant === "error" ? "本期展厅暂时熄灯。" : "大地无言，影像作证。"}
        </h1>
        <p className="hero-fallback__lede">
          {variant === "loading"
            ? "正在布置本期展厅，取回策展影像与野外记录…"
            : variant === "error"
              ? "公开影像档案暂时无法载入。请检查网络连接，或稍后重新进入展厅。"
              : "本期精选作品正在策展中。仍可进入探索画廊，翻阅已公开的全部生态影像。"}
        </p>
        {variant === "loading" ? (
          <div className="hero-fallback__skeleton" role="status" aria-label="正在载入本期展厅">
            <span />
            <span />
            <span />
          </div>
        ) : (
          <div className="hero-fallback__actions">
            {variant === "error" && onRetry && (
              <button type="button" className="hero__cta" onClick={onRetry}>
                <RotateCcw size={16} aria-hidden="true" /> 重新进入展厅
              </button>
            )}
            <Link to="/explore" className="hero__cta">
              探索公开影像 <ArrowUpRight size={17} aria-hidden="true" />
            </Link>
            <Link to="/collections" className="hero__secondary">
              翻阅策展专题 <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}

export function HomePage() {
  usePageTitle("");
  const location = useLocation();
  const { data, loading, error, refreshing, reload } = useArchive();

  const heroSlides = useMemo(() => (data ? pickHeroSlides(data) : []), [data]);
  const featured = data?.featuredCollections ?? [];
  const collections = data?.collections ?? [];
  const recent = useMemo(() => (data ? [...data.photos].sort(compareNewest).slice(0, 5) : []), [data]);
  const facets = useMemo(() => (data ? buildArchiveFacets(data) : null), [data]);

  // Smooth anchor arrival only when a hash is explicitly requested; normal scrolling stays native.
  useEffect(() => {
    const id = location.hash.replace(/^#/, "");
    if (!id) return;
    if (loading && !data) return;
    const timer = window.setTimeout(() => {
      const target = document.getElementById(id);
      if (target) {
        target.scrollIntoView({
          block: "start",
          behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        });
      }
    }, 120);
    return () => window.clearTimeout(timer);
  }, [location.hash, location.key, loading, data]);

  return (
    <div className="home">
      {!data && loading ? (
        <HeroFallback variant="loading" />
      ) : !data && error ? (
        <HeroFallback variant="error" onRetry={reload} />
      ) : heroSlides.length > 0 ? (
        <HeroCarousel slides={heroSlides} />
      ) : (
        <HeroFallback variant="empty" />
      )}

      {error && data && (
        <div className="tl-notice tl-notice--warning container" role="status">
          正在展示最近一次载入的公开档案（刷新失败）。
          <button type="button" className="tl-inline-btn" onClick={reload}>
            重试
          </button>
        </div>
      )}

      <section id="exhibitions" className="home-exhibitions" aria-labelledby="exhibitions-title">
        <div className="container">
          <header className="home-section-head">
            <div className="home-section-head__main">
              <p className="tl-eyebrow tl-scroll-text" style={scrollOrder(0)}>
                <span className="tl-eyebrow__rule" aria-hidden="true" />
                当前展览 · On view
              </p>
              <h2
                id="exhibitions-title"
                className="home-section-title home-section-title--scroll"
                aria-label="本期展览"
              >
                <span className="home-section-title__lead" aria-hidden="true">
                  {Array.from("本期").map((character, index) => (
                    <span key={index} className="tl-scroll-text tl-scroll-char" style={scrollOrder(index)}>
                      {character}
                    </span>
                  ))}
                </span>
                <em aria-hidden="true">
                  {Array.from("展览").map((character, index) => (
                    <span key={index} className="tl-scroll-text tl-scroll-char" style={scrollOrder(index + 2)}>
                      {character}
                    </span>
                  ))}
                </em>
              </h2>
            </div>
            <div className="home-section-head__aside">
              <p className="tl-scroll-text" style={scrollOrder(1)}>
                由策展团队从公开影像中选出的生态专题。每一场展览沿着一个主题，把不同的物种、地点与摄影师的凝视编排在一起。
              </p>
              <div className="home-section-head__links tl-scroll-text" style={scrollOrder(2)}>
                <Link to="/collections" className="tl-text-link">
                  全部策展专题 <ArrowUpRight size={15} aria-hidden="true" />
                </Link>
                {data?.partial && <span className="tl-status-note">部分索引暂未同步</span>}
              </div>
            </div>
          </header>

          {!data && loading ? (
            <div className="wheel-gallery wheel-gallery--loading" role="status" aria-label="正在载入策展专题">
              <div className="tl-skeleton wheel-gallery__skeleton" />
              <div className="wheel-gallery__loading-meta">
                <span className="tl-skeleton" />
                <span className="tl-skeleton" />
                <span className="tl-skeleton" />
              </div>
            </div>
          ) : featured.length > 0 ? (
            <WheelExhibitions collections={featured} />
          ) : (
            <div className="home-empty-inline">
              <Compass size={22} aria-hidden="true" />
              <div>
                <h3>本期尚未设置首页精选</h3>
                <p>管理员可以在策展台把已通过审核的作品集设为本期展览；全部公开专题仍可在专题档案中翻阅。</p>
              </div>
              <Link to="/collections" className="btn btn--outline btn--small">
                查看全部专题
              </Link>
            </div>
          )}
        </div>
      </section>

      <section id="recent" className="home-recent" aria-labelledby="recent-title">
        <div className="container">
          <header className="home-section-head home-section-head--compact">
            <div className="home-section-head__main">
              <p className="tl-eyebrow">
                <span className="tl-eyebrow__rule" aria-hidden="true" />
                最新入档 · Fresh from review
              </p>
              <h2 id="recent-title" className="home-section-title">
                新近<em>入档</em>
              </h2>
            </div>
            <div className="home-section-head__aside">
              <p>从最近通过人工审核的野外记录中取出的五帧。在卡片带内滚动鼠标或左右滑动，即可横向翻阅；它们保留了拍摄地点、物种名称与摄影师，也保留了被看见时的现场。</p>
              <div className="home-section-head__links">
                <Link to="/explore?sort=newest" className="tl-text-link">
                  进入探索画廊 <ArrowUpRight size={15} aria-hidden="true" />
                </Link>
              </div>
            </div>
          </header>

          {!data && loading ? (
            <div className="recent-gallery recent-gallery--loading" role="status" aria-label="正在载入最新入档影像">
              <div className="recent-gallery__viewport" aria-hidden="true">
                <div className="recent-gallery__track">
                  {[0, 1, 2, 3].map((item) => (
                    <div key={item} className="recent-card recent-card--skeleton">
                      <div className="tl-skeleton recent-card__frame" />
                      <div className="recent-card__body">
                        <span className="tl-skeleton recent-card__skeleton-line recent-card__skeleton-line--kicker" />
                        <span className="tl-skeleton recent-card__skeleton-line recent-card__skeleton-line--title" />
                        <span className="tl-skeleton recent-card__skeleton-line" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : recent.length > 0 ? (
            <RecentGallery photos={recent} />
          ) : (
            data && (
              <div className="home-empty-inline">
                <Leaf size={22} aria-hidden="true" />
                <div>
                  <h3>还没有通过审核的公开影像</h3>
                  <p>第一张影像通过审核后，会在这里与探索画廊中同时出现。</p>
                </div>
                <Link to="/upload" className="btn btn--amber btn--small">
                  提交第一张影像
                </Link>
              </div>
            )
          )}
        </div>
      </section>

      {facets && data && data.photos.length > 0 && (
        <section id="field-index" className="home-index" aria-labelledby="home-index-title">
          <div className="container">
            <header className="home-section-head home-section-head--compact">
              <div className="home-section-head__main">
                <p className="tl-eyebrow">
                  <span className="tl-eyebrow__rule" aria-hidden="true" />
                  按自然索引 · Field index
                </p>
                <h2 id="home-index-title" className="home-section-title">
                  从名字<em>进入</em>
                </h2>
              </div>
              <div className="home-section-head__aside">
                <p>
                  这些索引不是编辑撰写的百科，而是从当前 {data.photos.length} 帧公开影像的真实物种名、拍摄地与摄影师字段中整理出来的入口。选择一项，就能在探索画廊里看到对应的全部照片。
                </p>
              </div>
            </header>

            <div className="home-index__grid">
              <div className="home-index__col home-index__col--species">
                <h3 className="home-index__heading">
                  <Sparkles size={17} aria-hidden="true" />
                  物种 <span>Species</span>
                </h3>
                <ul className="home-index__list">
                  {facets.species.slice(0, 5).map((option) => (
                    <li key={option.value}>
                      <Link to={`/explore?species=${encodeURIComponent(option.value)}`}>
                        <span className="home-index__name">{option.label}</span>
                        <span className="home-index__count">{pad2(option.count)} 帧</span>
                        <ArrowUpRight size={15} aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="home-index__col home-index__col--places">
                <h3 className="home-index__heading">
                  <MapPin size={17} aria-hidden="true" />
                  拍摄地 <span>Habitats</span>
                </h3>
                <ul className="home-index__list">
                  {facets.places.slice(0, 5).map((option) => (
                    <li key={option.value}>
                      <Link to={`/explore?place=${encodeURIComponent(option.value)}`}>
                        <span className="home-index__name">{option.label}</span>
                        <span className="home-index__count">{pad2(option.count)} 帧</span>
                        <ArrowUpRight size={15} aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="home-index__col home-index__col--people">
                <h3 className="home-index__heading">
                  <UserRound size={17} aria-hidden="true" />
                  摄影师 <span>Photographers</span>
                </h3>
                <ul className="home-index__list">
                  {facets.photographers.slice(0, 5).map((option) => (
                    <li key={option.value}>
                      <Link to={`/explore?photographer=${encodeURIComponent(option.value)}`}>
                        <span className="home-index__name">{option.label}</span>
                        <span className="home-index__count">{pad2(option.count)} 帧</span>
                        <ArrowUpRight size={15} aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
                <Link to="/explore" state={{ reset: false }} className="home-index__all">
                  打开完整索引 <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="home-index__by-exhibition" aria-label="按策展专题索引">
              <span className="home-index__by-label">或按专题进入</span>
              {collections.map((collection) => (
                <Link
                  key={collection.id}
                  to={`/explore?collection=${encodeURIComponent(collection.id)}`}
                  className="home-index__theme-chip"
                >
                  {collection.title}
                  <small>{collection.photoCount}</small>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      <section id="about" className="home-about" aria-labelledby="about-title">
        <div className="container home-about__inner">
          <div className="home-about__lead">
            <p className="tl-eyebrow">
              <span className="tl-eyebrow__rule" aria-hidden="true" />
              Why we look · 观看之道
            </p>
            <h2 id="about-title" className="home-about__title">
              我们如何
              <br />
              <em>观看荒野</em>
            </h2>
            <p className="home-about__intro">
              生态摄影不是关于“拍到”，而是关于“看见”。看见一只鸟的迟疑，一片叶脉的秩序，也看见我们自己在自然中的位置。
            </p>
            <p className="home-about__sign">Terra Lens 编辑手记</p>
          </div>
          <div className="home-about__body">
            <Reveal>
              <blockquote className="home-about__quote">
                <span aria-hidden="true">“</span>
                好的自然影像，不是把荒野带到眼前，而是让人愿意为它放慢一点。
              </blockquote>
            </Reveal>
            <ol className="home-about__principles">
              <li>
                <span className="home-about__num">01</span>
                <div>
                  <h3>保持距离</h3>
                  <p>使用长焦与自然光，不靠近、不投喂、不用声音引诱。动物的安全永远比画面重要。</p>
                </div>
              </li>
              <li>
                <span className="home-about__num">02</span>
                <div>
                  <h3>如实记录</h3>
                  <p>只调整曝光与色彩，不合成不存在的场景。每张照片都保留拍摄信息与人工审核记录。</p>
                </div>
              </li>
              <li>
                <span className="home-about__num">03</span>
                <div>
                  <h3>回到现场</h3>
                  <p>把注意力留给栖息地本身：一片水位下降的湿地，比一张孤立的“大片”更值得被记住。</p>
                </div>
              </li>
            </ol>
          </div>
        </div>
      </section>

      <section className="home-invite" aria-labelledby="invite-title">
        <div className="home-invite__media" aria-hidden="true">
          {data && data.photos.length > 0 && (
            <PlateImage
              images={data.photos[Math.min(2, data.photos.length - 1)].images}
              alt=""
              sizes="100vw"
              imgClassName="home-invite__img"
            />
          )}
          <div className="home-invite__veil" />
        </div>
        <div className="container home-invite__inner">
          <p className="tl-eyebrow">
            <span className="tl-eyebrow__rule" aria-hidden="true" />
            Contribute a field note · 把看见的荒野带到这里
          </p>
          <h2 id="invite-title" className="home-invite__title">
            把你的镜头，
            <br />
            <em>借给荒野。</em>
          </h2>
          <p className="home-invite__copy">
            一次提交不需要专业器材。只要它来自真实的野外，并且你愿意把那一刻的物种、地点与现场交代清楚。每份记录都会经过人工审核，再进入公开档案。
          </p>
          <div className="home-invite__actions">
            <Link to="/upload" className="hero__cta">
              <span>提交你的影像</span>
              <ArrowUpRight size={17} aria-hidden="true" />
            </Link>
            <Link to="/upload" className="hero__secondary">
              查看提交须知 <ArrowDown size={15} aria-hidden="true" />
            </Link>
          </div>
          <p className="home-invite__note">人工审核后发布 · 原图经 Cloudflare Images 直传 · 不压缩、不公开待审内容</p>
        </div>
      </section>

      {refreshing && (
        <div className="tl-refresh-bar" role="status">
          正在同步最新公开档案…
        </div>
      )}
      <span className="sr-only" aria-live="polite">
        {data ? `公开档案已载入：${data.photos.length} 帧影像，${data.collections.length} 场策展专题。` : ""}
      </span>
    </div>
  );
}
