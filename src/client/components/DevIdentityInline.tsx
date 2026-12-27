import { useSite } from "../context/SiteContext";
import { cx } from "../lib/format";

const ROLE_LABEL: Record<string, string> = {
  visitor: "访客",
  reviewer: "审核员",
  admin: "管理员",
};

export function DevIdentityInline({
  className,
  label = "本地身份预览",
}: {
  className?: string;
  label?: string;
}) {
  const { me, switchDevIdentity } = useSite();
  if (!me?.devBypass.enabled) return null;
  const currentEmail = me.devBypass.currentEmail ?? "";
  return (
    <label className={cx("dev-identity", className)}>
      <span className="dev-identity__label">{label}</span>
      <select
        value={currentEmail}
        onChange={(event) => switchDevIdentity(event.target.value || null)}
        aria-label="切换本地开发身份"
      >
        <option value="">访客（匿名上传）</option>
        {me.devBypass.users.map((user) => (
          <option key={user.email} value={user.email}>
            {user.displayName} · {ROLE_LABEL[user.role] ?? user.role}
          </option>
        ))}
      </select>
    </label>
  );
}
