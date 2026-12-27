import { Link } from "react-router-dom";
import { ArrowUpRight, Cloud } from "lucide-react";
import { BrandMark } from "./BrandMark";
import { DevIdentityInline } from "./DevIdentityInline";
import { FooterWordmark } from "./FooterWordmark";

export function SiteFooter() {
  const year = new Date().getFullYear();
  return (
    <footer className="tl-footer">
      <div className="tl-footer__inner">
        <div className="tl-footer__lead">
          <Link to="/" className="tl-footer__brand" aria-label="Terra Lens 首页">
            <BrandMark />
          </Link>
          <p>
            一份关于野生世界的影像档案。
            <br />
            记录，是为了更长久地共存。
          </p>
          <p className="tl-footer__motto">
            大地无言，
            <em>影像作证。</em>
          </p>
        </div>

        <div className="tl-footer__columns">
          <div className="tl-footer__col">
            <h2>翻阅</h2>
            <Link to="/explore">探索影像</Link>
            <Link to="/collections">策展专题</Link>
            <Link to="/#about">我们为何观看</Link>
          </div>
          <div className="tl-footer__col">
            <h2>参与</h2>
            <Link to="/upload">提交影像</Link>
            {/* Full document navigations: Cloudflare Access must intercept the
                route at the edge before the studio SPA shell is served. */}
            <a href="/review">审核队列</a>
            <a href="/admin/featured">首页策展</a>
          </div>
          <div className="tl-footer__col tl-footer__col--note">
            <h2>野外守则</h2>
            <p>不惊扰，不摆拍，不透露敏感物种的精确坐标。</p>
            <Link to="/upload" className="tl-text-link">
              阅读提交须知 <ArrowUpRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>

      <FooterWordmark />

      <div className="tl-footer__bottom">
        <div className="tl-footer__legal">
          <span>© {year} Terra Lens · 影像版权归各摄影师所有</span>
          <span className="tl-footer__cloud">
            <Cloud size={14} aria-hidden="true" /> Cloudflare Workers · D1 · Images · R2
          </span>
        </div>
        <DevIdentityInline className="dev-identity--footer" />
      </div>
    </footer>
  );
}
