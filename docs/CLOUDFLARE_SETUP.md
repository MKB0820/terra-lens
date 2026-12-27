# Terra Lens · Cloudflare 从零部署与 Access 配置

本文把 Terra Lens 从空账号跑到线上完整可用。所有运行时能力都落在 **单个 Worker + Static Assets** 上，不使用 Pages。

> 命令默认在项目根目录执行。PowerShell 设置临时环境变量的写法见各节；不要把 API Token、Turnstile Secret、IP 哈希盐写进仓库或 `wrangler.jsonc`。

---

## 0. 前置条件

- 一个 Cloudflare 账号，已在 Dashboard 完成 **R2** 订阅开通（免费额度也需先完成 checkout）、启用 **Images**（托管图片需要付费 Images 计划，按存储/投递计费）与 **Zero Trust**（开通时 Cloudflare 会要求绑定付款方式，Free 计划最高 50 用户）。
- 一个接入 Cloudflare 的域名（Access 的 Self-hosted 应用要求域名在账号的 Active Zone 中；生产环境请为 Worker 绑定 Custom Domain，例如 `terra-lens.example.org`）。`workers.dev` 子域不能直接作为路径级 Self-hosted Access 的域名。
- Node.js 22+、npm；本机已 `npx wrangler login`（或设置 `CLOUDFLARE_API_TOKEN` 供 Wrangler 使用）。
- 一个 HTTPS 的公网访问地址（Custom Domain 推荐）。

先安装依赖并跑通本地（可选但推荐）：

```bash
npm install
cp .dev.vars.example .dev.vars   # PowerShell: Copy-Item .dev.vars.example .dev.vars
npm run setup:local
npm run dev                       # http://127.0.0.1:8788
```

本地模式用 `.dev.vars` 的 `ENVIRONMENT=development` + `DEV_*_BYPASS=true` 绕过 Access/Turnstile；它只在 loopback 主机生效。生产配置不要设置这些变量。

---

## 1. 创建 D1 与 R2，写入 D1 database_id

```bash
npx wrangler login
npx wrangler d1 create terra-lens-db
```

把输出里的 `database_id` 写进 [`wrangler.jsonc`](../wrangler.jsonc)：

```jsonc
"d1_databases": [
  {
    "binding": "DB",
    "database_name": "terra-lens-db",
    "database_id": "在此填入真实 UUID",
    "migrations_dir": "migrations"
  }
]
```

创建 R2 bucket：

```bash
npx wrangler r2 bucket create terra-lens-uploads
```

R2 绑定名保持 `UPLOADS`，bucket 名称保持 `terra-lens-uploads`（或同步修改 `wrangler.jsonc`）。`r2_buckets` 中不配置公网访问；这些是归档原件，不直接对外服务。

应用迁移：

```bash
npx wrangler d1 migrations apply DB --remote
```

**可选 · 仅用于展示环境的演示数据**：`seeds/demo.sql` 会先 `DELETE` 所有业务表再插入演示档案。已上线或已有真实数据时绝对不要执行：

```bash
# 仅在全新的展示环境按需执行一次
npx wrangler d1 execute DB --remote --file seeds/demo.sql
```

### R2 生命周期（可选）

题面提到“30 天后转 IA 可选”。在 R2 中为 `terra-lens-uploads` 添加生命周期规则前，请确认归档原件的保留策略与成本要求：

- 若只需要保留近期原件，可为 `originals/` 前缀添加 30 天转 Infrequent Access 的规则（Cloudflare 控制台 → R2 → 该 bucket → Settings → Object lifecycle rules；或 Terraform / API）。
- 本项目不默认附加生命周期规则，以免误删或产生意外的最小存储时长费用；不改规则不影响任何功能。
- 如果还有 RAW 原件需求：本项目的 Images 直传白名单是 JPEG/PNG/WebP/AVIF，**不支持** RAW；可选扩展是客户端用 R2 的 S3 预签名直传（不经过 Worker），再在 `photos` 中记录另一个 `r2_raw_key` 并补充校验/配额，本仓库未实现该扩展，避免伪造能力。

---

## 2. 打开 Cloudflare Images 并取得 Account Hash

1. Cloudflare Dashboard → **Images / Hosted Images**，确认已订阅带存储的 Images 计划。
2. 在 **Developer Resources** 或 Hosted Images → Delivery 页面复制 **Account Hash**（例如 `ZWd9g1K7eljCn_KDTu_MWA`，不是 Account ID）。
3. 在 [`wrangler.jsonc`](../wrangler.jsonc) 的 `vars` 设置：

```jsonc
"IMAGES_DELIVERY_BASE": "https://imagedelivery.net/<ACCOUNT_HASH>",
"IMAGE_DELIVERY_MODE": "named"
```

交付 URL 形如：

```text
https://imagedelivery.net/<ACCOUNT_HASH>/<IMAGE_ID>/thumb
https://imagedelivery.net/<ACCOUNT_HASH>/<IMAGE_ID>/card
https://imagedelivery.net/<ACCOUNT_HASH>/<IMAGE_ID>/hero
```

Worker 通过 `IMAGES` binding 调用 `createDirectUpload()`、`details()`、`bytes()`，**运行时不需要任何 Cloudflare API Token**。

> 本地 `wrangler dev` 使用 Images 绑定自带的离线 mock；不需要设置 `IMAGES_DELIVERY_BASE`，Worker 会使用 `/__cf_local/imagedelivery/...`。如果希望本地直接写真实 Images 账号，可在 `images` 绑定里加 `"remote": true`（会影响真实计费，谨慎使用）。

---

## 3. 配置 Cloudflare Images

### 3.1 创建三个预定义命名变体

创建一个仅用于开通资源的 API Token：权限 **Images: Read + Images: Write**（不要给运行时 Worker 使用）。然后运行脚本：

```bash
# macOS / Linux
CLOUDFLARE_ACCOUNT_ID=<account_id> CLOUDFLARE_API_TOKEN=<token> npm run provision:images

# PowerShell
$env:CLOUDFLARE_ACCOUNT_ID="<account_id>"
$env:CLOUDFLARE_API_TOKEN="<token>"
npm run provision:images
```

脚本调用 `GET/POST/PATCH /accounts/{account_id}/images/v1/variants`，幂等创建或更新：

| 变体名 | 宽度上限 | fit | metadata | 公开访问 |
|---|---|---|---|---|
| `thumb` | 400px | `scale-down` | `none` | `neverRequireSignedURLs: true` |
| `card` | 1200px | `scale-down` | `none` | 同上 |
| `hero` | 2400px | `scale-down` | `none` | 同上 |

高度设为 `9999`（Cloudflare 允许的最大值）并配合 `scale-down`，这样竖图、横图都只受宽度上限约束并保持比例。

### 3.2 自动输出 AVIF / WebP 与 75 / 82 / 88 质量参数

Cloudflare 托管图片（Hosted Images）会按请求的 `Accept` 自动输出 AVIF → WebP → 原格式；托管图片的默认格式行为就是 `format=auto`。命名变体 URL（`/thumb`、`/card`、`/hero`）不需要、也不支持追加 `?format=auto`。

需要特别说明的是：**Cloudflare Images 的命名变体 API（`images/v1/variants`）目前没有 `quality` 字段**，只有 `fit / width / height / metadata`。因此：

- **默认 `IMAGE_DELIVERY_MODE=named`**：使用 `thumb / card / hero` 命名变体；AVIF/WebP 自动协商；质量由 Cloudflare 自动决定。这严格使用了预定义命名变体，但不能声称精确指定了 q=75/82/88。
- **需要精确质量 75 / 82 / 88**：开启 **Flexible variants**，并将 Worker 切到 flexible 模式：

```bash
# macOS / Linux
FLEXIBLE_VARIANTS=true CLOUDFLARE_ACCOUNT_ID=<account_id> CLOUDFLARE_API_TOKEN=<token> npm run provision:images

# PowerShell
$env:FLEXIBLE_VARIANTS="true"
npm run provision:images
```

把 `wrangler.jsonc` 中 `"IMAGE_DELIVERY_MODE"` 改为 `"flexible"`（或 Dashboard → Workers → terra-lens → Settings → Variables）。Worker 会把 `thumb/card/hero` 映射为：

```text
.../<imageId>/w=400,q=75,fit=scale-down,f=auto
.../<imageId>/w=1200,q=82,fit=scale-down,f=auto
.../<imageId>/w=2400,q=88,fit=scale-down,f=auto
```

这三条 URL 由 [`src/worker/images.ts`](../src/worker/images.ts) 的 `buildImageUrls` 统一生成，客户端 `<img srcset sizes>` 不需要改。

注意：

- Flexible variants 不能用于启用了 `requireSignedURLs` 的图片；Terra Lens 的直传均为公开变体（`requireSignedURLs: false`），所以可用。
- 如果开启了 Cloudflare 的图片访问限制或自定义域名，请确保 `imagedelivery.net` 仍可访问，或同步调整 `public/_headers` 的 CSP `img-src` 与 `IMAGES_DELIVERY_BASE`。
- 这个取舍也写在 README 的 §3.2，代码与开通脚本都以真实 API 为准，而不是假设存在 `options.quality`。

### 3.3 上传与归档数据流

1. `POST /api/upload-url` 调 `env.IMAGES.hosted.createDirectUpload({ metadata: { ownerId, collectionId, source: "terra-lens", filename }, creator: ownerId, expiresIn: 600 })`；
2. 返回 `uploadURL` 与 `imageId`（未来 ID）；浏览器直接把 `FormData`（字段 **`file`**）POST 到 `uploadURL`；
3. `POST /api/photos/confirm` 调 `env.IMAGES.hosted.image(imageId).details()`：必须存在且 `draft !== true`，`metadata.ownerId` 必须等于当前操作者（Access 用户或匿名 guest 档案）；
4. 写入 `photos(status='pending')`，`ctx.waitUntil()` 调 `image(imageId).bytes()`，把返回流直接 `UPLOADS.put("originals/<imageId>", stream)`，成功后回填 `photos.r2_key`。归档失败不会阻塞确认，`r2_key` 保持 NULL，可重试。

Worker 从未读取客户端上传的文件体；任何 `POST /api/photos/confirm` 的请求体都只有 JSON 元数据。

---

## 4. 创建 Turnstile Widget（Managed 模式）

1. Dashboard → **Turnstile** → **Add widget**。
2. Hostname 添加你的生产域名（如 `terra-lens.example.org`）。如果使用 `*.workers.dev` 预览，同时添加对应 hostname。
3. Widget Mode 选择 **Managed**。
4. 复制 **Site Key** 和 **Secret Key**。
5. 在 `wrangler.jsonc` 设置公开 Site Key：

```jsonc
"vars": {
  "TURNSTILE_SITE_KEY": "0x4AAAAAAA...",
  ...
}
```

6. 注入 Secret（**不要写入配置文件**）：

```bash
npx wrangler secret put TURNSTILE_SECRET
```

7. 注入 32 字节以上随机 IP 哈希盐：

```bash
# PowerShell 生成随机值示例
$salt = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
npx wrangler secret put IP_HASH_SALT
# 粘贴上面的 $salt
```

Worker 校验规则（[`src/worker/turnstile.ts`](../src/worker/turnstile.ts)）：

- `POST https://challenges.cloudflare.com/turnstile/v0/siteverify`，10 秒超时；
- 必须同时满足 `success === true`、`action === "upload"`、`hostname === new URL(request.url).hostname`；
- 前端显式渲染时传 `action: "upload"`；token 不落地、不写日志；每次提交尝试后调用 `turnstile.reset()`；
- Siteverify 的 `remoteip` 使用 `CF-Connecting-IP`；
- 本地 loopback 开发且 `DEV_TURNSTILE_BYPASS=true` 时接受专用字面量 `dev-bypass`，生产配置中不设置该变量。

Turnstile token 有效期 300 秒；重放检测最终一致，因此项目还叠加边缘限流 + D1 持久配额，而不是只依赖 token。

---

## 5. 创建 Cloudflare Access 应用（Self-hosted，Allow-list）

> 必须使用绑定到 Worker 的 **Custom Domain** 进行这一步。参考：[Application paths](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/app-paths/)、[Validate JWTs](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)。

1. Zero Trust Dashboard → **Access controls → Applications → Add an application → Self-hosted**。
2. 命名，例如 `Terra Lens Studio`。
3. 在 **Destinations / Public hostnames** 中添加同一个域名下的多条路径（使用“Add public hostname / Add destination”；全部放在**同一个** Access 应用里，共享一个 AUD）：

   | 类型 | 域名 + 路径 |
   |---|---|
   | SPA | `terra-lens.example.org/review` |
   | SPA 子路径 | `terra-lens.example.org/review/*` |
   | Studio 会话引导与审核 API | `terra-lens.example.org/api/review/*` |
   | SPA | `terra-lens.example.org/admin` |
   | SPA 子路径 | `terra-lens.example.org/admin/*` |
   | 策展与审核员管理 API | `terra-lens.example.org/api/admin/*` |

   **注意**：`/review/*` 通常不匹配没有尾斜杠的 `/review`，`/admin/*` 同理；务必同时添加精确路径和通配路径。`/api/review/*` 务必包含，它是 Studio 身份引导 `/api/review/me` 与审核接口的 Access 入口。
4. **Policy**：
   - Action：**Allow**。
   - Include：指定邮箱域（例如 `Emails ending in @your-org.org`）和/或 IdP Group（例如 `terra-lens-reviewers`）。
   - 不要添加 `Everyone`、`Bypass` 或公开路径覆盖到以上 Studio 路径。
   - 需要更严格时可再加一条 `Deny` 针对特定邮箱组；Allow-list 之外的身份天然无法通过 Access。
   - Cloudflare Access 是默认拒绝模型：没有匹配的 Allow 规则就不会放行。
5. **Session / Cookie 设置**：
   - 推荐保持 **Cookie Path Attribute = 关闭**（默认）。这个单一应用覆盖 `/review`、`/admin` 及两套 API 路径；如果开启 Cookie Path，会按路径拆分 `CF_Authorization`，造成在 SPA 与 API 之间反复认证的体验问题。
   - 会话时长按组织安全策略设置（如 8h–24h）。
6. 保存后，在应用 **Additional settings / Overview** 复制 **Application Audience (AUD) Tag**（一串十六进制）。
7. 在同一应用里**不要再为 `/api/me` 添加保护路径**：公共首页会调用 `/api/me`，它必须对访客开放；Studio 页面改为调用受 `/api/review/*` 保护的 `/api/review/me`。详细原因见 [SECURITY.md](./SECURITY.md#4-access-会话引导为什么需要-apireviewme)。

### 5.1 配置 Worker 验证 Access JWT

在 `wrangler.jsonc` 的 `vars` 设置：

```jsonc
"TEAM_DOMAIN": "https://<your-team-name>.cloudflareaccess.com",
"POLICY_AUD": "在此填入该 Access 应用的 AUD Tag",
"BOOTSTRAP_ADMIN_EMAILS": "you@your-org.org"
```

`TEAM_DOMAIN` 必须与 Access JWT 的 `iss` 完全一致（`https://<team>.cloudflareaccess.com`，无尾部斜杠）。Worker 在 [`src/worker/auth.ts`](../src/worker/auth.ts) 中：

- 从 `Cf-Access-Jwt-Assertion` 请求头读取 token（不依赖前端可伪造的 header；Access 在边缘会覆盖它）；
- 用 `jose` 的 `createRemoteJWKSet(new URL(`${TEAM_DOMAIN}/cdn-cgi/access/certs`))` 获取并缓存公钥（处理 Access 6 周密钥轮换）；
- `jwtVerify(token, JWKS, { issuer: TEAM_DOMAIN, audience: POLICY_AUD, algorithms: ["RS256"] })`；
- 从验签后的 `email` / `name` 在 D1 做 upsert（默认 `visitor`；`BOOTSTRAP_ADMIN_EMAILS` 中的邮箱自动成为 `admin`）；
- `requireRole(request, env, "reviewer" | "admin")` 对每条审核/管理 API 再查 D1 角色并返回 401/403。

**只配置 Access 而不配置 `TEAM_DOMAIN`/`POLICY_AUD` 会让 Studio API 返回 503 `ACCESS_NOT_CONFIGURED`；这是有意 fail-closed。**

### 5.2 首位管理员与审核员

- 推荐在部署前设置 `BOOTSTRAP_ADMIN_EMAILS` 为首位管理员的 Access 邮箱（可逗号分隔多人）。该邮箱首次通过 Access 访问 Studio 时，D1 中会自动 upsert 为 `admin`。
- 如果事先没设置：让该邮箱先访问一次受 Access 保护的 `/review` 或 `/admin/featured`（会生成 `users` 行，默认 `visitor`），然后用 D1 控制台或 `wrangler d1 execute DB --remote --command "UPDATE users SET role='admin' WHERE email='you@your-org.org';"` 提升。
- 管理员在 `/admin/featured` 的“审核员任命”里输入邮箱即可任命审核员（不存在则直接以 reviewer 角色建档），也可以撤销 reviewer。**撤销 D1 角色不会自动修改 Access Allow 策略**：如果撤销者仍在 Access 的 Allow 组/邮箱域中，他仍能登录受保护页面，只是 Worker 会以 403 拒绝审核/管理接口。若需要完全禁止登录，请同时在 Zero Trust 收紧 Allow 策略。
- 管理员角色不能通过审核员 API 被任命或撤销；由 bootstrap 名单 / D1 运维维护。

---

## 6. 应用变量与机密检查清单

### `wrangler.jsonc` → `vars`（公开或非机密）

| 变量 | 示例 | 说明 |
|---|---|---|
| `TURNSTILE_SITE_KEY` | `0x4AAAAAAA...` | Turnstile 公开 Site Key |
| `TEAM_DOMAIN` | `https://your-team.cloudflareaccess.com` | Access 团队域，作为 JWT issuer |
| `POLICY_AUD` | `a1b2c3...` | Access 应用 AUD（单一应用包含全部 Studio 路径） |
| `IMAGES_DELIVERY_BASE` | `https://imagedelivery.net/<hash>` | 生产必填；本地留空走 mock |
| `IMAGE_DELIVERY_MODE` | `"named"` / `"flexible"` | 命名变体或精确质量灵活变体 |
| `UPLOAD_DAILY_LIMIT` | `"30"` | 每 IP 哈希每日已验证上传配额 |
| `BOOTSTRAP_ADMIN_EMAILS` | `you@org.org` | 初始管理员邮箱，可逗号分隔 |
| `ENVIRONMENT` | `"production"` | 保持 production；本地 `.dev.vars` 覆盖为 development |

### Wrangler Secrets（`wrangler secret put`）

| Secret | 必需 | 说明 |
|---|---|---|
| `TURNSTILE_SECRET` | 是 | Turnstile Secret Key |
| `IP_HASH_SALT` | 是 | 32+ 字节随机值；缺失时上传接口 fail-closed（503） |

**不要**把 `TURNSTILE_SECRET`、`IP_HASH_SALT`、`DEV_AUTH_BYPASS`、`DEV_TURNSTILE_BYPASS` 或任何 Cloudflare API Token 写进 `wrangler.jsonc`。

---

## 7. 构建与部署

按题面命令（首次资源配置见上面章节）：

```bash
npm install
npm run build
wrangler d1 migrations apply DB --remote
wrangler r2 bucket create terra-lens-uploads
wrangler secret put TURNSTILE_SECRET
wrangler secret put IP_HASH_SALT
wrangler deploy
```

说明：

- `wrangler d1 create terra-lens-db` 必须在第一次 `migrations apply` 前执行，并把返回的 `database_id` 写入 `wrangler.jsonc`。
- `wrangler r2 bucket create terra-lens-uploads` 只需执行一次；若 bucket 已存在会返回冲突，可忽略。
- `npm run deploy` 等于 `npm run build && wrangler deploy`，不会自动应用远端迁移或注入 secret。
- [`wrangler.preview.jsonc`](../wrangler.preview.jsonc) 是无 R2 的兼容配置，**不是隔离的预览环境**：它与 `wrangler.jsonc` 使用相同的 Worker 名 `terra-lens`、同一个 D1 数据库和同一个 workers.dev 路由，Worker 也没有只读模式，`npm run deploy:preview` 会覆盖同名 Worker 的配置。需要安全预览时，请使用独立的 Worker `name`、独立的 D1 数据库与独立的 workers.dev 子域；不要在含真实数据的生产 Worker 上运行 `deploy:preview`。
- 为 Worker 绑定 Custom Domain（Dashboard → Workers → terra-lens → Settings → Domains & Routes → Add Custom Domain，或按需写 `routes`）；Access 的 Self-hosted 路径要求该域名在 Cloudflare Zone 中。
- 部署后在 Worker 的 **Settings → Variables and Secrets** 核对全部 vars/secrets 已生效（`wrangler.jsonc` vars 会在 deploy 时覆盖同名远端 vars；在 Dashboard 手工加的变量请同步回 `wrangler.jsonc`，以免下次 deploy 被清掉）。
- 建议开启 Workers Observability（配置已启用 `"observability": {"enabled": true}`），在 Workers Logs 查看 API 异常与 `[terra-lens]` 日志。

### 部署后验收

1. `https://你的域名/` → 首屏、作品集轮播加载正常（D1 为空时会显示“本期作品集正在策展中”）。
2. `https://你的域名/api/health` → `{"service":"terra-lens","status":"ok",...}`。
3. `https://你的域名/api/collections/featured` → 仅返回已通过且 featured 的作品集。
4. 直接访问 `https://你的域名/review` → 被 Access 重定向登录；用 Allow 组内邮箱登录后回到 `/review`，能看到待审队列（若 D1 里没有 pending 项会显示空队列）。
5. 用不在 Allow 策略中的邮箱访问 `/review` → 被 Access 拒绝（401/登录循环/拒绝页），而不是进入队列。
6. 公开访问 `/upload` → 填入测试图片与字段，完成 Turnstile 后提交 → D1 `photos` 出现 `pending` 记录，Cloudflare Images 里出现带 metadata 的图片，R2 `originals/<imageId>` 出现归档对象（`r2_key` 稍后回填）。
7. 用 reviewer 账号在 `/review` 通过该照片 → 公共首页“新近入档”/对应作品集可见；拒绝一条记录并确认公开 API 查不到它。
8. 用 reviewer 账号直接调用 `PATCH /api/admin/featured/<id>` → 403；用 admin 账号在 `/admin/featured` 切换 `featured`、拖拽排序，刷新首页轮播顺序相应变化。

---

## 8. CSP 与自定义域名

[`public/_headers`](../public/_headers) 通过 Workers Static Assets 的 `_headers` 解析（不会作为静态文件对外提供），对静态资源返回：

- `Content-Security-Policy`：`default-src 'self'`；脚本/帧/连接允许 `https://challenges.cloudflare.com`；`img-src 'self' data: blob: https://imagedelivery.net`；`connect-src 'self' https://challenges.cloudflare.com https://upload.imagedelivery.net`；`style-src 'self' 'unsafe-inline'`（React 内联样式和 `view-transition-name` 需要）；`font-src 'self' data:`；`form-action` 允许 `'self'` 与 Images 直传域名。
- `X-Content-Type-Options: nosniff`、`Referrer-Policy: strict-origin-when-cross-origin`、`Permissions-Policy` 禁用摄像头/麦克风/定位等。
- `/assets/*` 一年 immutable 缓存；`/demo/*` 7 天缓存。

如果你使用：

- Cloudflare Images 自定义投递域名（而不是 `imagedelivery.net`）：把该域名加入 `img-src`、`connect-src`（直传域）和 `form-action`，或收窄/替换对应条目；
- 国内 Turnstile 域名：将 `challenges.cloudflare.com` 替换为 `challenges.cloudflare-cn.com`，并让 Worker Siteverify 使用对应国内端点（当前实现使用全球端点）；
- 额外第三方字体/统计：请先评估是否符合“Cloudflare 原生、无第三方运行时服务”的项目约束，再修改 CSP。

API 响应由 Worker 生成，默认带 `Cache-Control: no-store` 与 `X-Content-Type-Options: nosniff`；`/api/*` 不套用 `_headers` 的 CSP（JSON 响应无关）。

---

## 9. 常见问题与排障

| 现象 | 可能原因与处理 |
|---|---|
| `/review` 登录后一直显示“这里需要审核员权限” | ① `/review` 未加入 Access 应用，或只有 `/review/*` 而漏了精确 `/review`；② `/api/review/*` 未加入 Access 应用，导致 `/api/review/me` 与 `/api/review/queue` 取不到 `Cf-Access-Jwt-Assertion`；③ `TEAM_DOMAIN` 末尾多了 `/` 或不是完整 `https://<team>.cloudflareaccess.com`；④ `POLICY_AUD` 填成了另一个 Access 应用的 AUD。检查 Worker Logs 里的 `[terra-lens]` 警告。 |
| 点击页脚“审核队列”没有登录就进了空白/首页 | 你使用的是 SPA 链接或缓存了旧 bundle。本项目页脚/头部/移动菜单的 Studio 入口是完整 `<a href="/review">`，会触发 Access；确认 `/review` 本身在 Access 应用路径内。 |
| `/api/me` 在公开页总是返回 guest，即使我登录过 Studio | 这是设计行为：`/api/me` 保持公开，不向公共页面发起 Access 挑战。Studio 页面使用受保护的 `/api/review/me` 读取身份。 |
| 上传返回 403 `TURNSTILE_FAILED` | 检查 Site Key/Secret 是否配对、Widget 是否 Managed、hostname 是否与访问域名一致（包括 `www.` 与裸域区别）、`action` 是否为 `upload`、token 是否过期/重复使用。错误详情的 `codes` 会给出 `action-mismatch` / `hostname-mismatch` / `timeout-or-duplicate` 等。 |
| 上传返回 503 `TURNSTILE_NOT_CONFIGURED` / `IP_HASH_SALT_NOT_CONFIGURED` | 忘记 `wrangler secret put TURNSTILE_SECRET` / `IP_HASH_SALT`，或没有重新 deploy。 |
| 上传 429 `RATE_LIMITED` | 边缘限流：同一 Cloudflare 节点、同一 IP 每分钟超过 5 次 `/api/upload-url` 尝试。等 60 秒。该限流是近似且分节点的。 |
| 上传 429 `DAILY_QUOTA_EXCEEDED` | 同一 IP 哈希当日（UTC）已完成 30 次配额预留。等待 UTC 次日，或管理员调整 `UPLOAD_DAILY_LIMIT`（注意这是全局变量，影响所有用户）。 |
| 直传成功但 confirm 报 `UPLOAD_OWNER_MISMATCH` | 生成直传 URL 时是匿名访客，confirm 时却带了另一位 Access 用户身份（或相反）。上传页保持同一身份/浏览器会话即可；不要中途切换身份。 |
| 确认后照片不在队列 | 检查 `photos.status` 是否为 `pending`；确认接口归属失败时不会插入；审核通过后会移出队列并出现在公开页面。 |
| 首页轮播不显示某作品集 | 首页只读 `featured=1 AND status='approved'`；确认管理员已在 `/admin/featured` 设为展示且首页重新加载。 |
| 首页或详情图片 404/裂图 | 检查 `IMAGES_DELIVERY_BASE` 是否含 Account Hash 且不带多余斜杠；命名变体 `thumb/card/hero` 是否已创建；`IMAGE_DELIVERY_MODE=flexible` 时是否已开通 Flexible variants。 |
| 本地 `wrangler dev` 无法创建 `miniflare-*` 目录或数据库报错 | 工作区/临时目录 ACL 限制。使用项目提供的 `npm run dev` / `npm run setup:local`（经 `scripts/local-wrangler.mjs` 把状态与 temp 放进 `.wrangler/`），不要直接裸跑 `wrangler dev`。 |
| 本地修改后页面还是旧版 | `wrangler dev` 在启动时快照 `dist/` 资产清单；修改前端后请重新执行 `npm run dev`（或重启 `npm run dev:worker`）。 |
| 测试 `page.goto` 返回 404 或资源清单错误 | 同上，重建 `dist/` 后重启本地 Wrangler。 |
| `npm run test:e2e` 用到浏览器启动失败 | 默认 `channel: "chrome"` 需要本机安装 Chrome。可 `npx playwright install chromium` 后设置环境变量 `PLAYWRIGHT_CHANNEL=`（空字符串）以使用 Playwright 自带 Chromium，或直接安装 Chrome。 |

---

## 10. 相关官方文档

- [Cloudflare Workers · Static Assets](https://developers.cloudflare.com/workers/static-assets/)
- [Static Assets · Configuration and Bindings（not_found_handling / run_worker_first）](https://developers.cloudflare.com/workers/static-assets/binding/)
- [Static Assets · Headers（`_headers`）](https://developers.cloudflare.com/workers/static-assets/headers/)
- [Manage hosted images with Workers（Images binding · createDirectUpload）](https://developers.cloudflare.com/images/storage/binding/)
- [Cloudflare Images · Direct Creator Upload](https://developers.cloudflare.com/images/storage/upload-images/direct-creator-upload/)
- [Cloudflare Images · Create predefined variants](https://developers.cloudflare.com/images/optimization/hosted-images/create-variants/)
- [Cloudflare Images · Make responsive images / srcset](https://developers.cloudflare.com/images/optimization/make-responsive-images/)
- [Cloudflare Images · Enable flexible variants](https://developers.cloudflare.com/images/optimization/hosted-images/enable-flexible-variants/)
- [Workers · Rate Limiting binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
- [Turnstile · Validate the token（Siteverify）](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)
- [Cloudflare One · Application paths](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/app-paths/)
- [Cloudflare One · Validate Access JWTs](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)
- [Cloudflare Workers · Cloudflare Access](https://developers.cloudflare.com/workers/configuration/cloudflare-access/)
