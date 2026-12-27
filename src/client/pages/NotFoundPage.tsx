import { Link } from "react-router-dom";
import { ArrowLeft, ArrowUpRight, Compass } from "lucide-react";
import { usePageTitle } from "../hooks/usePageTitle";

export function NotFoundPage() {
  usePageTitle("这条小径没有通向档案");
  return (
    <section className="tl-nf">
      <div className="tl-nf__contours" aria-hidden="true">
        {[0, 1, 2, 3, 4, 5].map((ring) => (
          <span key={ring} />
        ))}
      </div>
      <div className="container tl-nf__inner">
        <p className="tl-nf__code" aria-hidden="true">
          404
        </p>
        <div className="tl-nf__copy">
          <p className="tl-eyebrow">
            <span className="tl-eyebrow__rule" aria-hidden="true" />
            <Compass size={14} aria-hidden="true" /> Off the trail · 离开了已知道路
          </p>
          <h1>
            这条小径，
            <br />
            <em>没有通向档案。</em>
          </h1>
          <p>
            也许链接已经改变，或者这份记录从未被公开。回到展厅，继续翻阅那些真实存在过的野外瞬间。
          </p>
          <div className="tl-nf__actions">
            <Link to="/" className="hero__cta">
              回到 Terra Lens <ArrowLeft size={16} aria-hidden="true" />
            </Link>
            <Link to="/explore" className="hero__secondary">
              探索公开影像 <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
            <Link to="/collections" className="hero__secondary">
              翻阅策展专题
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
