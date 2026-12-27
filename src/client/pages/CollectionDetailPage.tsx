import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowUpRight,
  Compass,
  Maximize2,
  RotateCcw,
} from "lucide-react";
import type { CollectionDetailResponse, PhotoDTO } from "../../shared/types";
import { Lightbox } from "../components/Lightbox";
import { PlateImage } from "../components/PlateImage";
import { usePageTitle } from "../hooks/usePageTitle";
import { getCachedCollection, loadCollection } from "../lib/collectionCache";
import { cx, exifEntries, formatDate, formatDateZh, pad2 } from "../lib/format";
import { imageAspectStyle } from "../lib/image";

function ExhibitionPlate({
  photo,
  index,
  onZoom,
}: {
  photo: PhotoDTO;
  index: number;
  onZoom: () => void;
}) {
  const exif = exifEntries(photo.exif).slice(0, 4);
  const ratio = photo.width && photo.height ? `${photo.width} / ${photo.height}` : "4 / 3";
  return (
    <figure className={cx("exhibition-plate", `exhibition-plate--${(index % 5) + 1}`)}>
      <div className="exhibition-plate__frame" style={{ aspectRatio: ratio }}>
        <PlateImage
          images={photo.images}
          alt={`${photo.title}，${photo.speciesName}，拍摄于${photo.location}，摄影 ${photo.photographer.displayName}`}
          sizes="(max-width: 680px) 92vw, (max-width: 960px) 46vw, 54vw"
          loading={index < 2 ? "eager" : "lazy"}
          fetchPriority={index === 0 ? "high" : undefined}
          imgClassName="exhibition-plate__img"
        />
        <span className="exhibition-plate__veil" aria-hidden="true" />
        <Link
          to={`/photos/${photo.id}`}
          className="exhibition-plate__hit"
          aria-hidden="true"
          tabIndex={-1}
        />
        <button type="button" className="exhibition-plate__zoom" onClick={onZoom} aria-label={`全屏查看《${photo.title}》`}>
          <Maximize2 size={16} aria-hidden="true" />
          <span>全屏观看</span>
        </button>
      </div>
      <figcaption className="exhibition-plate__caption">
        <div className="exhibition-plate__cap-head">
          <span className="exhibition-plate__index" aria-hidden="true">
            {pad2(index + 1)}
          </span>
          <h3>
            <Link to={`/photos/${photo.id}`}>{photo.title}</Link>
          </h3>
        </div>
        <p className="exhibition-plate__species">{photo.speciesName}</p>
        <p className="exhibition-plate__meta">
          {photo.shotAt ? formatDateZh(photo.shotAt) : "拍摄日期未记录"}
          <span aria-hidden="true"> · </span>
          {photo.location}
          <span aria-hidden="true"> · </span>
          摄影 {photo.photographer.displayName}
        </p>
        {exif.length > 0 && (
          <dl className="exhibition-plate__exif" aria-label="拍摄参数">
            {exif.map((entry) => (
              <div key={entry.key}>
                <dt>{entry.label}</dt>
                <dd>{entry.value}</dd>
              </div>
            ))}
          </dl>
        )}
        <Link to={`/photos/${photo.id}`} className="tl-text-link exhibition-plate__more">
          打开作品档案 <ArrowUpRight size={15} aria-hidden="true" />
        </Link>
      </figcaption>
    </figure>
  );
}

export function CollectionDetailPage() {
  const { slug = "" } = useParams<{ slug: string }>();
  const [payload, setPayload] = useState<CollectionDetailResponse | null>(() =>
    slug ? (getCachedCollection(slug) ?? null) : null,
  );
  const [loading, setLoading] = useState(!payload);
  const [error, setError] = useState<Error | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  usePageTitle(payload ? `${payload.collection.title} · 策展专题` : "策展专题");

  useEffect(() => {
    if (!slug) {
      setError(new Error("缺少作品集标识。"));
      setLoading(false);
      return;
    }
    let active = true;
    const cached = reloadToken === 0 ? getCachedCollection(slug) : undefined;
    if (cached) {
      setPayload(cached);
      setLoading(false);
      setError(null);
    } else {
      setPayload(null);
      setLoading(true);
      setError(null);
    }
    setLightboxIndex(null);
    loadCollection(slug, { force: reloadToken > 0 })
      .then((result) => {
        if (!active) return;
        setPayload(result);
        setError(null);
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setError(reason instanceof Error ? reason : new Error("作品集载入失败"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug, reloadToken]);

  const photos = useMemo(() => payload?.collection.photos ?? [], [payload]);

  if (loading && !payload) {
    return (
      <div className="exhibition exhibition--loading">
        <div className="container">
          <div className="tl-skeleton exhibition-skeleton__kicker" />
          <div className="tl-skeleton exhibition-skeleton__title" />
          <div className="tl-skeleton exhibition-skeleton__copy" />
          <div className="tl-skeleton exhibition-skeleton__cover" />
          <span className="sr-only" role="status" aria-live="polite">
            正在展开策展专题…
          </span>
        </div>
      </div>
    );
  }

  if (error || !payload) {
    const isMissing = error && "status" in error && (error as { status?: number }).status === 404;
    return (
      <div className="exhibition exhibition--error">
        <div className="container explore-state" role={isMissing ? undefined : "alert"}>
          <span className="explore-state__icon" aria-hidden="true">
            <Compass size={26} />
          </span>
          <h2>{isMissing ? "这场展览尚未公开展出，或并不存在。" : "策展专题暂时无法打开"}</h2>
          <p>
            {isMissing
              ? "作品集通过审核后才会进入公开档案。你可以回到策展专题，继续翻阅其他已经展出的展览。"
              : (error?.message ?? "网络连接可能中断，或者服务正在重新部署。")}
          </p>
          {!isMissing && (
            <button type="button" className="btn btn--amber btn--small" onClick={() => setReloadToken((value) => value + 1)}>
              <RotateCcw size={15} aria-hidden="true" /> 重新载入
            </button>
          )}
          <Link to="/collections" className="hero__secondary">
            <ArrowLeft size={15} aria-hidden="true" /> 返回策展专题
          </Link>
        </div>
      </div>
    );
  }

  const { collection } = payload;
  const cover = photos.find((photo) => photo.imageId === collection.coverImageId) ?? photos[0];
  const coverStyle = cover ? imageAspectStyle(cover.width, cover.height) : undefined;
  const statusLabel = collection.featured ? "首页正在展出" : "公开专题档案";

  return (
    <article className="exhibition">
      <header className="exhibition__head container">
        <nav className="artwork__breadcrumb" aria-label="面包屑">
          <Link to="/collections">策展专题</Link>
          <span aria-hidden="true">/</span>
          <span>{collection.theme}</span>
        </nav>
        <div className="exhibition__head-grid">
          <div className="exhibition__titleblock">
            <p className="tl-eyebrow">
              <span className="tl-eyebrow__rule" aria-hidden="true" />
              Exhibition · {statusLabel}
            </p>
            <h1 className="exhibition__title">{collection.title}</h1>
            <p className="exhibition__theme">{collection.theme}</p>
          </div>
          <div className="exhibition__head-aside">
            <p className="exhibition__statement">{collection.description}</p>
            <dl className="exhibition__ledger">
              <div>
                <dt>摄影</dt>
                <dd>{collection.photographer.displayName}</dd>
              </div>
              <div>
                <dt>展出</dt>
                <dd>{photos.length || collection.photoCount} 帧</dd>
              </div>
              <div>
                <dt>入档</dt>
                <dd>{formatDate(collection.createdAt)}</dd>
              </div>
              <div>
                <dt>状态</dt>
                <dd>{statusLabel}</dd>
              </div>
            </dl>
          </div>
        </div>
      </header>

      <div className="container exhibition__cover-wrap">
        <div className="exhibition__cover" style={coverStyle}>
          <PlateImage
            images={collection.images}
            alt={`${collection.title} 策展专题封面，摄影 ${collection.photographer.displayName}`}
            sizes="(max-width: 1520px) 94vw, 1440px"
            imgClassName="exhibition__cover-img"
            loading="eager"
            fetchPriority="high"
          />
          <span className="exhibition__cover-caption">
            <span>Cover plate</span>
            <span>{collection.title}</span>
            <span>摄影 {collection.photographer.displayName}</span>
          </span>
        </div>
      </div>

      <section className="exhibition__gallery-sec container" aria-labelledby="exhibition-gallery-title">
        <header className="exhibition__gallery-head">
          <div>
            <p className="tl-eyebrow">
              <span className="tl-eyebrow__rule" aria-hidden="true" />
              Field plates · 展出作品
            </p>
            <h2 id="exhibition-gallery-title">沿主题编排的影像</h2>
          </div>
          <p>
            {pad2(photos.length)} 帧影像，按拍摄时间顺序编排。点击「全屏观看」进入无干扰展厅，或打开单幅作品档案查看完整拍摄参数。
          </p>
        </header>

        {photos.length > 0 ? (
          <div className="exhibition-gallery">
            {photos.map((photo, index) => (
              <ExhibitionPlate
                key={photo.id}
                photo={photo}
                index={index}
                onZoom={() => setLightboxIndex(index)}
              />
            ))}
          </div>
        ) : (
          <div className="explore-state">
            <span className="explore-state__icon" aria-hidden="true">
              <Compass size={26} />
            </span>
            <h2>这个专题的影像还在收集中</h2>
            <p>摄影师尚未向其中加入已通过审核的影像。可以先回到策展专题，翻阅其他已经展出的展览。</p>
            <Link to="/collections" className="btn btn--amber btn--small">
              翻阅其他专题
            </Link>
          </div>
        )}
      </section>

      <footer className="exhibition__footer container">
        <Link to="/collections" className="hero__secondary">
          <ArrowLeft size={15} aria-hidden="true" /> 返回策展专题
        </Link>
        <div className="exhibition__footer-cta">
          <p>你的野外记录，也可以成为下一场展览的一部分。</p>
          <Link to="/upload" className="hero__cta">
            提交你的影像 <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        </div>
      </footer>

      <Lightbox photos={photos} index={lightboxIndex} onClose={() => setLightboxIndex(null)} />
    </article>
  );
}
