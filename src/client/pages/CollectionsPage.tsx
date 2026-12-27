import { Link } from "react-router-dom";
import { ArrowUpRight, Compass, Layers, RotateCcw } from "lucide-react";
import { usePageTitle } from "../hooks/usePageTitle";
import { useArchive } from "../hooks/useArchive";
import { PlateImage } from "../components/PlateImage";
import { pad2 } from "../lib/format";
import type { ArchiveCollection } from "../lib/archive";

function collectionCover(collection: ArchiveCollection) {
  return (
    collection.photos.find((photo) => photo.imageId === collection.coverImageId) ??
    collection.photos.find((photo) => (photo.width ?? 1) >= (photo.height ?? 1)) ??
    collection.photos[0] ??
    null
  );
}

function coverRatio(collection: ArchiveCollection): string {
  const photo = collectionCover(collection);
  return photo?.width && photo?.height ? `${photo.width} / ${photo.height}` : "3 / 2";
}

export function CollectionsPage() {
  usePageTitle(
    "策展专题",
    "翻阅 Terra Lens 的生态摄影策展专题：每一场展览围绕一个生态主题，由真实公开的影像与摄影师档案组成。",
  );
  const { data, loading, error, refreshing, reload } = useArchive();
  const collections = data?.collections ?? [];
  const lead = collections[0];
  const rest = collections.slice(1);

  return (
    <div className="collections-page">
      <header className="collections-head">
        <div className="container collections-head__inner">
          <div>
            <p className="tl-eyebrow">
              <span className="tl-eyebrow__rule" aria-hidden="true" />
              Exhibitions · 策展专题
            </p>
            <h1 className="collections-head__title">
              沿着主题，
              <br />
              <em>进入野地。</em>
            </h1>
          </div>
          <div className="collections-head__aside">
            <p>
              一场策展专题不是图片的集合，而是一条被编辑过的观看路径。沿着湿地、雨林、海岸或雪线，跟随摄影师的镜头，把一个生态切面看得更完整。
            </p>
            <dl className="collections-head__stats" aria-label="公开专题概览">
              <div>
                <dt>已发布专题</dt>
                <dd>{data ? pad2(collections.length) : "—"}</dd>
              </div>
              <div>
                <dt>首页正在展出</dt>
                <dd>{data ? pad2(collections.filter((item) => item.featured).length) : "—"}</dd>
              </div>
              <div>
                <dt>收录影像</dt>
                <dd>{data ? pad2(collections.reduce((sum, item) => sum + item.photos.length, 0)) : "—"}</dd>
              </div>
            </dl>
          </div>
        </div>
      </header>

      <div className="container collections-body">
        {error && data && (
          <div className="tl-notice tl-notice--warning" role="status">
            正在展示上一次成功载入的专题档案；最新数据刷新失败。
            <button type="button" className="tl-inline-btn" onClick={reload}>
              重新载入
            </button>
          </div>
        )}

        {!data && loading ? (
          <div className="collections-loading" role="status" aria-label="正在载入策展专题">
            <div className="tl-skeleton tl-skeleton--collection-lead" />
            <div className="collections-grid">
              {[0, 1, 2, 3].map((item) => (
                <div key={item} className="tl-skeleton tl-skeleton--collection-card" />
              ))}
            </div>
          </div>
        ) : !data && error ? (
          <div className="explore-state" role="alert">
            <span className="explore-state__icon" aria-hidden="true">
              <Compass size={26} />
            </span>
            <h2>策展专题暂时无法打开</h2>
            <p>{error.message || "网络连接可能中断，或者服务正在重新部署。"}</p>
            <button type="button" className="btn btn--amber btn--small" onClick={reload}>
              <RotateCcw size={15} aria-hidden="true" /> 重新载入
            </button>
          </div>
        ) : lead ? (
          <>
            <article className="collections-lead" aria-labelledby="collections-lead-title">
              <div className="collections-lead__media" style={{ aspectRatio: coverRatio(lead) }}>
                <PlateImage
                  images={lead.images}
                  alt={`${lead.title} 作品集封面，摄影 ${lead.photographer.displayName}`}
                  sizes="(max-width: 960px) 92vw, 54vw"
                  imgClassName="collections-lead__img"
                  loading="eager"
                  fetchPriority="high"
                />
                <Link
                  to={`/collections/${lead.slug}`}
                  className="collections-lead__hit"
                  aria-hidden="true"
                  tabIndex={-1}
                />
                {lead.featured && <span className="exhibition-card__badge collections-lead__badge">本期首展</span>}
              </div>
              <div className="collections-lead__body">
                <span className="collections-lead__no">{pad2(1)}</span>
                <p className="tl-eyebrow">{lead.theme}</p>
                <h2 id="collections-lead-title" className="collections-lead__title">
                  {lead.title}
                </h2>
                <p className="collections-lead__desc">{lead.description}</p>
                <dl className="collections-lead__facts">
                  <div>
                    <dt>摄影</dt>
                    <dd>{lead.photographer.displayName}</dd>
                  </div>
                  <div>
                    <dt>收录</dt>
                    <dd>{lead.photoCount} 帧</dd>
                  </div>
                  <div>
                    <dt>策展</dt>
                    <dd>{lead.featured ? "首页正在展出" : "公开专题档案"}</dd>
                  </div>
                </dl>
                <Link to={`/collections/${lead.slug}`} className="hero__cta collections-lead__cta">
                  <span>进入这场展览</span>
                  <ArrowUpRight size={17} aria-hidden="true" />
                </Link>
              </div>
            </article>

            {rest.length > 0 && (
              <section className="collections-rest" aria-labelledby="collections-rest-title">
                <div className="collections-rest__head">
                  <h2 id="collections-rest-title" className="collections-rest__title">
                    继续翻阅
                  </h2>
                  <span className="tl-eyebrow">
                    更多策展专题 <span aria-hidden="true">·</span> {pad2(rest.length)}
                  </span>
                </div>
                <div className="collections-grid">
                  {rest.map((collection, index) => (
                    <article key={collection.id} className="collection-card">
                      <div className="collection-card__media" style={{ aspectRatio: coverRatio(collection) }}>
                        <PlateImage
                          images={collection.images}
                          alt={`${collection.title} 作品集封面，摄影 ${collection.photographer.displayName}`}
                          sizes="(max-width: 760px) 92vw, 42vw"
                          imgClassName="collection-card__img"
                        />
                        <Link
                          to={`/collections/${collection.slug}`}
                          className="collection-card__hit"
                          aria-hidden="true"
                          tabIndex={-1}
                        />
                        <span className="collection-card__no" aria-hidden="true">
                          {pad2(index + 2)}
                        </span>
                      </div>
                      <div className="collection-card__body">
                        <div className="collection-card__meta">
                          <span>{collection.theme}</span>
                          {collection.featured ? (
                            <span className="collection-card__status">首页展出</span>
                          ) : (
                            <span className="collection-card__status collection-card__status--archive">专题档案</span>
                          )}
                        </div>
                        <h3 className="collection-card__title">
                          <Link to={`/collections/${collection.slug}`}>{collection.title}</Link>
                        </h3>
                        <p className="collection-card__desc">{collection.description}</p>
                        <div className="collection-card__foot">
                          <span>
                            摄影 {collection.photographer.displayName} · {collection.photoCount} 帧
                          </span>
                          <Link to={`/collections/${collection.slug}`} className="tl-text-link">
                            进入展览 <ArrowUpRight size={15} aria-hidden="true" />
                          </Link>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}
          </>
        ) : (
          <div className="explore-state">
            <span className="explore-state__icon" aria-hidden="true">
              <Layers size={26} />
            </span>
            <h2>还没有公开的策展专题</h2>
            <p>作品集通过审核后会出现在这里；管理员也可以在策展台新建并编排专题。</p>
            <Link to="/explore" className="btn btn--amber btn--small">
              先去探索影像
            </Link>
          </div>
        )}
      </div>

      {refreshing && (
        <div className="tl-refresh-bar" role="status">
          正在同步最新策展专题…
        </div>
      )}
    </div>
  );
}
