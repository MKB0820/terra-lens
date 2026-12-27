import { useEffect, useRef, useState } from "react";
import type { DragEvent, FormEvent, RefObject } from "react";
import {
  ChevronDown,
  ChevronUp,
  GripVertical,
  Plus,
  RefreshCw,
  ShieldCheck,
  Star,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import type {
  AdminFeaturedResponse,
  AdminUsersResponse,
  CollectionDTO,
  PhotosResponse,
  UserSummary,
} from "../../shared/types";
import { FEATURED_LIMIT } from "../../shared/types";
import { AccessGate } from "../components/AccessGate";
import { StudioHeader } from "../components/StudioHeader";
import { EmptyState, ErrorState, PageLoading } from "../components/PageStates";
import { useApi } from "../hooks/useApi";
import { usePageTitle } from "../hooks/usePageTitle";
import { ApiClientError, apiSend } from "../lib/api";
import { cx, formatDate, pad2 } from "../lib/format";

function sortCollections(collections: CollectionDTO[]): CollectionDTO[] {
  return [...collections].sort((a, b) => {
    if (a.featured !== b.featured) return a.featured ? -1 : 1;
    if (a.featured && b.featured) {
      const orderA = a.featuredOrder ?? Number.MAX_SAFE_INTEGER;
      const orderB = b.featuredOrder ?? Number.MAX_SAFE_INTEGER;
      if (orderA !== orderB) return orderA - orderB;
    }
    return b.createdAt.localeCompare(a.createdAt);
  });
}

function CreateCollectionDialog({
  dialogRef,
  photos,
  onCreated,
  onClose,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  photos: PhotoDTOListItem[];
  onCreated: (collection: CollectionDTO) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [theme, setTheme] = useState("");
  const [description, setDescription] = useState("");
  const [coverImageId, setCoverImageId] = useState("");
  const [photoIds, setPhotoIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setTitle("");
    setSlug("");
    setTheme("");
    setDescription("");
    setCoverImageId("");
    setPhotoIds([]);
    setError(null);
  };

  const close = () => {
    if (submitting) return;
    if (dialogRef.current?.open) dialogRef.current.close();
    onClose();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const result = await apiSend<{ collection: CollectionDTO }>(
        "/api/admin/collections",
        "POST",
        {
          title: title.trim(),
          slug: slug.trim().toLowerCase(),
          theme: theme.trim(),
          description: description.trim(),
          coverImageId: coverImageId.trim(),
          photoIds,
        },
      );
      reset();
      if (dialogRef.current?.open) dialogRef.current.close();
      onCreated(result.collection);
    } catch (reason) {
      setError(
        reason instanceof ApiClientError
          ? reason.message
          : "新建作品集没有完成，请稍后重试。",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="glass-dialog create-dialog"
      aria-labelledby="create-collection-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <form className="glass-dialog__inner create-form" onSubmit={handleSubmit}>
        <div className="glass-dialog__head">
          <div>
            <p className="kicker">New portfolio</p>
            <h2 id="create-collection-title">新建作品集</h2>
          </div>
          <button type="button" className="icon-btn" aria-label="关闭新建作品集对话框" onClick={close}>
            <X size={19} aria-hidden="true" />
          </button>
        </div>
        <p className="glass-dialog__intro">
          管理员新建的作品集直接进入“已通过”状态，初始不在首页展示。创建后可在策展列表中设为首页展示并排序。
        </p>

        {error && (
          <div className="form-alert" role="alert">
            <span>{error}</span>
          </div>
        )}

        <div className="form-grid form-grid--two">
          <div className="field">
            <label htmlFor="new-collection-title">作品集标题 <span className="field__req">*</span></label>
            <input
              id="new-collection-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="例如：山谷里的雾"
              minLength={2}
              maxLength={80}
              required
              autoFocus
            />
          </div>
          <div className="field">
            <label htmlFor="new-collection-slug">短链接标识 <span className="field__req">*</span></label>
            <p id="new-collection-slug-hint" className="field__hint">
              仅小写字母、数字、连字符，会用于 /collections/ 后的地址。
            </p>
            <input
              id="new-collection-slug"
              value={slug}
              onChange={(event) => setSlug(event.target.value.toLowerCase())}
              placeholder="mist-in-the-valley"
              pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
              aria-describedby="new-collection-slug-hint"
              minLength={2}
              maxLength={72}
              required
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="new-collection-theme">主题标签 <span className="field__req">*</span></label>
          <input
            id="new-collection-theme"
            value={theme}
            onChange={(event) => setTheme(event.target.value)}
            placeholder="例如：亚高山针叶林"
            minLength={2}
            maxLength={40}
            required
          />
        </div>

        <div className="field">
          <label htmlFor="new-collection-description">作品集简介 <span className="field__req">*</span></label>
          <p id="new-collection-description-hint" className="field__hint">
            这段文字会出现在轮播卡片、作品集详情与审核记录中，建议 40–160 字。
          </p>
          <textarea
            id="new-collection-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="写下这组影像想讲述的野外故事…"
            rows={3}
            minLength={10}
            maxLength={800}
            aria-describedby="new-collection-description-hint"
            required
          />
        </div>

        <div className="form-grid form-grid--two">
          <div className="field">
            <label htmlFor="new-collection-cover">封面照片 <span className="field__req">*</span></label>
            <p id="new-collection-cover-hint" className="field__hint">
              只能选择已通过审核的照片。
            </p>
            <select
              id="new-collection-cover"
              value={coverImageId}
              onChange={(event) => setCoverImageId(event.target.value)}
              aria-describedby="new-collection-cover-hint"
              required
            >
              <option value="">选择一张封面…</option>
              {photos.map((photo) => (
                <option key={photo.id} value={photo.imageId}>
                  {photo.title} · {photo.photographer.displayName}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="new-collection-photos">收录照片（选填，可多选）</label>
            <p id="new-collection-photos-hint" className="field__hint">
              按住 Ctrl / ⌘ 可多选；被选中的照片会调整到此作品集下。
            </p>
            <select
              id="new-collection-photos"
              multiple
              size={4}
              value={photoIds}
              onChange={(event) =>
                setPhotoIds(Array.from(event.target.selectedOptions).map((option) => option.value))
              }
              aria-describedby="new-collection-photos-hint"
              className="create-form__multi"
            >
              {photos.map((photo) => (
                <option key={photo.id} value={photo.id}>
                  {photo.title} · {photo.collection ? photo.collection.title : "未分组"}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="glass-dialog__foot">
          <button type="button" className="btn btn--quiet" onClick={close} disabled={submitting}>
            取消
          </button>
          <button type="submit" className="btn btn--amber" disabled={submitting}>
            {submitting ? <span className="btn-spinner btn-spinner--dark" /> : <Plus size={16} aria-hidden="true" />}
            {submitting ? "正在创建…" : "创建作品集"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

type PhotoDTOListItem = PhotosResponse["photos"][number];

function AdminWorkspace() {
  const featuredApi = useApi<AdminFeaturedResponse>("/api/admin/featured");
  const usersApi = useApi<AdminUsersResponse>("/api/admin/reviewers");
  const photosApi = useApi<PhotosResponse>("/api/photos?limit=24");

  const [toast, setToast] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [ordering, setOrdering] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const createDialogRef = useRef<HTMLDialogElement>(null);
  const revokeDialogRef = useRef<HTMLDialogElement>(null);
  const [pendingRevoke, setPendingRevoke] = useState<UserSummary | null>(null);
  const [revoking, setRevoking] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const [appointEmail, setAppointEmail] = useState("");
  const [appointName, setAppointName] = useState("");
  const [appointing, setAppointing] = useState(false);
  const [appointError, setAppointError] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const handle = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(handle);
  }, [toast]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && pendingRevoke && !revoking) {
        setPendingRevoke(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pendingRevoke, revoking]);

  const collections = featuredApi.data?.collections ?? [];
  const featuredList = sortCollections(collections.filter((item) => item.featured));
  const availableList = sortCollections(collections.filter((item) => !item.featured));
  const approvedPhotos = photosApi.data?.photos ?? [];
  const users = usersApi.data;

  const replaceCollection = (updated: CollectionDTO) => {
    featuredApi.setData((previous) =>
      previous
        ? {
            collections: sortCollections(
              previous.collections.map((item) => (item.id === updated.id ? updated : item)),
            ),
          }
        : previous,
    );
  };

  const handleToggle = async (collection: CollectionDTO) => {
    if (togglingId) return;
    setActionError(null);
    if (!collection.featured && featuredList.length >= FEATURED_LIMIT) {
      setActionError(`首页轮播最多展示 ${FEATURED_LIMIT} 个作品集，请先取消其中一个，再添加新的作品集。`);
      return;
    }
    setTogglingId(collection.id);
    try {
      const response = await apiSend<{ collection: CollectionDTO }>(
        `/api/admin/featured/${collection.id}`,
        "PATCH",
        { featured: !collection.featured },
      );
      replaceCollection(response.collection);
      setToast(
        response.collection.featured
          ? `《${collection.title}》已设为首页展示，排在现有轮播末尾。`
          : `《${collection.title}》已取消首页展示，不会再出现在公开轮播。`,
      );
    } catch (reason) {
      setActionError(
        reason instanceof ApiClientError ? reason.message : "首页展示设置没有保存，请稍后重试。",
      );
    } finally {
      setTogglingId(null);
    }
  };

  const applyReorder = async (nextOrder: CollectionDTO[], description: string) => {
    if (ordering) return;
    const previous = featuredApi.data;
    const nextIds = nextOrder.map((item) => item.id);
    const byId = new Map(collections.map((item) => [item.id, item]));
    const optimistic = sortCollections(
      collections.map((item) => {
        const index = nextIds.indexOf(item.id);
        return index >= 0
          ? { ...item, featured: true, featuredOrder: index }
          : item;
      }),
    );
    // Ensure every collection in nextOrder exists even if local state lagged.
    for (const item of nextOrder) {
      if (!byId.has(item.id)) optimistic.push(item);
    }
    featuredApi.setData({ collections: sortCollections(optimistic) });
    setActionError(null);
    setOrdering(true);
    try {
      const response = await apiSend<AdminFeaturedResponse>(
        "/api/admin/featured/order",
        "PUT",
        { ids: nextIds },
      );
      featuredApi.setData({ collections: sortCollections(response.collections) });
      setToast(description);
    } catch (reason) {
      featuredApi.setData(previous);
      setActionError(
        reason instanceof ApiClientError ? reason.message : "排序没有保存，请稍后重试。",
      );
    } finally {
      setOrdering(false);
    }
  };

  const moveByButton = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= featuredList.length) return;
    const next = [...featuredList];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    void applyReorder(next, `已将《${moved.title}》调整到第 ${targetIndex + 1} 位。`);
  };

  const handleDrop = (targetId: string) => {
    const sourceId = draggedId;
    setDraggedId(null);
    setDragOverId(null);
    if (!sourceId || sourceId === targetId) return;
    const fromIndex = featuredList.findIndex((item) => item.id === sourceId);
    const toIndex = featuredList.findIndex((item) => item.id === targetId);
    if (fromIndex < 0 || toIndex < 0) return;
    const next = [...featuredList];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    void applyReorder(next, `已把《${moved.title}》移动到第 ${toIndex + 1} 位。`);
  };

  const handleCreated = (collection: CollectionDTO) => {
    featuredApi.setData((previous) =>
      previous
        ? { collections: sortCollections([...previous.collections, collection]) }
        : previous,
    );
    photosApi.reload();
    setToast(`《${collection.title}》已创建并通过审核，可在右侧列表中设为首页展示。`);
  };

  const handleAppoint = async (email: string, displayName?: string) => {
    if (appointing) return;
    setAppointError(null);
    setAppointing(true);
    try {
      const response = await apiSend<{ user: UserSummary }>(
        "/api/admin/reviewers",
        "POST",
        { email, displayName: displayName || undefined },
      );
      usersApi.reload();
      setAppointEmail("");
      setAppointName("");
      setToast(`已任命 ${response.user.displayName}（${response.user.email}）为审核员。`);
    } catch (reason) {
      setAppointError(
        reason instanceof ApiClientError ? reason.message : "任命没有完成，请稍后重试。",
      );
    } finally {
      setAppointing(false);
    }
  };

  const openRevoke = (user: UserSummary) => {
    setPendingRevoke(user);
    setRevokeError(null);
    if (revokeDialogRef.current && !revokeDialogRef.current.open) {
      revokeDialogRef.current.showModal();
    }
  };

  const closeRevoke = () => {
    if (revoking) return;
    if (revokeDialogRef.current?.open) revokeDialogRef.current.close();
    setPendingRevoke(null);
  };

  const confirmRevoke = async () => {
    if (!pendingRevoke || revoking) return;
    setRevoking(true);
    setRevokeError(null);
    try {
      await apiSend(`/api/admin/reviewers/${pendingRevoke.id}`, "DELETE");
      usersApi.reload();
      setToast(`已撤销 ${pendingRevoke.displayName} 的审核员权限。`);
      if (revokeDialogRef.current?.open) revokeDialogRef.current.close();
      setPendingRevoke(null);
    } catch (reason) {
      setRevokeError(
        reason instanceof ApiClientError ? reason.message : "撤销没有完成，请稍后重试。",
      );
    } finally {
      setRevoking(false);
    }
  };

  return (
    <div className="studio-page admin-page">
      <StudioHeader
        eyebrow="Curation studio"
        title="首页策展台"
        description="决定哪些作品集出现在首页轮播，以及它们被看见的顺序。这里只列出已通过审核的作品集；所有写操作都在 Worker 内再次校验管理员角色。"
        actions={
          <button
            type="button"
            className="btn btn--amber btn--small"
            onClick={() => {
              setActionError(null);
              if (createDialogRef.current && !createDialogRef.current.open) {
                createDialogRef.current.showModal();
              }
            }}
          >
            <Plus size={16} aria-hidden="true" />
            新建作品集
          </button>
        }
      />

      <div className="container studio-container">
        <div className="studio-metrics" aria-label="策展概览">
          <div>
            <span>首页展示中</span>
            <strong>
              {featuredApi.loading && !featuredApi.data ? "—" : pad2(featuredList.length)}
              <small> / {FEATURED_LIMIT}</small>
            </strong>
          </div>
          <div>
            <span>已通过作品集</span>
            <strong>{featuredApi.loading && !featuredApi.data ? "—" : pad2(collections.length)}</strong>
          </div>
          <div>
            <span>审核员</span>
            <strong>{users ? pad2(users.reviewers.length) : "—"}</strong>
          </div>
          <div className="studio-metrics__note">
            <span className="status-dot status-dot--amber" aria-hidden="true" />
            首页只读取 featured = 1 且 status = approved 的作品集，按 featured_order 升序
          </div>
        </div>

        {actionError && (
          <div className="studio-alert" role="alert">
            <span>{actionError}</span>
            <button type="button" className="icon-btn icon-btn--sm" aria-label="关闭提示" onClick={() => setActionError(null)}>
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )}

        {featuredApi.loading && !featuredApi.data ? (
          <PageLoading label="正在载入已通过审核的作品集" />
        ) : featuredApi.error && !featuredApi.data ? (
          <ErrorState title="策展数据暂时无法载入" message={featuredApi.error.message} onRetry={featuredApi.reload} />
        ) : (
          <div className="curator-grid">
            <section className="curator-panel curator-panel--on" aria-labelledby="featured-list-title">
              <header className="curator-panel__head">
                <div>
                  <p className="kicker kicker--amber">
                    <Star size={14} aria-hidden="true" />
                    On the homepage
                  </p>
                  <h2 id="featured-list-title">
                    正在首页展示 <span>{pad2(featuredList.length)} / {FEATURED_LIMIT}</span>
                  </h2>
                </div>
                <p className="curator-panel__hint">
                  拖拽任意行调整顺序，也可用上下箭头。移动端或键盘用户请使用箭头按钮。
                </p>
              </header>

              {featuredList.length === 0 ? (
                <EmptyState title="首页轮播还是空的">
                  <p>从右侧“未展示”列表中选择一个作品集，点击“设为首页展示”。它会自动排在第一位。</p>
                </EmptyState>
              ) : (
                <ol className={cx("curator-list curator-list--sortable", ordering && "is-busy")} aria-label="首页展示作品集，按顺序排列">
                  {featuredList.map((collection, index) => {
                    const dragSourceIndex = draggedId
                      ? featuredList.findIndex((item) => item.id === draggedId)
                      : -1;
                    const isDropTarget =
                      dragOverId === collection.id && Boolean(draggedId) && draggedId !== collection.id;
                    return (
                    <li
                      key={collection.id}
                      className={cx(
                        "curator-row",
                        draggedId === collection.id && "is-dragging",
                        isDropTarget && "is-dragover",
                        isDropTarget && dragSourceIndex < index && "drop-after",
                        isDropTarget && dragSourceIndex > index && "drop-before",
                      )}
                      draggable={!ordering}
                      onDragStart={(event: DragEvent<HTMLLIElement>) => {
                        event.dataTransfer.effectAllowed = "move";
                        event.dataTransfer.setData("text/plain", collection.id);
                        setDraggedId(collection.id);
                      }}
                      onDragOver={(event: DragEvent<HTMLLIElement>) => {
                        event.preventDefault();
                        event.dataTransfer.dropEffect = "move";
                        if (dragOverId !== collection.id) setDragOverId(collection.id);
                      }}
                      onDragLeave={(event: DragEvent<HTMLLIElement>) => {
                        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                          setDragOverId((current) => (current === collection.id ? null : current));
                        }
                      }}
                      onDrop={(event: DragEvent<HTMLLIElement>) => {
                        event.preventDefault();
                        handleDrop(collection.id);
                      }}
                      onDragEnd={() => {
                        setDraggedId(null);
                        setDragOverId(null);
                      }}
                    >
                      <span className="curator-row__grip" aria-hidden="true" title="拖拽调整顺序">
                        <GripVertical size={18} />
                      </span>
                      <span className="curator-row__order" aria-hidden="true">
                        {pad2(index + 1)}
                      </span>
                      <span className="curator-row__thumb">
                        <img
                          src={collection.images.thumb}
                          alt=""
                          width={88}
                          height={60}
                          loading="lazy"
                        />
                      </span>
                      <span className="curator-row__info">
                        <strong>{collection.title}</strong>
                        <small>
                          {collection.theme} · 摄影 {collection.photographer.displayName} · {collection.photoCount} 帧
                        </small>
                      </span>
                      <span className="curator-row__actions">
                        <button
                          type="button"
                          className="icon-btn icon-btn--sm"
                          aria-label={`将《${collection.title}》上移一位`}
                          onClick={() => moveByButton(index, -1)}
                          disabled={index === 0 || ordering}
                        >
                          <ChevronUp size={17} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="icon-btn icon-btn--sm"
                          aria-label={`将《${collection.title}》下移一位`}
                          onClick={() => moveByButton(index, 1)}
                          disabled={index === featuredList.length - 1 || ordering}
                        >
                          <ChevronDown size={17} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="btn btn--quiet btn--tiny"
                          onClick={() => void handleToggle(collection)}
                          disabled={togglingId === collection.id || ordering}
                        >
                          {togglingId === collection.id ? "正在保存…" : "取消展示"}
                        </button>
                      </span>
                    </li>
                    );
                  })}
                </ol>
              )}
            </section>

            <section className="curator-panel" aria-labelledby="available-list-title">
              <header className="curator-panel__head">
                <div>
                  <p className="kicker">
                    <span className="kicker__line" aria-hidden="true" />
                    Approved, waiting in the wings
                  </p>
                  <h2 id="available-list-title">
                    已通过 · 未展示 <span>{pad2(availableList.length)}</span>
                  </h2>
                </div>
                <p className="curator-panel__hint">
                  设为首页展示后会自动排在现有轮播的末尾，再回到左侧调整位置。
                </p>
              </header>

              {availableList.length === 0 ? (
                <EmptyState title="所有已通过的作品集都在首页了">
                  <p>可以通过“新建作品集”添加新的策展分组，或等待审核员通过更多作品集。</p>
                </EmptyState>
              ) : (
                <ul className="curator-list curator-list--available" aria-label="未展示的已通过作品集">
                  {availableList.map((collection) => (
                    <li key={collection.id} className="curator-row curator-row--available">
                      <span className="curator-row__thumb">
                        <img
                          src={collection.images.thumb}
                          alt=""
                          width={88}
                          height={60}
                          loading="lazy"
                        />
                      </span>
                      <span className="curator-row__info">
                        <strong>{collection.title}</strong>
                        <small>
                          {collection.theme} · 摄影 {collection.photographer.displayName} · {collection.photoCount} 帧
                        </small>
                        <small>入档于 {formatDate(collection.createdAt)}</small>
                      </span>
                      <button
                        type="button"
                        className="btn btn--outline btn--tiny"
                        onClick={() => void handleToggle(collection)}
                        disabled={togglingId === collection.id || ordering || featuredList.length >= FEATURED_LIMIT}
                      >
                        <Star size={14} aria-hidden="true" />
                        {togglingId === collection.id ? "正在保存…" : "设为首页展示"}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}

        <section className="curator-panel reviewers-panel" aria-labelledby="reviewers-title">
          <header className="curator-panel__head">
            <div>
              <p className="kicker">
                <Users size={14} aria-hidden="true" />
                Reviewers
              </p>
              <h2 id="reviewers-title">
                审核员任命 <span>{users ? pad2(users.reviewers.length) : "—"}</span>
              </h2>
            </div>
            <p className="curator-panel__hint">
              管理员负责在 D1 中授予或撤销 <code>reviewer</code> 角色；Cloudflare Access 的 Allow 策略决定谁有资格登录。两者都满足才能进入待审队列。
            </p>
          </header>

          {usersApi.loading && !users ? (
            <div className="reviewers-panel__loading">正在载入账号列表…</div>
          ) : usersApi.error && !users ? (
            <ErrorState
              title="审核员列表暂时无法载入"
              message={usersApi.error.message}
              onRetry={usersApi.reload}
            />
          ) : users ? (
            <div className="reviewers-layout">
              <div className="reviewers-main">
                <div className="reviewers-block">
                  <h3>现任审核员</h3>
                  {users.reviewers.length === 0 ? (
                    <p className="reviewers-empty">目前还没有审核员。可以在右侧任命。</p>
                  ) : (
                    <ul className="reviewers-list">
                      {users.reviewers.map((user) => (
                        <li key={user.id}>
                          <span className="reviewers-avatar" aria-hidden="true">
                            {user.displayName.slice(0, 1)}
                          </span>
                          <span className="reviewers-info">
                            <strong>{user.displayName}</strong>
                            <small>{user.email}</small>
                          </span>
                          <span className="role-chip role-chip--reviewer">审核员</span>
                          <button
                            type="button"
                            className="btn btn--quiet btn--tiny reviewers-remove"
                            onClick={() => openRevoke(user)}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                            撤销
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="reviewers-block">
                  <h3>管理员（由 bootstrap 名单或 D1 运维维护）</h3>
                  <ul className="reviewers-list reviewers-list--admins">
                    {users.admins.map((user) => (
                      <li key={user.id}>
                        <span className="reviewers-avatar reviewers-avatar--admin" aria-hidden="true">
                          <ShieldCheck size={16} />
                        </span>
                        <span className="reviewers-info">
                          <strong>{user.displayName}</strong>
                          <small>{user.email}</small>
                        </span>
                        <span className="role-chip role-chip--admin">管理员</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {users.visitors.length > 0 && (
                  <div className="reviewers-block">
                    <h3>已有访客账号 · 可快速任命</h3>
                    <div className="reviewer-chips">
                      {users.visitors.slice(0, 10).map((user) => (
                        <button
                          key={user.id}
                          type="button"
                          className="reviewer-chip"
                          onClick={() => void handleAppoint(user.email)}
                          disabled={appointing}
                          title={`任命 ${user.email} 为审核员`}
                        >
                          <span>{user.displayName}</span>
                          <small>{user.email}</small>
                          <Plus size={14} aria-hidden="true" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="reviewers-appoint">
                <h3>
                  <UserPlus size={17} aria-hidden="true" />
                  任命新的审核员
                </h3>
                <p>
                  输入对方用于登录 Cloudflare Access 的邮箱。若账号尚未在 D1 出现，会直接以审核员角色创建档案。
                </p>
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void handleAppoint(appointEmail.trim(), appointName.trim() || undefined);
                  }}
                >
                  <div className="field">
                    <label htmlFor="appoint-email">邮箱地址 <span className="field__req">*</span></label>
                    <input
                      id="appoint-email"
                      type="email"
                      value={appointEmail}
                      onChange={(event) => setAppointEmail(event.target.value)}
                      placeholder="name@example.org"
                      autoComplete="off"
                      required
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="appoint-name">显示名称（选填）</label>
                    <input
                      id="appoint-name"
                      type="text"
                      value={appointName}
                      onChange={(event) => setAppointName(event.target.value)}
                      placeholder="例如：陈审核"
                      maxLength={60}
                      autoComplete="off"
                    />
                  </div>
                  {appointError && (
                    <div className="form-alert" role="alert">
                      <span>{appointError}</span>
                    </div>
                  )}
                  <button type="submit" className="btn btn--amber btn--small" disabled={appointing}>
                    {appointing ? <span className="btn-spinner btn-spinner--dark" /> : <UserPlus size={15} aria-hidden="true" />}
                    {appointing ? "正在任命…" : "任命为审核员"}
                  </button>
                </form>
                <div className="reviewers-appoint__note">
                  <ShieldCheck size={15} aria-hidden="true" />
                  <p>
                    撤销角色只会移除 D1 权限，不会删除该用户在 Access 中的登录资格。若对方仍在 Access Allow 策略内，仍可访问其他受保护资源——请同步检查 Zero Trust 策略。
                  </p>
                </div>
              </div>
            </div>
          ) : null}
        </section>

        <div className="admin-footnote">
          <button type="button" className="text-link" onClick={() => {
            featuredApi.reload();
            usersApi.reload();
          }}>
            <RefreshCw size={14} aria-hidden="true" />
            重新读取策展数据
          </button>
          <span>所有改动均通过 Worker API 写入 D1；首页下一次加载时生效。</span>
        </div>
      </div>

      <CreateCollectionDialog
        dialogRef={createDialogRef}
        photos={approvedPhotos}
        onCreated={handleCreated}
        onClose={() => undefined}
      />

      <dialog
        ref={revokeDialogRef}
        className="glass-dialog confirm-dialog"
        aria-labelledby="revoke-dialog-title"
        aria-describedby="revoke-dialog-desc"
        onClose={() => {
          if (!revoking) setPendingRevoke(null);
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeRevoke();
        }}
      >
        <div className="glass-dialog__inner">
          <div className="glass-dialog__head">
            <div>
              <p className="kicker">Revoke reviewer</p>
              <h2 id="revoke-dialog-title">撤销审核员权限？</h2>
            </div>
            <button type="button" className="icon-btn" aria-label="关闭撤销确认对话框" onClick={closeRevoke}>
              <X size={19} aria-hidden="true" />
            </button>
          </div>
          <p id="revoke-dialog-desc" className="confirm-dialog__copy">
            {pendingRevoke ? (
              <>
                <strong>{pendingRevoke.displayName}</strong>（{pendingRevoke.email}）将立即失去查看待审队列与执行审核的权限，角色会回到访客。已有的审核日志不会被删除，如需恢复可随时重新任命。
              </>
            ) : null}
          </p>
          {revokeError && (
            <div className="form-alert" role="alert">
              <span>{revokeError}</span>
            </div>
          )}
          <div className="glass-dialog__foot">
            <button type="button" className="btn btn--quiet" onClick={closeRevoke} disabled={revoking} autoFocus>
              保留审核员
            </button>
            <button type="button" className="btn btn--danger" onClick={() => void confirmRevoke()} disabled={revoking}>
              {revoking ? <span className="btn-spinner" /> : <Trash2 size={16} aria-hidden="true" />}
              {revoking ? "正在撤销…" : "确认撤销"}
            </button>
          </div>
        </div>
      </dialog>

      <div className={cx("studio-toast", toast && "is-visible")} role="status" aria-live="polite" aria-atomic="true">
        {toast}
      </div>
    </div>
  );
}

export function AdminFeaturedPage() {
  usePageTitle("首页策展台");
  return (
    <AccessGate required="admin">
      <AdminWorkspace />
    </AccessGate>
  );
}
