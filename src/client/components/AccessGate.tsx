import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, LockKeyhole, RotateCcw } from "lucide-react";
import { useSite } from "../context/SiteContext";
import { DevIdentityInline } from "./DevIdentityInline";
import { PageLoading } from "./PageStates";

const ROLE_LABEL: Record<string, string> = {
  visitor: "访客",
  reviewer: "审核员",
  admin: "管理员",
};

export function AccessGate({
  required,
  children,
}: {
  required: "reviewer" | "admin";
  children: ReactNode;
}) {
  const { me, loading } = useSite();
  if (loading) {
    return (
      <div className="studio-page studio-page--centered">
        <PageLoading label="正在确认工作区身份" />
      </div>
    );
  }
  const allowed = required === "admin" ? Boolean(me?.canAdmin) : Boolean(me?.canReview);
  if (!allowed) {
    return (
      <section className="studio-access">
        <div className="studio-access__glow" aria-hidden="true" />
        <div className="studio-access__panel">
          <span className="studio-access__icon" aria-hidden="true">
            <LockKeyhole size={24} />
          </span>
          <p className="kicker">Restricted workspace</p>
          <h1>{required === "admin" ? "这里需要管理员权限" : "这里需要审核员权限"}</h1>
          <p className="studio-access__copy">
            {required === "admin"
              ? "首页展示编排与审核员任命仅对管理员开放。"
              : "待审队列与审核操作仅对审核员及管理员开放。"}
            {" "}所有权限都在 Worker 内再次校验；页面隐藏不等于授权。
          </p>

          {me?.user ? (
            <p className="studio-access__identity">
              当前身份：<strong>{me.user.displayName}</strong>（{me.user.email}） ·{" "}
              {ROLE_LABEL[me.user.role] ?? me.user.role}
            </p>
          ) : (
            <p className="studio-access__identity">
              当前尚未通过 <strong>Cloudflare Access</strong> 登录。
            </p>
          )}

          {me?.devBypass.enabled ? (
            <div className="studio-access__dev">
              <p>本地开发模式：切换身份后页面会自动刷新。</p>
              <DevIdentityInline label="以哪种身份预览" />
            </div>
          ) : (
            <button
              type="button"
              className="btn btn--outline btn--small"
              onClick={() => window.location.reload()}
            >
              <RotateCcw size={15} aria-hidden="true" />
              重新验证身份
            </button>
          )}

          <Link to="/" className="text-link">
            <ArrowLeft size={15} aria-hidden="true" />
            返回公开网站
          </Link>
        </div>
      </section>
    );
  }
  return <>{children}</>;
}
