import { useId, useState } from "react";
import {
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  ImageIcon,
  MapPin,
  RefreshCw,
  X,
} from "lucide-react";
import type {
  CollectionDTO,
  ModerationStatus,
  PhotoDTO,
  ReviewActionName,
  ReviewActionResponse,
  ReviewQueueResponse,
  TargetType,
} from "../../shared/types";
import { AccessGate } from "../components/AccessGate";
import { StudioHeader } from "../components/StudioHeader";
import { EmptyState, ErrorState, PageLoading } from "../components/PageStates";
import { ResponsiveImage } from "../components/ResponsiveImage";
import { useApi } from "../hooks/useApi";
import { usePageTitle } from "../hooks/usePageTitle";
import { ApiClientError, apiSend } from "../lib/api";
import {
  cx,
  exifEntries,
  formatDateZh,
  pad2,
} from "../lib/format";

interface ReviewDone {
  targetType: TargetType;
  id: string;
  title: string;
  action: ReviewActionName;
  status: Exclude<ModerationStatus, "pending">;
  note: string | null;
  at: string;
}

interface ReviewCardProps {
  targetType: TargetType;
  photo?: PhotoDTO;
  collection?: CollectionDTO;
  onDone: (entry: ReviewDone) => void;
  onStale: () => void;
}

function ReviewCard({ targetType, photo, collection, onDone, onStale }: ReviewCardProps) {
  const item = targetType === "photo" ? photo : collection;
  if (!item) return null;
  const noteId = useId();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<ReviewActionName | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const isPhoto = targetType === "photo" && Boolean(photo);
  const thumb = item.images;
  const title = item.title;
  const noteValue = note.trim();

  const submit = async (action: ReviewActionName) => {
    if (busy) return;
    setError(null);
    setStale(false);
    if (action === "reject" && noteValue.length < 2) {
      setError("拒绝作品时，请在审核备注里写明原因（至少 2 个字）。");
      return;
    }
    setBusy(action);
    try {
      const result = await apiSend<ReviewActionResponse>(
        `/api/review/${targetType}/${item.id}`,
        "POST",
        { action, note: noteValue || null },
      );
      onDone({
        targetType,
        id: item.id,
        title,
        action,
        status: result.status,
        note: result.note,
        at: result.reviewedAt,
      });
    } catch (reason) {
      if (reason instanceof ApiClientError) {
        setError(reason.message);
        if (reason.code === "ALREADY_REVIEWED" || reason.code === "REVIEW_TARGET_NOT_FOUND") {
          setStale(true);
        }
      } else {
        setError("审核操作没有完成，请稍后重试。");
      }
    } finally {
      setBusy(null);
    }
  };

  if (isPhoto && photo) {
    const exif = exifEntries(photo.exif);
    return (
      <article className="review-card" aria-labelledby={`${noteId}-title`}>
        <div className="review-card__media">
          <ResponsiveImage
            images={thumb}
            alt={`审核预览：${photo.title}`}
            sizes="(max-width: 900px) 92vw, 300px"
            width={300}
            height={220}
            loading="lazy"
            className="review-card__img"
          />
          <span className="review-card__kind">
            <ImageIcon size={13} aria-hidden="true" />
            照片
          </span>
        </div>
        <div className="review-card__body">
          <div className="review-card__top">
            <span className="status-pill status-pill--pending">待审核</span>
            <span className="review-card__time">
              <Clock3 size={13} aria-hidden="true" />
              {formatDateZh(photo.createdAt)} 提交
            </span>
          </div>
          <h3 id={`${noteId}-title`}>{photo.title}</h3>
          <p className="review-card__species">{photo.speciesName}</p>
          <div className="review-card__meta">
            <span>
              <MapPin size={14} aria-hidden="true" />
              {photo.location}
            </span>
            <span>
              <CalendarDays size={14} aria-hidden="true" />
              {photo.shotAt ? formatDateZh(photo.shotAt) : "未填写拍摄日期"}
            </span>
            <span>摄影 {photo.photographer.displayName}</span>
          </div>
          <div className="review-card__context">
            <span>
              所属作品集：
              {photo.collection
                ? `${photo.collection.title}（${photo.collection.theme}）`
                : "未加入作品集"}
            </span>
            {photo.submitterEmail && <span>提交账号：{photo.submitterEmail}</span>}
          </div>

          {exif.length > 0 ? (
            <dl className="exif-strip exif-strip--review" aria-label="提交的 EXIF 参数">
              {exif.map((entry) => (
                <div key={entry.key} className="exif-strip__cell">
                  <dt>{entry.label}</dt>
                  <dd>{entry.value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="review-card__no-exif">提交者未填写 EXIF 参数。</p>
          )}

          <div className="review-card__decision">
            <label htmlFor={noteId}>
              审核备注 <span>拒绝时必填，通过时选填</span>
            </label>
            <textarea
              id={noteId}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="写下判断依据，或给摄影师的修改建议…"
              rows={2}
              maxLength={500}
              disabled={Boolean(busy)}
              aria-describedby={error ? `${noteId}-error` : undefined}
            />
            {error && (
              <div id={`${noteId}-error`} className="review-card__error" role="alert">
                <span>{error}</span>
                {stale && (
                  <button type="button" className="text-link" onClick={onStale}>
                    刷新队列
                  </button>
                )}
              </div>
            )}
            <div className="review-card__actions">
              <button
                type="button"
                className="btn btn--reject"
                onClick={() => void submit("reject")}
                disabled={Boolean(busy)}
              >
                {busy === "reject" ? <span className="btn-spinner btn-spinner--dark" /> : <X size={16} aria-hidden="true" />}
                {busy === "reject" ? "正在记录…" : "拒绝"}
              </button>
              <button
                type="button"
                className="btn btn--approve"
                onClick={() => void submit("approve")}
                disabled={Boolean(busy)}
              >
                {busy === "approve" ? <span className="btn-spinner btn-spinner--dark" /> : <Check size={16} aria-hidden="true" />}
                {busy === "approve" ? "正在通过…" : "通过并公开"}
              </button>
            </div>
          </div>
        </div>
      </article>
    );
  }

  if (collection) {
    return (
      <article className="review-card review-card--collection" aria-labelledby={`${noteId}-title`}>
        <div className="review-card__media review-card__media--collection">
          <ResponsiveImage
            images={collection.images}
            alt={`审核预览：${collection.title} 作品集封面`}
            sizes="(max-width: 900px) 92vw, 320px"
            loading="lazy"
            className="review-card__img"
          />
          <span className="review-card__kind">
            <ClipboardCheck size={13} aria-hidden="true" />
            作品集
          </span>
        </div>
        <div className="review-card__body">
          <div className="review-card__top">
            <span className="status-pill status-pill--pending">待审核</span>
            <span className="review-card__time">
              <Clock3 size={13} aria-hidden="true" />
              {formatDateZh(collection.createdAt)} 提交
            </span>
          </div>
          <h3 id={`${noteId}-title`}>{collection.title}</h3>
          <div className="review-card__meta">
            <span>主题 · {collection.theme}</span>
            <span>摄影 {collection.photographer.displayName}</span>
            <span>{collection.photoCount} 帧已通过照片</span>
          </div>
          <p className="review-card__description">{collection.description}</p>
          <div className="review-card__context">
            <span>封面图 ID：{collection.coverImageId}</span>
            {collection.submitterEmail && <span>提交账号：{collection.submitterEmail}</span>}
          </div>
          <div className="review-card__decision">
            <label htmlFor={noteId}>
              审核备注 <span>拒绝时必填，通过时选填</span>
            </label>
            <textarea
              id={noteId}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="写下作品集叙事、影像编排或主题方面的判断…"
              rows={3}
              maxLength={500}
              disabled={Boolean(busy)}
              aria-describedby={error ? `${noteId}-error` : undefined}
            />
            {error && (
              <div id={`${noteId}-error`} className="review-card__error" role="alert">
                <span>{error}</span>
                {stale && (
                  <button type="button" className="text-link" onClick={onStale}>
                    刷新队列
                  </button>
                )}
              </div>
            )}
            <div className="review-card__actions">
              <button
                type="button"
                className="btn btn--reject"
                onClick={() => void submit("reject")}
                disabled={Boolean(busy)}
              >
                {busy === "reject" ? <span className="btn-spinner btn-spinner--dark" /> : <X size={16} aria-hidden="true" />}
                {busy === "reject" ? "正在记录…" : "拒绝"}
              </button>
              <button
                type="button"
                className="btn btn--approve"
                onClick={() => void submit("approve")}
                disabled={Boolean(busy)}
              >
                {busy === "approve" ? <span className="btn-spinner btn-spinner--dark" /> : <Check size={16} aria-hidden="true" />}
                {busy === "approve" ? "正在通过…" : "通过作品集"}
              </button>
            </div>
          </div>
        </div>
      </article>
    );
  }
  return null;
}

function ReviewWorkspace() {
  const queue = useApi<ReviewQueueResponse>("/api/review/queue");
  const [log, setLog] = useState<ReviewDone[]>([]);
  const [announcement, setAnnouncement] = useState("");
  const photos = queue.data?.photos ?? [];
  const collections = queue.data?.collections ?? [];
  const totalPending = photos.length + collections.length;

  const handleDone = (entry: ReviewDone) => {
    queue.setData((previous) => {
      if (!previous) return previous;
      const nextPhotos = previous.photos.filter((item) => item.id !== entry.id);
      const nextCollections = previous.collections.filter((item) => item.id !== entry.id);
      return {
        photos: nextPhotos,
        collections: nextCollections,
        counts: {
          photos: nextPhotos.length,
          collections: nextCollections.length,
          total: nextPhotos.length + nextCollections.length,
        },
      };
    });
    setLog((previous) => [entry, ...previous].slice(0, 12));
    setAnnouncement(
      `${entry.status === "approved" ? "已通过" : "已拒绝"}：${entry.title}。${
        entry.note ? `备注：${entry.note}` : ""
      }`,
    );
  };

  const refresh = () => {
    queue.reload();
  };

  return (
    <div className="studio-page review-page">
      <StudioHeader
        eyebrow="Moderation desk"
        title="待审队列"
        description="每一帧被看见之前，都先经过一次认真的人工判断。审核操作会实时写入 D1，并同步记入审核日志。"
        actions={
          <button
            type="button"
            className="btn btn--outline btn--small"
            onClick={refresh}
            disabled={queue.loading}
          >
            <RefreshCw size={15} aria-hidden="true" className={queue.loading ? "spin" : undefined} />
            刷新队列
          </button>
        }
      />

      <div className="container studio-container">
        <div className="studio-metrics" aria-label="队列概览">
          <div>
            <span>待审照片</span>
            <strong>{queue.loading && !queue.data ? "—" : pad2(photos.length)}</strong>
          </div>
          <div>
            <span>待审作品集</span>
            <strong>{queue.loading && !queue.data ? "—" : pad2(collections.length)}</strong>
          </div>
          <div>
            <span>本次已处理</span>
            <strong>{pad2(log.length)}</strong>
          </div>
          <div className="studio-metrics__note">
            <span className="status-dot" aria-hidden="true" />
            通过后立即公开；拒绝记录会保留但永不进入公开查询
          </div>
        </div>

        {queue.loading && !queue.data ? (
          <PageLoading label="正在取回待审队列" />
        ) : queue.error && !queue.data ? (
          <ErrorState
            title="待审队列暂时无法载入"
            message={queue.error.message}
            onRetry={queue.reload}
          />
        ) : (
          <div className="review-layout">
            <section className="review-column" aria-labelledby="pending-photos-title">
              <div className="review-column__head">
                <h2 id="pending-photos-title">
                  待审照片 <span>{pad2(photos.length)}</span>
                </h2>
                <p>按提交时间从早到晚排列。</p>
              </div>
              {photos.length === 0 ? (
                <EmptyState title="照片队列已经清空">
                  <p>此刻没有等待审核的照片。你可以刷新队列，或去处理右侧的作品集。</p>
                </EmptyState>
              ) : (
                <div className="review-list">
                  {photos.map((photo) => (
                    <ReviewCard
                      key={photo.id}
                      targetType="photo"
                      photo={photo}
                      onDone={handleDone}
                      onStale={refresh}
                    />
                  ))}
                </div>
              )}
            </section>

            <aside className="review-side">
              <section className="review-side__section" aria-labelledby="pending-collections-title">
                <div className="review-column__head">
                  <h2 id="pending-collections-title">
                    待审作品集 <span>{pad2(collections.length)}</span>
                  </h2>
                  <p>审核叙事、主题与封面是否一致。</p>
                </div>
                {collections.length === 0 ? (
                  <div className="review-side__empty">没有等待审核的作品集。</div>
                ) : (
                  <div className="review-list review-list--side">
                    {collections.map((collection) => (
                      <ReviewCard
                        key={collection.id}
                        targetType="collection"
                        collection={collection}
                        onDone={handleDone}
                        onStale={refresh}
                      />
                    ))}
                  </div>
                )}
              </section>

              <section className="review-log" aria-labelledby="review-log-title">
                <div className="review-log__head">
                  <h2 id="review-log-title">
                    <CheckCircle2 size={17} aria-hidden="true" />
                    本次处理记录
                  </h2>
                  <span>{log.length}</span>
                </div>
                {log.length === 0 ? (
                  <p className="review-log__empty">
                    处理后的记录会出现在这里。所有操作也会永久写入 D1 的 review_actions 表。
                  </p>
                ) : (
                  <ul className="review-log__list">
                    {log.map((entry) => (
                      <li key={`${entry.id}-${entry.at}`}>
                        <span
                          className={cx(
                            "review-log__dot",
                            entry.status === "approved" && "is-approved",
                          )}
                          aria-hidden="true"
                        />
                        <div>
                          <p>
                            <strong>{entry.title}</strong>
                            <span>{entry.status === "approved" ? "已通过" : "已拒绝"}</span>
                          </p>
                          {entry.note && <small>{entry.note}</small>}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="review-guide" aria-labelledby="review-guide-title">
                <h2 id="review-guide-title">审核时请留意</h2>
                <ul>
                  <li>影像是否真实自然，有无诱拍、摆拍或过度合成的痕迹。</li>
                  <li>物种、地点、拍摄时间与 EXIF 是否彼此一致。</li>
                  <li>拒绝时给出具体、可执行的修改建议。</li>
                  <li>审核员只能处理待审内容，不能修改首页展示位。</li>
                </ul>
              </section>
            </aside>
          </div>
        )}

        {totalPending === 0 && !queue.loading && queue.data && (
          <p className="review-cleared">
            <CheckCircle2 size={16} aria-hidden="true" />
            队列已清空。新的提交会实时进入 D1，刷新即可看到。
          </p>
        )}

        <p className="sr-only" aria-live="polite" aria-atomic="true">
          {announcement}
        </p>
      </div>
    </div>
  );
}

export function ReviewPage() {
  usePageTitle("审核队列");
  return (
    <AccessGate required="reviewer">
      <ReviewWorkspace />
    </AccessGate>
  );
}
