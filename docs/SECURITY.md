# Terra Lens · 安全模型与实现边界

本文记录“谁可以做什么”“信任从哪里来”“哪些攻击面已被覆盖”“哪些限制需要运维知晓”。

---

## 1. 信任边界

```text
不可信：浏览器、请求体、请求头、Turnstile token、Image ID、slug、文件名、EXIF、排序数组
        │
        ▼
边缘第一层：Cloudflare Access（仅 /review、/admin 及 /api/review/*、/api/admin/*）
        │  验证登录会话 → 注入签名的 Cf-Access-Jwt-Assertion
        ▼
边缘第二层：Cloudflare WAF / Rate Limiting binding（近似、按节点）
        ▼
Worker（唯一业务逻辑边界）：
  1. 再次验签 Access JWT（jose，issuer + audience + 签名 + exp）
  2. 查 D1 users.role，再做角色校验（reviewer/admin）
  3. 校验 Origin / Sec-Fetch-Site（写接口）
  4. 校验输入、文件元数据、配额、Images 记录归属
  5. 所有 SQL 参数化；只读取白名单字段
        ▼
D1 / R2 / Images（Cloudflare 第一方存储）
```

不把 Access 配置当作唯一防线：即使边缘规则配错、或者有人直接请求 Worker API，`requireRole()` 仍然会拒绝无有效身份或角色不足的请求（返回 401/403，而不是默认放行）。

---

## 2. 身份来源与角色

### 2.1 Access JWT

- 只从 `Cf-Access-Jwt-Assertion` 请求头读取（生产）；不读取请求体、query、localStorage 里的自报邮箱。
- `verifyAccessJwt()` 使用远端 JWKS：`<TEAM_DOMAIN>/cdn-cgi/access/certs`，`jose` 内部按 `kid` 匹配并缓存；`jwtVerify` 校验 `issuer === TEAM_DOMAIN`、`audience === POLICY_AUD`、`algorithms: ["RS256"]`、`requiredClaims: ["exp"]`、`exp`、`nbf`；明确拒绝缺少 `exp` 的签名 token。
- 缺少 `TEAM_DOMAIN` / `POLICY_AUD` 时 fail-closed（503）。
- 验签失败返回 401 `INVALID_ACCESS_TOKEN`；不会回退成访客继续管理操作。
- `EMAIL` 统一 `trim().toLowerCase()` 后规范化。

### 2.2 Upsert

- 首次见到有效 Access 身份时：`SELECT ... WHERE email = ?` → 不存在则 `INSERT`（`ON CONFLICT(email) DO NOTHING`，防止并发重复）→ 再查询。
- 新用户默认 `visitor`；若邮箱在 `BOOTSTRAP_ADMIN_EMAILS`，插入为 `admin`；已有用户若在 bootstrap 名单中且不是 admin，会升级为 admin。
- 之后角色只从 D1 `users.role` 读取。Access 只负责“你是谁”，D1 决定“你能做什么”。
- 不能通过任何公开 API 修改 `users.role`；只有：
  - 管理员通过 `/api/admin/reviewers` 在 `visitor ↔ reviewer` 之间变更；
  - 管理员账号由 bootstrap 或 D1 运维维护，审核员 API 明确拒绝修改 `admin`。

### 2.3 本地开发旁路

`isDevBypassAvailable()` 必须同时满足：

1. `env.ENVIRONMENT === "development"`；
2. `env.DEV_AUTH_BYPASS === "true"`；
3. 请求主机是 `localhost` / `127.0.0.1` / `::1`。

只有这时才读取 `X-Dev-User-Email` 并走与 Access 相同的 D1 upsert/角色检查。`wrangler.jsonc` 的 `vars` 不包含 `ENVIRONMENT=development` 或任何 `DEV_*` 开关；这些只存在于本地 `.dev.vars`。生产环境不满足条件，伪造 `X-Dev-User-Email` 无效。

---

## 3. 权限矩阵（服务端实际检查点）

| 路由/动作 | 公开 | visitor | reviewer | admin |
|---|---|---|---|---|
| `GET /api/collections/featured`、`/api/collections`、`/api/collections/:slug`、`/api/photos` | ✅ 仅 approved | ✅ | ✅ | ✅ |
| `GET /api/config`、`/api/health`、`/api/me` | ✅ | ✅ | ✅ | ✅ |
| `POST /api/upload-url`、`/api/photos/confirm` | ✅ Turnstile + 限流 + 配额；匿名归 guest | ✅ 另受配额 | ✅ | ✅ |
| `GET /api/review/queue` | 401 | 403 | ✅ | ✅ |
| `POST /api/review/:type/:id` | 401 | 403 | ✅ | ✅ |
| `GET /api/admin/featured` | 401 | 403 | **403** | ✅ |
| `PATCH /api/admin/featured/:id` | 401 | 403 | **403** | ✅ |
| `PUT /api/admin/featured/order` | 401 | 403 | **403** | ✅ |
| `POST /api/admin/collections` | 401 | 403 | 403 | ✅ |
| `GET /api/admin/reviewers`、`POST/DELETE /api/admin/reviewers…` | 401 | 403 | 403 | ✅（不可改 admin） |

`GET /api/review/me` 只要求 Access 身份存在，不要求 reviewer 角色：它是 Studio 的“当前是谁”引导接口；实际的队列/审核/管理接口仍各自做严格角色检查。没有身份且非本地 bypass 时 401。

---

## 4. Access 会话引导：为什么需要 `/api/review/me`

1. **公开首页不能调用受 Access 保护的 `/api/me`**：公共访客没有 Access 会话；如果 `/api/me` 在 Access 应用路径内，公共页面的初始化 fetch 会被 302 到登录页，导致页面报错/白屏。因此 `/api/me` 保持公开；没有有效 JWT 时返回 guest；有 `Cf-Access-Jwt-Assertion` 时仍会验签并返回用户。
2. **Studio 页面在 Access 边缘保护之下**：直接访问 `/review`、`/admin/*` 时，Cloudflare Access 先完成登录并向 Worker 的 API 请求注入 JWT。
3. **Studio 的 me 请求必须落在 Access 保护路径内**：所以放在 `/api/review/me`（属于 `/api/review/*`）。Safari/Chrome 的 fetch 会自动携带同域 Access 会话 cookie；Access 在边缘验证后注入 `Cf-Access-Jwt-Assertion`。
4. **Studio 入口必须是完整文档导航**：页脚、头部、移动菜单的“审核队列/首页策展”以及 Studio 内部 tab 使用 `<a href>`，而不是 React Router `<Link>`。客户端路由跳转不会发起文档请求，Access 边缘没有机会挑战登录。完整跳转才能保证：
   - 已登录用户直接进入 SPA（带有效边缘会话）；
   - 未登录用户在页面加载前就被 Access 重定向登录；
   - 登录后回到原始 URL。
5. **`/api/me` 不设 cookie 兜底**：避免把路径级 cookie 当成全局身份来源，也避免为公共端点引入 Access 挑战。公共首页在已登录 Access 时不会显示“审核台”链接，但页脚/移动菜单的 Studio 入口仍在。

> 结果：未登录者访问 `/review` 得到 Access 登录/拒绝；已登录但 D1 角色为 visitor 的用户能够加载 Studio 外壳，但 `GET /api/review/queue` 返回 403，`AccessGate` 显示明确的“需要审核员权限”页。这满足“deny by default + Worker 侧 RBAC”的双层模型。

---

## 5. CSRF 与跨站请求

Access 会话 cookie 会随同站请求发送，因此所有状态变更 API 都需要防 CSRF：

- `assertSameOrigin(request)`：
  - 若存在 `Origin`，它的完整 origin（scheme + host + port）必须与 `new URL(request.url).origin` 完全一致；
  - 若 `Sec-Fetch-Site === "cross-site"`，直接 403。
- 所有 `POST/PATCH/PUT` 的 API 请求体必须是 `application/json`（`readJson` 校验 `Content-Type`，不是 form/text 可伪造的“简单请求”）；`DELETE` 无请求体，但同样经过 Origin/Sec-Fetch-Site 检查。
- 无 CORS 响应头，不开放跨域读。
- 文件上传的 `POST` 是发往 Cloudflare Images 的独立一次性域名，不携带本站 cookie（`credentials: "omit"`），Worker 不参与该请求。

注意：Turnstile Siteverify 请求和图像投递是出站请求，不依赖浏览器 cookie；不要把 `assertSameOrigin` 误用于 Image 直传 URL。

---

## 6. 上传防滥用链

`POST /api/upload-url` 顺序：

1. `validateUploadIntent`：文件名、MIME 白名单（JPEG/PNG/WebP/AVIF）、大小（≤10MB）、可选作品集 ID 格式；
2. **Turnstile**：Siteverify 必须 `success === true`，`action === "upload"`，`hostname === request host`；缺少 secret → 503；失败 → 403 `TURNSTILE_FAILED`；
3. 解析当前操作者（Access 用户或匿名 `usr_guest`）；如带 `collectionId`，必须是 `approved` 作品集；
4. **边缘 Rate Limiting**：`env.UPLOAD_RATE_LIMITER.limit({ key: "upload:" + ip })`，wrangler 配置为 5 次 / 60s；超过 → 429 + `Retry-After`。它是按 Cloudflare 节点、最终一致的近似限制；
5. **D1 持久配额**：`ip_hash = sha256(IP_HASH_SALT + ":" + ip)`（`IP_HASH_SALT` 缺失 → 503）；用一条 `INSERT … ON CONFLICT DO UPDATE … WHERE count < limit RETURNING count` 原子预留当日名额；默认 30 / UTC 日；超限 → 429 `DAILY_QUOTA_EXCEEDED`；
6. **Images** `createDirectUpload({ metadata: { ownerId, collectionId, source, filename }, creator: ownerId, requireSignedURLs: false, expiresIn: 600 })`；若上游创建失败，回补配额 `count = max(count - 1, 0)`，返回 502；
7. 返回 `uploadURL`、`imageId`、`expiresIn`、`images`。不返回任何 API Token。客户端直接以 `multipart/form-data`、字段 `file` POST 到 `uploadURL`。

说明：

- 配额在生成直传 URL 时消耗（即“已验证上传尝试”），不取决于用户是否最终完成直传；这防止用直传 URL 反复空转占用资源。
- 配额按 IP 哈希，不按用户，匿名与登录用户共用同一个 IP 配额桶；NAT/校园网共享出口的用户会共享每日 30 次额度，可通过 `UPLOAD_DAILY_LIMIT` 调整。
- 不在 D1 保存原始 IP；哈希盐应作为 secret 管理并定期轮换。

`POST /api/photos/confirm`：

- 仅接受 JSON 元数据，字段长度/字符/日期/EXIF 白名单校验；
- `actor = Access 用户 ?? usr_guest`；`IMAGES.hosted.image(imageId).details()` 必须存在且非 draft；`metadata.ownerId === actor.id`；
- `image_id` 唯一防重复确认：`INSERT … ON CONFLICT(image_id) DO NOTHING`，0 行变更返回 409 `PHOTO_ALREADY_CONFIRMED`；数据库异常返回 500 `PHOTO_INSERT_FAILED`，不再误报为重复确认；
- 写入 `status='pending'`、`review_note=NULL`、`reviewed_by=NULL`；
- `waitUntil` 归档；即使归档失败，照片记录仍有效，`r2_key` 为 NULL 可重试，不会产生假归档标记。

---

## 7. 数据与输出完整性

- **状态机**：审核接口只处理 `WHERE id = ? AND status = 'pending'`；已处理对象再次操作返回 409 `ALREADY_REVIEWED`。状态更新和 `review_actions` 插入在同一个 D1 batch 中；日志插入通过 `INSERT … SELECT … WHERE EXISTS (匹配本次状态/审核人/时间)` 条件化，避免更新未生效却写入假日志。
- **首页唯一谓词**：`GET /api/collections/featured` 固定 `WHERE c.featured = 1 AND c.status = 'approved' ORDER BY c.featured_order ASC, c.created_at DESC LIMIT 12`。管理员写路径不改变这个查询。
- **管理员写路径集中**：`featured` / `featured_order` 的写入只在 `routes/admin.ts` 的 `handleAdminFeaturedPatch` 与 `handleAdminReorder`；审核路由的 UPDATE 语句只更新 `status`（collections）或审核字段（photos）。
- **数据库约束**：`CHECK (featured = 0 OR status = 'approved')`、`featured IN (0,1)`、`featured_order >= 0`、`upload_quota.count >= 0`、`exif_json` 的 `json_valid`、外键和唯一约束（`email`、`slug`、`image_id`、`(ip_hash, day)`）。
- **公开关联泄露**：`PHOTO_PUBLIC_SELECT` 只在作品集 `status='approved'` 时连接并返回 collection 引用；已通过照片若属于未发布作品集，不会把未发布作品集的标题/slug 暴露在 `/api/photos`。
- **XSS**：React 默认转义所有文本；没有 `dangerouslySetInnerHTML`；上传的标题/简介/EXIF 不会作为 HTML 写入。图片 ID/slug 经正则校验后才拼入 URL。CSP 作为第二道防线。
- **SQL 注入**：所有用户值参数化；动态表名/列名只来自代码内校验后的白名单（`photo`/`collection`）；`LIMIT` 用整数校验后绑定；排序 `ORDER BY` 是固定 SQL 片段。
- **SSRF**：Worker 仅向两个固定 Cloudflare 端点发送 fetch：Siteverify 和 Access JWKS（由 `TEAM_DOMAIN` 决定，配置来自管理员环境，不是用户输入）；不抓取用户提供的 URL。
- **API 错误**：统一中文消息与错误码；不返回堆栈、SQL、token 或上游原始响应体；未捕获错误只返回泛化 500 并写 `console.error` 供 Workers Logs 查看。

---

## 8. 浏览器侧安全

- `public/_headers` 对所有静态响应设置 CSP、`X-Content-Type-Options`、`Referrer-Policy`、`Permissions-Policy`；没有内联脚本，`script-src 'self' https://challenges.cloudflare.com`。
- 前端不从 `localStorage` 读取或保存 token；Turnstile token 只在组件内存 state；Access 会话由 Cloudflare 的 cookie 管理。唯一的 localStorage 键 `terra-lens:dev-email` 只在本地开发身份切换时写入，Worker 仅在 loopback + development 条件下读取。
- 外部链接只有演示署名文档（Markdown，不在运行时加载）。页面无第三方分析、无外部字体 CDN、无社交嵌入。
- 敏感运维信息：`/api/config` 只返回 public site key 与限制；`/api/me` 只返回当前用户自己的邮箱/显示名/角色；管理员用户列表需要 admin 角色。
- 原生 `<dialog>` 负责模态焦点圈闭与 Esc；关闭后浏览器恢复焦点到触发按钮；未手写 `role="dialog"` 或手工 inert。

---

## 9. 已知限制与运维建议

1. **单一 Access AUD**：`POLICY_AUD` 只支持一个 audience tag。请把全部 6 条 Studio 路径放进同一个 Self-hosted Access 应用。若必须拆成多个应用，每个应用会签发不同 `aud`，需要扩展 Worker 支持多个 AUD（目前未实现）。
2. **Access Cookie 路径**：推荐单应用、关闭 Cookie Path Attribute；如果组织强制开启，`/review`、`/admin` 及各自 API 路径可能分别要求重新认证（API fetch 会跟随重定向到登录 HTML，导致请求失败），需调整为同路径或使用 Service Token 等方案。
3. **限流的最终一致性**：Rate Limiting binding 是节点本地、近似计数；D1 每日配额弥补跨节点/跨时间的滥用，但不是毫秒级硬限流。需要严格每 IP 每秒/全局限流时，应叠加 Cloudflare WAF Rate Limiting 规则或 Durable Object。
4. **Turnstile 重放窗口**：Siteverify 的重放检测是最终一致的；短时间并发重放理论上可能都成功。配额预留在生成直传 URL 时即消耗，Images 每个 URL 仅一次有效，降低了重放收益。
5. **R2 归档失败没有自动重试队列**：`waitUntil` 归档失败只写日志并保留 `r2_key=NULL`；上线后可在 Cron Trigger / Queues 中扫描 `r2_key IS NULL AND image_id NOT LIKE 'demo:%'` 的照片重试。当前版本不包含该后台任务，避免引入题面未要求的基础设施。
6. **无上传者账号体系**：普通访客/摄影者没有登录，上传统一归属 `usr_guest`；审核员在卡片上看到的是提交账号（匿名访客或 Access 用户）。若需要摄影者自助管理，需要新增面向投稿者的 Access 应用与所有权校验。
7. **演示种子非生产数据**：`seeds/demo.sql` 是清空型 seed，仅用于演示/测试；正式上线请勿在含真实数据的 D1 执行。
8. **管理员访问撤销**：`DELETE /api/admin/reviewers/:id` 只改 D1；如果被撤销者仍在 Access Allow 策略内，仍可登录 Studio，只是 Worker 会拒绝审核/管理 API。需要同步调整 Access Allow 规则（或使用 IdP Group + SCIM 自动化）。
9. **CSP `style-src 'unsafe-inline'`**：React 内联样式与 `view-transition-name` 需要；脚本侧没有 `unsafe-inline` / `unsafe-eval`。未来可迁移 nonce/hash 样式，但会显著增加复杂度。
10. **RAW 原件**：未实现（题面为可选）。不要把它当作已支持；现有白名单明确拒绝 RAW/HEIC。
11. **兼容预览配置不是隔离环境**：`wrangler.preview.jsonc` 与 `wrangler.jsonc` 共用同名 Worker `terra-lens`、同一个 D1 与 workers.dev 路由，Worker 也没有只读模式；`npm run deploy:preview` 会覆盖同名 Worker 配置。安全预览必须另设 Worker 名称、独立 D1 与独立 workers.dev 子域，不要在含真实数据的实例上运行。
12. **匿名上传的确认归属**：所有匿名上传的 `metadata.ownerId` 都是 `usr_guest`；`imageId` 高熵且经直传 URL 下发，但任何获得该 `imageId` 与直传 URL 的人理论上可抢先 confirm。彻底绑定需要服务端一次性 nonce 与表结构变更，当前未引入迁移。
13. **限流位置与 confirm**：Turnstile 与 `UPLOAD_RATE_LIMITER` 仅覆盖 `/api/upload-url`，confirm 没有独立限流；为不改变现有配额/速率语义，本轮未重排顺序或新增限流器。高流量部署建议把边缘限流提前，并为 confirm 增加单独规则。
14. **预审图片 URL**：Images 直传使用 `requireSignedURLs: false`，预审/未通过图片的投递 URL 一旦被持有即可访问（依赖高熵 imageId，不进入公开 API）。如需严格保密预审素材，应改为签名 URL 并调整客户端展示链路。
