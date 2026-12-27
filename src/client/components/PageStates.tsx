import { AlertCircle, RotateCcw } from "lucide-react";
import type { ReactNode } from "react";

export function PageLoading({ label = "正在打开野外档案" }: { label?: string }) {
  return (
    <div className="page-loading" role="status" aria-live="polite">
      <span className="page-loading__ring" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorState({
  title = "这份档案暂时无法打开",
  message,
  onRetry,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="error-state" role="alert">
      <AlertCircle size={24} aria-hidden="true" />
      <div>
        <h2>{title}</h2>
        <p>{message ?? "网络可能短暂中断，或者服务正在重新部署。请稍后再试。"}</p>
        {onRetry && (
          <button type="button" className="btn btn--outline btn--small" onClick={onRetry}>
            <RotateCcw size={15} aria-hidden="true" />
            重新载入
          </button>
        )}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-state__line" aria-hidden="true" />
      <h3>{title}</h3>
      {children && <div className="empty-state__body">{children}</div>}
    </div>
  );
}
