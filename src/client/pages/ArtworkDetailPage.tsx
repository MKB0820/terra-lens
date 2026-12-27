import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  Image as ImageIcon,
  Maximize2,
  PanelRightClose,
  PanelRightOpen,
  Share2,
  UserRound,
} from "lucide-react";
import { useArchive } from "../hooks/useArchive";
import { usePageTitle } from "../hooks/usePageTitle";
import { Lightbox } from "../components/Lightbox";
import { PhotoCard } from "../components/PhotoCard";
import { PlateImage } from "../components/PlateImage";
import { compareNewest, photoArchiveCode, relatedPhotos } from "../lib/archive";
import { cx, exifEntries, formatDate, formatDateZh } from "../lib/format";

async function shareUrl(url: string, title: string, text: string): Promise<"shared" | "copied"> {
  if (navigator.share) {
    await navigator.share({ title, text, url });
    return "shared";
  }
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(url);
    return "copied";
  }
  const input = document.createElement("textarea");
  input.value = url;
  input.setAttribute("readonly", "");
  input.style.position = "fixed";
  input.style.opacity = "0";
  document.body.appendChild(input);
  input.select();
  const ok = document.execCommand("copy");
  input.remove();
  if (!ok) throw new Error("copy unavailable");
  return "copied";
}

export function ArtworkDetailPage() {
  const { id = "" } = useParams<{ id: string }>();
  const { data, loading, error, reload } = useArchive();
  const [infoOpen, setInfoOpen] = useState(true);
  const [immersive, setImmersive] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [shareState, setShareState] = useState<"idle" | "copied" | "shared" | "error">("idle");
  const shareTimer = useRef<number | null>(null);

  const photo = useMemo(() => data?.photos.find((item) => item.id === id) ?? null, [data, id]);
  const related = useMemo(() => (photo && data ? relatedPhotos(photo, data) : []), [photo, data]);
  const galleryPhotos = useMemo(() => (photo ? [photo, ...related] : []), [photo, related]);

  usePageTitle(
    photo ? `${photo.title} · 影像档案` : "影像档案",
    photo
      ? `${photo.title}，${photo.speciesName}，摄影 ${photo.photographer.displayName}，拍摄于${photo.location}。`
      : undefined,
  );

  useEffect(() => {
    setInfoOpen(true);
    setImmersive(false);
    setLightboxIndex(null);
    setShareState("idle");
  }, [id]);

  useEffect(() => {
    return () => {
      if (shareTimer.current) window.clearTimeout(shareTimer.current);
    };
  }, []);

  if (!data && loading) {
    return (
      <div className="artwork-page artwork-page--loading">
        <div className="container">
          <div className="tl-skeleton artwork-skeleton__bar" />
          <div className="artwork-skeleton">
            <div className="tl-skeleton artwork-skeleton__image" />
            <div className="artwork-skeleton__side">
              <div className="tl-skeleton tl-skeleton--line" />
              <div className="tl-skeleton tl-skeleton--title" />
              <div className="tl-skeleton tl-skeleton--line" />
              <div className="tl-skeleton tl-skeleton--line-short" />
            </div>
          </div>
          <span className="sr-only" role="status" aria-live="polite">
            正在打开影像档案…
          </span>
        </div>
      </div>
    );
  }

  if (!data && error) {
    return (
      <div className="artwork-page">
        <div className="container explore-state" role="alert">
          <span className="explore-state__icon" aria-hidden="true">
            <ImageIcon size={26} />
          </span>
          <h2>影像档案暂时无法打开</h2>
          <p>{error.message || "网络连接可能中断，或者服务正在重新部署。"}</p>
          <button type="button" className="btn btn--amber btn--small" onClick={reload}>
            重新载入档案
          </button>
        </div>
      </div>
    );
  }

  if (!photo || !data) {
    return (
      <div className="artwork-page artwork-missing">
        <div className="container artwork-missing__inner">
          <p className="artwork-missing__code" aria-hidden="true">
            404
          </p>
          <p className="tl-eyebrow">
            <span className="tl-eyebrow__rule" aria-hidden="true" />
            Record not found
          </p>
          <h1>这份影像档案尚未公开，或并不存在。</h1>
          <p>只有通过人工审核的影像才会进入公开档案。你可以回到探索画廊，继续翻阅其他野外记录。</p>
          <div className="artwork-missing__actions">
            <Link to="/explore" className="hero__cta">
              探索公开影像 <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
            <Link to="/" className="hero__secondary">
              回到首页 <ArrowLeft size={15} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const width = photo.width ?? 4;
  const height = photo.height ?? 3;
  const ratio = width / height;
  const orientation = ratio >= 1.3 ? "landscape" : ratio <= 0.82 ? "portrait" : "square";
  const exif = exifEntries(photo.exif);
  const collection = data.collections.find((item) => item.id === photo.collection?.id);
  const siblings = collection
    ? [...collection.photos]
    : [...data.photos].sort(compareNewest);
  const position = siblings.findIndex((item) => item.id === photo.id);
  const prevPhoto = position > 0 ? siblings[position - 1] : null;
  const nextPhoto = position >= 0 && position < siblings.length - 1 ? siblings[position + 1] : null;
  const showInfo = infoOpen && !immersive;

  const share = async () => {
    if (shareTimer.current) window.clearTimeout(shareTimer.current);
    try {
      const result = await shareUrl(
        `${window.location.origin}/photos/${photo.id}`,
        `${photo.title} · Terra Lens`,
        `${photo.speciesName}，摄影 ${photo.photographer.displayName}`,
      );
      setShareState(result);
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === "AbortError") return;
      setShareState("error");
    }
    shareTimer.current = window.setTimeout(() => setShareState("idle"), 2800);
  };

  return (
    <article
      className={cx(
        "artwork",
        `artwork--${orientation}`,
        !showInfo && "artwork--info-closed",
        immersive && "artwork--immersive",
      )}
    >
      <div className="container artwork__bar">
        <nav className="artwork__breadcrumb" aria-label="面包屑">
          <Link to="/explore">探索影像</Link>
          <span aria-hidden="true">/</span>
          {photo.collection && (
            <>
              <Link to={`/collections/${photo.collection.slug}`}>{photo.collection.title}</Link>
              <span aria-hidden="true">/</span>
            </>
          )}
          <span aria-current="page">{photo.title}</span>
        </nav>
        <div className="artwork__bar-actions">
          <button
            type="button"
            className="artwork__toggle"
            aria-expanded={showInfo}
            aria-controls="artwork-info"
            onClick={() => {
              setImmersive(false);
              setInfoOpen((value) => !value);
            }}
          >
            {showInfo ? <PanelRightClose size={16} aria-hidden="true" /> : <PanelRightOpen size={16} aria-hidden="true" />}
            {showInfo ? "收起档案信息" : "展开档案信息"}
          </button>
          <button
            type="button"
            className={cx("artwork__toggle", immersive && "is-active")}
            aria-pressed={immersive}
            onClick={() => setImmersive((value) => !value)}
          >
            <Maximize2 size={15} aria-hidden="true" />
            {immersive ? "退出纯影像" : "纯影像模式"}
          </button>
        </div>
      </div>

      <div className="container artwork__layout">
        <section className="artwork__viewer" aria-label="作品影像">
          <div
            className="artwork__image-button"
            role="group"
            aria-label={`${photo.title} 的影像展台`}
          >
            <PlateImage
              images={photo.images}
              alt={`${photo.title}，${photo.speciesName}，拍摄于${photo.location}，摄影 ${photo.photographer.displayName}`}
              sizes={orientation === "portrait" ? "(max-width: 960px) 94vw, 44vw" : "(max-width: 960px) 94vw, 76vw"}
              className="artwork__image"
              imgClassName="artwork__img"
              loading="eager"
              fetchPriority="high"
              decoding="async"
            />
            <button
              type="button"
              className="artwork__open-stage"
              onClick={() => setLightboxIndex(0)}
              aria-label={`全屏查看《${photo.title}》`}
              data-lightbox-open="true"
            />
            <span className="artwork__zoom-hint" aria-hidden="true">
              <Maximize2 size={15} /> 点击进入全屏展厅
            </span>
          </div>
          <div className="artwork__under">
            <span className="tl-eyebrow">Field record · {photoArchiveCode(photo)}</span>
            <span className="artwork__under-meta">
              {photo.shotAt ? formatDateZh(photo.shotAt) : "拍摄日期未记录"} · {photo.location}
            </span>
          </div>
        </section>

        {showInfo && (
          <aside id="artwork-info" className="artwork__info" aria-label="作品档案信息">
            <p className="tl-eyebrow">
              <span className="tl-eyebrow__rule" aria-hidden="true" />
              {photo.collection ? "收录于策展专题" : "公开影像档案"}
            </p>
            {photo.collection && (
              <Link to={`/collections/${photo.collection.slug}`} className="artwork__collection">
                {photo.collection.title}
                <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
            )}
            <h1 className="artwork__title">{photo.title}</h1>
            <p className="artwork__species">{photo.speciesName}</p>
            <p className="artwork__photographer">
              <UserRound size={16} aria-hidden="true" />
              <span>摄影</span>
              <strong>{photo.photographer.displayName}</strong>
            </p>

            <dl className="artwork__facts">
              <div>
                <dt>拍摄地点</dt>
                <dd>{photo.location}</dd>
              </div>
              {photo.shotAt && (
                <div>
                  <dt>拍摄日期</dt>
                  <dd>{formatDateZh(photo.shotAt)}</dd>
                </div>
              )}
              <div>
                <dt>入档日期</dt>
                <dd>{formatDate(photo.createdAt)}</dd>
              </div>
              <div>
                <dt>档案编号</dt>
                <dd className="artwork__mono">{photoArchiveCode(photo)}</dd>
              </div>
              {photo.width && photo.height && (
                <div>
                  <dt>影像画幅</dt>
                  <dd className="artwork__mono">
                    {photo.width} × {photo.height} px
                  </dd>
                </div>
              )}
            </dl>

            {exif.length > 0 && (
              <section className="artwork__exif" aria-labelledby="artwork-exif-title">
                <h2 id="artwork-exif-title">
                  <span>拍摄参数</span>
                  <small>EXIF</small>
                </h2>
                <dl>
                  {exif.map((entry) => (
                    <div key={entry.key}>
                      <dt>{entry.label}</dt>
                      <dd>{entry.value}</dd>
                    </div>
                  ))}
                </dl>
                <p className="artwork__exif-note">以上参数由提交者填写并随影像一同通过人工审核；未记录的项目不在此展示。</p>
              </section>
            )}

            <div className="artwork__actions">
              <button type="button" className="hero__cta artwork__fullscreen" onClick={() => setLightboxIndex(0)}>
                <span>全屏观看</span>
                <Maximize2 size={16} aria-hidden="true" />
              </button>
              <button type="button" className="artwork__share" onClick={() => void share()}>
                {shareState === "copied" || shareState === "shared" ? (
                  <Check size={16} aria-hidden="true" />
                ) : (
                  <Share2 size={16} aria-hidden="true" />
                )}
                {shareState === "copied" ? "链接已复制" : shareState === "shared" ? "已分享" : "分享作品"}
              </button>
            </div>
            <p className="sr-only" role="status" aria-live="polite">
              {shareState === "copied"
                ? "作品链接已复制到剪贴板。"
                : shareState === "shared"
                  ? "已打开分享面板。"
                  : shareState === "error"
                    ? "未能自动分享，请手动复制地址栏网址。"
                    : ""}
            </p>
            {shareState === "error" && (
              <p className="artwork__share-error" role="alert">
                未能自动复制链接，请手动复制地址栏网址。
              </p>
            )}
          </aside>
        )}
      </div>

      {(prevPhoto || nextPhoto) && (
        <nav className="container artwork__foot" aria-label="同组影像翻页">
          {prevPhoto ? (
            <Link to={`/photos/${prevPhoto.id}`} className="artwork__step artwork__step--prev">
              <span className="artwork__step-label">
                <ArrowLeft size={15} aria-hidden="true" /> 上一帧
              </span>
              <span className="artwork__step-title">{prevPhoto.title}</span>
            </Link>
          ) : (
            <span />
          )}
          <Link to="/explore" className="artwork__step-all">
            全部公开影像
          </Link>
          {nextPhoto ? (
            <Link to={`/photos/${nextPhoto.id}`} className="artwork__step artwork__step--next">
              <span className="artwork__step-label">
                下一帧 <ArrowRight size={15} aria-hidden="true" />
              </span>
              <span className="artwork__step-title">{nextPhoto.title}</span>
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}

      {related.length > 0 && (
        <section className="artwork-related" aria-labelledby="artwork-related-title">
          <div className="container">
            <header className="artwork-related__head">
              <div>
                <p className="tl-eyebrow">
                  <span className="tl-eyebrow__rule" aria-hidden="true" />
                  Related records · 同一片野地
                </p>
                <h2 id="artwork-related-title">沿着同一主题继续观看</h2>
              </div>
              <p>这些作品与当前影像共享同一场策展专题、摄影师、物种或拍摄地，全部来自公开档案中的真实关联。</p>
            </header>
            <div className="artwork-related__grid">
              {related.map((item, index) => (
                <PhotoCard
                  key={item.id}
                  photo={item}
                  sizes="(max-width: 700px) 92vw, (max-width: 1100px) 46vw, 23vw"
                  onZoom={() => setLightboxIndex(index + 1)}
                />
              ))}
            </div>
          </div>
        </section>
      )}

      <Lightbox photos={galleryPhotos} index={lightboxIndex} onClose={() => setLightboxIndex(null)} />
    </article>
  );
}
