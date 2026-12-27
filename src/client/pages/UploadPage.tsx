import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, DragEvent, FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowUpRight,
  CheckCircle2,
  ImagePlus,
  Info,
  Leaf,
  LockKeyhole,
  Plus,
  RotateCcw,
  ShieldCheck,
  UploadCloud,
  X,
} from "lucide-react";
import type {
  CollectionsResponse,
  ConfirmPhotoResponse,
  ExifInput,
  PhotoDTO,
  UploadUrlResponse,
} from "../../shared/types";
import {
  ALLOWED_UPLOAD_TYPES,
  MAX_UPLOAD_BYTES,
} from "../../shared/types";
import { useSite } from "../context/SiteContext";
import { useApi } from "../hooks/useApi";
import { usePageTitle } from "../hooks/usePageTitle";
import { ApiClientError, apiSend } from "../lib/api";
import { cx, formatBytes, formatDateZh } from "../lib/format";
import { TurnstileWidget } from "../components/TurnstileWidget";
import type { TurnstileHandle } from "../components/TurnstileWidget";
import { PageLoading } from "../components/PageStates";

type UploadStage = "idle" | "preparing" | "uploading" | "confirming";

const STAGE_LABEL: Record<UploadStage, string> = {
  idle: "",
  preparing: "正在校验人机验证并预留直传通道…",
  uploading: "正在把原图直接上传至 Cloudflare Images…",
  confirming: "正在写入待审档案并安排 R2 归档…",
};

const INITIAL_FORM = {
  title: "",
  speciesName: "",
  location: "",
  shotAt: "",
  collectionId: "",
  camera: "",
  lens: "",
  aperture: "",
  shutter: "",
  iso: "",
};

export function UploadPage() {
  usePageTitle("提交影像", "把你镜头里的野生世界提交给 Terra Lens。上传通过 Cloudflare Images 一次性直传，审核后发布。");
  const { config, loading: siteLoading, error: siteError } = useSite();
  const collectionsApi = useApi<CollectionsResponse>("/api/collections");
  const [searchParams] = useSearchParams();
  const [form, setForm] = useState(INITIAL_FORM);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [stage, setStage] = useState<UploadStage>("idle");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PhotoDTO | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Incremented for every accepted file / clear so late Image probes or
  // createImageBitmap callbacks from an older selection cannot set dimensions.
  const fileProbeRef = useRef(0);
  const panelRef = useRef<HTMLElement>(null);
  const turnstileRef = useRef<TurnstileHandle>(null);
  const collections = collectionsApi.data?.collections ?? [];
  const effectiveToken = config?.turnstileBypass ? "dev-bypass" : turnstileToken;
  const preselectedSlug = searchParams.get("collection");
  const dirty =
    !result &&
    (Boolean(file) ||
      Boolean(previewUrl) ||
      Object.values(form).some((value) => value.trim() !== ""));

  // Guard unsaved field notes on tab close and on in-app link navigation.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const onClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const anchor = (event.target as Element | null)?.closest?.("a[href]");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#") || anchor.getAttribute("target") === "_blank") return;
      if (!window.confirm("你有尚未提交的影像记录，离开后填写的内容不会保留。确定离开吗？")) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  useEffect(() => {
    if (!preselectedSlug || form.collectionId || collections.length === 0) return;
    const match = collections.find((collection) => collection.slug === preselectedSlug);
    if (match) setForm((current) => ({ ...current, collectionId: match.id }));
  }, [collections, form.collectionId, preselectedSlug]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const setField = (field: keyof typeof INITIAL_FORM, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const handleFile = (next: File | null) => {
    setError(null);
    setFileError(null);
    if (!next) return;
    if (!(ALLOWED_UPLOAD_TYPES as readonly string[]).includes(next.type)) {
      setFileError("仅支持 JPEG、PNG、WebP 或 AVIF 图片。RAW 或 HEIC 请先导出为上述格式。");
      return;
    }
    if (next.size > MAX_UPLOAD_BYTES) {
      setFileError(`单张图片不能超过 10 MB（当前 ${formatBytes(next.size)}）。`);
      return;
    }
    setFile(next);
    setDimensions(null);
    const objectUrl = URL.createObjectURL(next);
    setPreviewUrl(objectUrl);
    const probeToken = ++fileProbeRef.current;

    // Measuring dimensions only. No resizing, cropping or client-side encoding.
    if (typeof createImageBitmap === "function") {
      createImageBitmap(next)
        .then((bitmap) => {
          const measured = { width: bitmap.width, height: bitmap.height };
          bitmap.close();
          if (fileProbeRef.current === probeToken) setDimensions(measured);
        })
        .catch(() => {
          // Fall through to an <img> probe below.
        });
    }
    const probeUrl = URL.createObjectURL(next);
    const probe = new Image();
    probe.onload = () => {
      URL.revokeObjectURL(probeUrl);
      if (fileProbeRef.current !== probeToken) return;
      setDimensions((current) =>
        current ?? (probe.naturalWidth ? { width: probe.naturalWidth, height: probe.naturalHeight } : null),
      );
    };
    probe.onerror = () => URL.revokeObjectURL(probeUrl);
    probe.src = probeUrl;
  };

  const clearFile = () => {
    fileProbeRef.current += 1;
    setFile(null);
    setPreviewUrl(null);
    setDimensions(null);
    setFileError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const onFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    handleFile(event.target.files?.[0] ?? null);
    // Allow re-selecting the same file after removing it.
    event.target.value = "";
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    const dropped = event.dataTransfer.files?.[0] ?? null;
    if (dropped) handleFile(dropped);
  };

  const exifPayload = useMemo<ExifInput>(() => {
    const output: ExifInput = {};
    if (form.camera.trim()) output.camera = form.camera.trim();
    if (form.lens.trim()) output.lens = form.lens.trim();
    if (form.aperture.trim()) output.aperture = form.aperture.trim();
    if (form.shutter.trim()) output.shutter = form.shutter.trim();
    if (form.iso.trim()) output.iso = form.iso.trim();
    return output;
  }, [form.camera, form.lens, form.aperture, form.shutter, form.iso]);

  const resetForAnother = () => {
    setResult(null);
    setForm(INITIAL_FORM);
    clearFile();
    setTurnstileToken(null);
    setError(null);
    setStage("idle");
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    if (!file) {
      setFileError("请先选择一张要提交的图片。");
      return;
    }
    if (!config) {
      setError("站点配置尚未载入完成，请稍后再试。");
      return;
    }
    if (!effectiveToken) {
      setError("请先完成 Cloudflare 人机验证，再提交作品。");
      return;
    }
    const title = form.title.trim();
    const speciesName = form.speciesName.trim();
    const location = form.location.trim();
    if (title.length < 2 || speciesName.length < 2 || location.length < 2) {
      setError("请完整填写作品标题、物种名称与拍摄地点。");
      return;
    }

    setSubmitting(true);
    setStage("preparing");
    try {
      const intent = await apiSend<UploadUrlResponse>("/api/upload-url", "POST", {
        turnstileToken: effectiveToken,
        filename: file.name,
        contentType: file.type,
        size: file.size,
        collectionId: form.collectionId || null,
      });

      setStage("uploading");
      const directBody = new FormData();
      // Cloudflare Images Direct Creator Upload requires the field name `file`.
      directBody.append("file", file, file.name);
      let directResponse: Response;
      try {
        directResponse = await fetch(intent.uploadURL, {
          method: "POST",
          body: directBody,
          credentials: "omit",
        });
      } catch {
        throw new Error("图片直传失败：无法连接 Cloudflare Images 直传地址，请检查网络后重试。");
      }
      if (!directResponse.ok) {
        throw new Error(
          `图片直传失败（${directResponse.status}）。链接可能已过期，请重新完成人机验证后再试。`,
        );
      }

      setStage("confirming");
      const confirmed = await apiSend<ConfirmPhotoResponse>("/api/photos/confirm", "POST", {
        imageId: intent.imageId,
        title,
        speciesName,
        location,
        shotAt: form.shotAt || null,
        exif: exifPayload,
        collectionId: form.collectionId || null,
        width: dimensions?.width ?? null,
        height: dimensions?.height ?? null,
      });
      setResult(confirmed.photo);
      window.setTimeout(() => {
        panelRef.current?.scrollIntoView({
          block: "start",
          behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        });
      }, 80);
    } catch (reason) {
      if (reason instanceof ApiClientError) setError(reason.message);
      else setError(reason instanceof Error ? reason.message : "提交失败，请稍后再试。");
    } finally {
      setSubmitting(false);
      setStage("idle");
      // Turnstile tokens are single-use: always reset after a submission attempt.
      turnstileRef.current?.reset();
      setTurnstileToken(null);
    }
  };

  if (siteLoading && !config) {
    return (
      <div className="upload-page upload-page--loading">
        <PageLoading label="正在准备上传表单" />
      </div>
    );
  }

  const submitLabel =
    stage === "preparing"
      ? "正在准备直传…"
      : stage === "uploading"
        ? "原图直传中…"
        : stage === "confirming"
          ? "正在确认入档…"
          : "提交审核";

  return (
    <div className="upload-page">
      <header className="upload-hero container">
        <p className="kicker kicker--amber">
          <span className="kicker__line" aria-hidden="true" />
          Contribute a field note
        </p>
        <h1>
          把你的看见，
          <em>交给时间。</em>
        </h1>
        <p className="upload-hero__lede">
          每一次真实的野外记录都值得被认真对待。填写照片信息，通过人机验证后，原图会从你的浏览器直接送往 Cloudflare Images——不经过本站服务器，也不会被压缩。
        </p>
      </header>

      <div className="upload-layout container">
        <section className="upload-panel" aria-labelledby="upload-form-title" ref={panelRef}>
          {result ? (
            <div className="upload-success" role="status">
              <span className="upload-success__icon" aria-hidden="true">
                <CheckCircle2 size={30} />
              </span>
              <p className="kicker kicker--amber">Received · 已收件</p>
              <h2 id="upload-form-title">这张影像，已经送入待审队列。</h2>
              <p className="upload-success__copy">
                《{result.title}》已记入 D1，当前状态为 <strong>待审核（pending）</strong>。审核员会看到完整 EXIF、拍摄地点与你选择加入的作品集。通过审核前，它不会出现在任何公开页面。
              </p>
              <dl className="upload-success__facts">
                <div>
                  <dt>档案编号</dt>
                  <dd>{result.id}</dd>
                </div>
                <div>
                  <dt>图片 ID</dt>
                  <dd>{result.imageId}</dd>
                </div>
                <div>
                  <dt>提交时间</dt>
                  <dd>{formatDateZh(result.createdAt)}</dd>
                </div>
              </dl>
              <div className="upload-success__actions">
                <button type="button" className="btn btn--amber" onClick={resetForAnother}>
                  <RotateCcw size={16} aria-hidden="true" />
                  再提交一张
                </button>
                <Link to="/" className="btn btn--outline">
                  回到首页
                </Link>
              </div>
              <p className="upload-success__note">
                审核由人工完成。被拒绝的记录与备注会保留在档案中，但不会公开展示。
              </p>
            </div>
          ) : (
            <form className="upload-form" onSubmit={handleSubmit} noValidate={false}>
              <div className="upload-form__head">
                <div>
                  <p className="kicker">Image record</p>
                  <h2 id="upload-form-title">影像档案</h2>
                </div>
                <span className="upload-form__step">约 2 分钟</span>
              </div>

              {error && (
                <div className="form-alert" role="alert">
                  <Info size={18} aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}
              {siteError && !config && (
                <div className="form-alert" role="alert">
                  <Info size={18} aria-hidden="true" />
                  <span>站点配置载入失败：{siteError.message}</span>
                </div>
              )}

              <fieldset className="upload-form__fieldset" disabled={submitting}>
                <legend className="sr-only">照片与档案信息</legend>

                <div className="form-grid form-grid--two">
                  <div className="field">
                    <label htmlFor="upload-title">
                      作品标题 <span className="field__req" aria-hidden="true">*</span>
                    </label>
                    <p id="upload-title-hint" className="field__hint">
                      简短、具体，例如“晨雾里的第一只白鹭”。
                    </p>
                    <input
                      id="upload-title"
                      name="title"
                      type="text"
                      value={form.title}
                      onChange={(event) => setField("title", event.target.value)}
                      aria-describedby="upload-title-hint"
                      placeholder="给这张照片一个名字"
                      autoComplete="off"
                      minLength={2}
                      maxLength={80}
                      required
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="upload-species">
                      物种名称 <span className="field__req" aria-hidden="true">*</span>
                    </label>
                    <p id="upload-species-hint" className="field__hint">
                      中文名与学名都可以；不确定时请写明科属或“未识别”。
                    </p>
                    <input
                      id="upload-species"
                      name="speciesName"
                      type="text"
                      value={form.speciesName}
                      onChange={(event) => setField("speciesName", event.target.value)}
                      aria-describedby="upload-species-hint"
                      placeholder="例如：大白鹭 · Ardea alba"
                      autoComplete="off"
                      minLength={2}
                      maxLength={100}
                      required
                    />
                  </div>
                </div>

                <div className="form-grid form-grid--two">
                  <div className="field">
                    <label htmlFor="upload-location">
                      拍摄地点 <span className="field__req" aria-hidden="true">*</span>
                    </label>
                    <p id="upload-location-hint" className="field__hint">
                      写到省市或保护区即可。请不要公开珍稀物种的精确坐标。
                    </p>
                    <input
                      id="upload-location"
                      name="location"
                      type="text"
                      value={form.location}
                      onChange={(event) => setField("location", event.target.value)}
                      aria-describedby="upload-location-hint"
                      placeholder="例如：若尔盖 · 花湖湿地"
                      autoComplete="off"
                      minLength={2}
                      maxLength={120}
                      required
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="upload-shot-at">拍摄日期（选填）</label>
                    <p id="upload-shot-at-hint" className="field__hint">
                      用于帮助审核员理解物候与拍摄时间。
                    </p>
                    <input
                      id="upload-shot-at"
                      name="shotAt"
                      type="date"
                      value={form.shotAt}
                      onChange={(event) => setField("shotAt", event.target.value)}
                      aria-describedby="upload-shot-at-hint"
                    />
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="upload-collection">加入作品集（选填）</label>
                  <p id="upload-collection-hint" className="field__hint">
                    只能加入已通过审核的作品集；审核员会在队列中看到这条关联。
                  </p>
                  <select
                    id="upload-collection"
                    name="collectionId"
                    value={form.collectionId}
                    onChange={(event) => setField("collectionId", event.target.value)}
                    aria-describedby="upload-collection-hint"
                    disabled={collectionsApi.loading}
                  >
                    <option value="">
                      {collectionsApi.loading ? "正在载入作品集…" : "暂不加入作品集"}
                    </option>
                    {collections.map((collection) => (
                      <option key={collection.id} value={collection.id}>
                        {collection.title} · {collection.theme} · {collection.photographer.displayName}
                      </option>
                    ))}
                  </select>
                </div>

                <details className="exif-details">
                  <summary>
                    <span>
                      <span className="exif-details__title">EXIF 拍摄参数（选填）</span>
                      <span className="exif-details__hint">
                        相机、镜头、光圈、快门与 ISO，让观看者更懂这一帧的来处。
                      </span>
                    </span>
                    <span className="exif-details__toggle" aria-hidden="true">
                      <Plus size={15} />
                    </span>
                  </summary>
                  <div className="form-grid form-grid--three exif-details__body">
                    <div className="field">
                      <label htmlFor="upload-camera">相机</label>
                      <input
                        id="upload-camera"
                        name="camera"
                        type="text"
                        value={form.camera}
                        onChange={(event) => setField("camera", event.target.value)}
                        placeholder="Nikon Z8"
                        maxLength={80}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="upload-lens">镜头</label>
                      <input
                        id="upload-lens"
                        name="lens"
                        type="text"
                        value={form.lens}
                        onChange={(event) => setField("lens", event.target.value)}
                        placeholder="NIKKOR Z 400mm f/4.5"
                        maxLength={100}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="upload-aperture">光圈</label>
                      <input
                        id="upload-aperture"
                        name="aperture"
                        type="text"
                        value={form.aperture}
                        onChange={(event) => setField("aperture", event.target.value)}
                        placeholder="f/4.5"
                        maxLength={32}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="upload-shutter">快门</label>
                      <input
                        id="upload-shutter"
                        name="shutter"
                        type="text"
                        value={form.shutter}
                        onChange={(event) => setField("shutter", event.target.value)}
                        placeholder="1/1000s"
                        maxLength={32}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="upload-iso">感光度</label>
                      <input
                        id="upload-iso"
                        name="iso"
                        type="text"
                        value={form.iso}
                        onChange={(event) => setField("iso", event.target.value)}
                        placeholder="ISO 640"
                        maxLength={32}
                      />
                    </div>
                  </div>
                </details>

                <div className="field upload-file-field">
                  <span id="upload-file-label" className="field__label">
                    原始影像 <span className="field__req" aria-hidden="true">*</span>
                  </span>
                  <p id="upload-file-hint" className="field__hint">
                    JPEG / PNG / WebP / AVIF，单张不超过 10 MB。我们不会在浏览器里压缩或改写你的文件。
                  </p>
                  <input
                    ref={fileInputRef}
                    id="upload-file"
                    name="file"
                    type="file"
                    className="sr-only"
                    accept="image/jpeg,image/png,image/webp,image/avif"
                    onChange={onFileInput}
                    aria-describedby="upload-file-hint"
                  />

                  {file && previewUrl ? (
                    <div className="upload-preview">
                      <div className="upload-preview__image">
                        <img src={previewUrl} alt="待提交原图的本地预览" />
                      </div>
                      <div className="upload-preview__info">
                        <span className="upload-preview__eyebrow">已选择原图</span>
                        <strong>{file.name}</strong>
                        <p>
                          {formatBytes(file.size)}
                          {dimensions ? ` · ${dimensions.width} × ${dimensions.height} px` : " · 正在读取尺寸…"}
                          {" · "}
                          {file.type.replace("image/", "").toUpperCase()}
                        </p>
                        <div className="upload-preview__actions">
                          <button
                            type="button"
                            className="btn btn--outline btn--small"
                            onClick={() => fileInputRef.current?.click()}
                          >
                            更换图片
                          </button>
                          <button
                            type="button"
                            className="btn btn--quiet btn--small"
                            onClick={clearFile}
                          >
                            <X size={14} aria-hidden="true" />
                            移除
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div
                      className={cx("upload-drop", dragActive && "is-dragging")}
                      onDragEnter={(event) => {
                        event.preventDefault();
                        setDragActive(true);
                      }}
                      onDragOver={(event) => {
                        event.preventDefault();
                        setDragActive(true);
                      }}
                      onDragLeave={(event) => {
                        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                          setDragActive(false);
                        }
                      }}
                      onDrop={onDrop}
                    >
                      <span className="upload-drop__icon" aria-hidden="true">
                        <UploadCloud size={26} />
                      </span>
                      <div>
                        <p className="upload-drop__title">把照片拖到这里，或从设备中选择</p>
                        <p className="upload-drop__sub">原图直传 · 不经过 Worker · 不压缩</p>
                      </div>
                      <button
                        type="button"
                        className="btn btn--outline btn--small"
                        onClick={() => fileInputRef.current?.click()}
                        aria-describedby="upload-file-hint"
                      >
                        <ImagePlus size={15} aria-hidden="true" />
                        选择图片
                      </button>
                    </div>
                  )}
                  {fileError && (
                    <p className="field__error" role="alert">
                      {fileError}
                    </p>
                  )}
                </div>

                <div className="upload-form__verify">
                  <div className="upload-form__verify-copy">
                    <span className="upload-form__verify-icon" aria-hidden="true">
                      <ShieldCheck size={18} />
                    </span>
                    <div>
                      <strong>人机验证</strong>
                      <p>提交时由 Worker 校验 success、action=upload 与 hostname；令牌仅可使用一次。</p>
                    </div>
                  </div>
                  {config ? (
                    <TurnstileWidget
                      ref={turnstileRef}
                      siteKey={config.turnstileSiteKey}
                      bypass={config.turnstileBypass}
                      action="upload"
                      onTokenChange={setTurnstileToken}
                    />
                  ) : (
                    <p className="turnstile-status">等待站点配置…</p>
                  )}
                </div>

                <div className="upload-form__submit-row">
                  <div>
                    <p className="upload-form__consent">
                      提交即表示你确认拥有该影像的著作权，并同意我们在注明摄影师的前提下展示经审核通过的作品。
                    </p>
                    <p className="upload-form__limit">
                      每个网络每日最多 {config?.uploadDailyLimit ?? 30} 次上传，每分钟最多 5 次尝试。
                    </p>
                  </div>
                  <button
                    type="submit"
                    className="btn btn--amber btn--submit"
                    disabled={submitting || !effectiveToken || Boolean(config && !config.turnstileBypass && !config.turnstileSiteKey)}
                  >
                    <span>{submitLabel}</span>
                    <span className="btn__orb" aria-hidden="true">
                      {submitting ? <span className="btn-spinner" /> : <ArrowUpRight size={18} />}
                    </span>
                  </button>
                </div>

                {submitting && (
                  <div className="upload-progress" role="status" aria-live="polite">
                    <div className="upload-progress__bar" role="progressbar" aria-label="上传进度" aria-valuetext={STAGE_LABEL[stage]}>
                      <span />
                    </div>
                    <span>{STAGE_LABEL[stage]}</span>
                  </div>
                )}
              </fieldset>
            </form>
          )}
        </section>

        <aside className="upload-aside" aria-label="上传说明">
          <section className="upload-note upload-note--steps">
            <p className="kicker">
              <span className="kicker__line" aria-hidden="true" />
              What happens next
            </p>
            <h2>提交之后会发生什么</h2>
            <ol className="upload-steps">
              <li>
                <span className="upload-steps__num">01</span>
                <div>
                  <h3>验证与预留配额</h3>
                  <p>Worker 向 Turnstile 验证令牌，检查边缘限流与 D1 每日配额，再生成一次性直传地址。</p>
                </div>
              </li>
              <li>
                <span className="upload-steps__num">02</span>
                <div>
                  <h3>原图直传 Images</h3>
                  <p>浏览器直接 POST 到 Cloudflare Images 的一次性地址，文件字节不经过 Worker，也不会持有任何 API Token。</p>
                </div>
              </li>
              <li>
                <span className="upload-steps__num">03</span>
                <div>
                  <h3>写入档案并等待审核</h3>
                  <p>D1 生成 pending 记录，原图异步归档至 R2。审核员通过后，它才出现在公开页面。</p>
                </div>
              </li>
            </ol>
          </section>

          <section className="upload-note upload-note--ethics">
            <div className="upload-note__title-row">
              <Leaf size={17} aria-hidden="true" />
              <h2>野外影像守则</h2>
            </div>
            <ul className="upload-ethics">
              <li>不投喂、不诱拍、不使用活体诱饵，不为了画面惊扰动物。</li>
              <li>不公开珍稀、濒危物种的精确坐标；地点写到保护区或区县即可。</li>
              <li>只做曝光、色彩与裁切的常规调整，不合成不存在的场景或物种。</li>
              <li>拒绝圈养摆拍、买卖来源或未经许可的无人机近距离拍摄。</li>
            </ul>
          </section>

          <section className="upload-note upload-note--privacy">
            <span className="upload-note__lock" aria-hidden="true">
              <LockKeyhole size={17} />
            </span>
            <div>
              <h2>关于隐私</h2>
              <p>
                我们只保存加盐哈希后的匿名 IP 用于每日配额，不在公开页面展示上传者邮箱。EXIF 仅保留你填写或提取的相机与曝光参数。
              </p>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
