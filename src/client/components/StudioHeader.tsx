import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { useSite } from "../context/SiteContext";
import { cx } from "../lib/format";
import { BrandMark } from "./BrandMark";
import { DevIdentityInline } from "./DevIdentityInline";

const ROLE_LABEL: Record<string, string> = {
  visitor: "访客",
  reviewer: "审核员",
  admin: "管理员",
};

export function StudioHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  const { me } = useSite();
  const location = useLocation();
  const isAdminPath = location.pathname.startsWith("/admin");
  const onReview = location.pathname.startsWith("/review");
  return (
    <div className="studio-top">
      <div className="studio-bar">
        <div className="studio-bar__left">
          <Link to="/" className="studio-bar__mark" aria-label="返回 Terra Lens 首页">
            <BrandMark />
            <span className="studio-bar__studio">
              <ShieldCheck size={13} aria-hidden="true" />
              Studio
            </span>
          </Link>
          {me?.user && (
            <span className={`role-chip role-chip--${me.user.role}`}>
              {ROLE_LABEL[me.user.role] ?? me.user.role}
            </span>
          )}
        </div>
        <nav className="studio-tabs" aria-label="工作区导航">
          <a href="/review" className={cx(onReview && "is-active")}>
            审核队列
          </a>
          {me?.canAdmin && (
            <a href="/admin/featured" className={cx(isAdminPath && "is-active")}>
              首页策展
            </a>
          )}
        </nav>
        <div className="studio-bar__right">
          <DevIdentityInline label="当前身份" />
          <Link to="/" className="studio-bar__back">
            <ArrowLeft size={15} aria-hidden="true" />
            返回网站
          </Link>
        </div>
      </div>
      <header className="studio-heading">
        <div>
          <p className="kicker">{eyebrow}</p>
          <h1>{title}</h1>
          {description && <p className="studio-heading__desc">{description}</p>}
        </div>
        {actions && <div className="studio-heading__actions">{actions}</div>}
      </header>
    </div>
  );
}
