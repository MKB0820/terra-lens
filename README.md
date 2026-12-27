# Terra Lens

**大地无言，影像作证。** 一座关于野生世界的数字摄影博物馆：全幅摄影开场、编辑式画廊、专业作品档案与查看器，加上一个 Cloudflare 原生全栈后台。

> React 19 · Vite 8 · TypeScript · 原生 `<dialog>` / CSS 动效 · 局部悬停滚轮交互（展览卡片带 + 新近入档横向卡片带）· 无 Lenis、无 GSAP  
> Cloudflare Workers + Static Assets · D1 · R2 · Cloudflare Images（Direct Creator Upload）· Turnstile · Rate Limiting · Zero Trust Access

## 界面预览（当前重构后的实际截图）

| 首页 · 全幅摄影开场 | 探索影像 · 1–5 列瀑布画廊 |
|---|---|
| ![首页](docs/previews/home.jpg) | ![探索影像](docs/previews/explore.jpg) |
| **策展专题索引** | **专题详情 · 数字展览** |
| ![策展专题](docs/previews/collections.jpg) | ![专题详情](docs/previews/collection.jpg) |
| **作品档案 · 数字展厅** | **全屏查看器** |
| ![作品档案](docs/previews/artwork.jpg) | ![全屏查看器](docs/previews/lightbox.jpg) |
| **全站搜索 · Ctrl/⌘+K** | **审核队列 · 审核员** |
| ![搜索](docs/previews/search.jpg) | ![审核队列](docs/previews/review.jpg) |
| **首页策展台 · 管理员** | **移动端 · 首屏** |
| ![首页策展台](docs/previews/admin.jpg) | ![移动端首页](docs/previews/mobile-home.jpg) |
| **移动探索 / 筛选抽屉** | **移动全屏查看器（照片优先）** |
| ![移动探索](docs/previews/mobile-explore.jpg) | ![移动查看器](docs/previews/mobile-lightbox.jpg) |
| **本期展览 · 恢复的悬停滚轮卡片** | **本期展览 · 切到下一场展览** |
| ![本期展览滚轮卡片](docs/previews/exhibitions-wheel.jpg) | ![本期展览第二场](docs/previews/exhibitions-wheel-2.jpg) |
| **页脚 Terra Lens · 静止** | **页脚 Terra Lens · 指针附近块位移** |
| ![页脚大字静止](docs/previews/footer-wordmark.jpg) | ![页脚大字指针位移](docs/previews/footer-hover.jpg) |
| **移动端 · 本期展览触摸滑动** | **移动端 · 页脚大字适配** |
| ![移动端本期展览](docs/previews/mobile-exhibitions.jpg) | ![移动端页脚](docs/previews/mobile-footer.jpg) |
| **新近入档 · 等尺寸横向卡片带** | **新近入档 · 鼠标滚轮横滚后** |
| ![新近入档横向卡片带](docs/previews/recent-gallery.jpg) | ![新近入档横滚后](docs/previews/recent-gallery-scrolled.jpg) |
| **移动端 · 新近入档触摸滑动** | |
| ![移动端新近入档](docs/previews/mobile-recent.jpg) | |

更多截图：[筛选抽屉](docs/previews/mobile-filter.jpg)。设计体系见 [docs/DESIGN.md](docs/DESIGN.md)；完整重构交付报告（理念、文件清单、组件、交互、测试、性能、限制、后端诉求）见 **[docs/REDESIGN.md](docs/REDESIGN.md)**。

---

## 1. 这次重构实现了什么

- **首页 The Living Archive**：真实精选封面满屏轮播（7s 自动、850ms 交叉淡入、极轻缩放、上一/下一、进度、暂停/播放、悬停/焦点/页面隐藏暂停、方向键、触摸横滑、后续图预载、reduced-motion）；下方“本期展览”“新近入档”“按自然索引”“观看之道”“投稿邀请”采用错落编辑构图，所有入口进入真实数据页面。
- **全站滚动文字浮现**：所有公共内容区的标题与文案（首页各厅、探索、策展专题、展览/作品详情、上传说明、404、页脚文案）绑定 CSS `view()` 滚动进度时间轴：向下滑入视口时随滚动逐渐上移显影，回到顶部后再次向下会重播；`prefers-reduced-motion` 下静态可读，不支持 view() 的浏览器使用可逆 IntersectionObserver 回退；Studio 工作台与表单控件保持稳定。
- **本期展览 · 悬停滚轮卡片（恢复旧版交互并改造）**：卡片带只由真实鼠标 `pointermove` 激活；进入后滚轮逐场切换卡片（单次手势锁 + 惯性静默门槛）。在最后一场继续向下滚时不再拦截，页面自然向下滚动；在第一场继续向上滚同理交给页面（线性、无无限克隆）。悬停/焦点、进度点、上一场/下一场、键盘方向键/Home/End、触摸原生横向滚动与滚动捕捉、`aria-live` 与 reduced-motion 全部支持。
- **新近入档 · 等尺寸横向卡片带**：五帧最新公开影像改为统一 `400×421` 桌面 / `300×345` 移动端的长方形卡片（3:2 封面 + 统一说明区），横向排列、右缘露出下一张。鼠标悬停在卡片带（含底部控制条）内时，上下滚动鼠标都会被拦截并 1:1 转成横向滚动；到左右尽头也不会漏滚到页面，移出该区域后页面恢复纵向滚动。原生横向滚动容器 + 触摸 `scroll-snap`；上一张/下一张箭头、聚焦卡片带后的 ←/→/Home/End、进度轨与滚动结束后的 `aria-live` 状态播报，整张卡片是可访问的真实作品链接。卡片内文案保持稳定可读，不参与纵向滚动浮现（避免底部文字在横向浏览时被裁切/半透明）。
- **页脚 Terra Lens 指针场**：桌面悬停大字标并在其上移动鼠标时，大字被切成细块，鼠标附近的块发生水平位移（伴随很小纵向漂移），位移幅度随到指针的径向距离平滑衰减；鼠标离开后能量回落至静止。Canvas 2D 仅绘制文字像素、只在指针激活时逐帧工作；触摸/减少动态效果下保持静态 DOM 大字并适配宽度。
- **探索画廊 `/explore`**：1–5 列有序瀑布（保持真实宽高比、稳定占位）；关键词/作品集/摄影师/物种/地点/仅首页精选/排序；桌面吸顶筛选条、≤1250px 底部筛选抽屉；已选 chips、单删/清空、数量播报、URL 同步、前进后退；加载更多；骨架、空、错误、旧结果刷新；照片加载失败占位与重试。
- **策展专题 `/collections` 与 `/collections/:slug`**：所有已通过专题的真实索引与统计；展览刊头、整幅封面、错落展签、真实 EXIF、全屏查看（以本专题为上下文）、上一帧/下一帧、返回与投稿入口。
- **单幅作品数字展厅 `/photos/:id`**：contain 主图保留原比例、侧栏档案可折叠、纯影像模式、完整 EXIF/画幅/日期/专题、真实关联作品、上下帧、分享（Web Share / 剪贴板）。
- **全屏查看器**：原生 dialog、方向键、上一/下一、双击/按钮/滚轮/双指缩放、放大后限位拖动平移、未放大时触摸横滑切换、重置、信息栏、加载态/错误重试、相邻高分辨率预载、工具栏空闲淡出但焦点在内不隐藏、退出常驻、关闭恢复滚动与焦点。
- **命令面板搜索**：`Ctrl/⌘+K`、按钮、移动全屏入口；150ms 防抖；真实匹配并高亮；摄影作品/策展专题/生态索引分组；↑↓/Enter/Esc/遮罩；历史 localStorage 与清空；加载/无结果/错误态。
- **上传、审核、策展全部保留**：原 Turnstile→限流/配额→Images 直传→confirm→R2 归档流程原样；新增上传离开未保存提醒与成功滚动修复；Turnstile 脚本仅上传表单实际挂载时按需加载。审核队列与首页策展台功能不变，视觉与公共站统一。
- **工程与性能**：Home 外的路由全部按需分包；SearchDialog / Lightbox / Turnstile 按需加载；Noto Serif SC 子集字体自托管；首页下方区域 `content-visibility:auto`；图片 `srcset`/`sizes`、真实比例、Hero 高优先级、其余懒加载；共享 archive 读取层 30s 缓存 + generation 防旧结果覆盖。
- **原生滚动**：移除 Lenis、GSAP 与 ScrollTrigger，以及全站滚动劫持。仅两处局部响应悬停/移动时的滚轮：①“本期展览”卡片带在真实鼠标移动进入后逐场切换，到最后一场继续向下（或第一场继续向上）即交还页面；②“新近入档”卡片带在悬停时把向下/向上滚轮转成横向滚动且不滚动页面，移出后恢复页面滚动。其余滚动全部交给浏览器；每个 history entry 保存滚动位置并在返回时恢复。

## 2. 技术栈与目录

```text
terra-lens/
├─ wrangler.jsonc / wrangler.preview.jsonc   # 完整配置 / 无 R2 的兼容部署配置（共享同名 Worker 与 D1，不是隔离预览）
├─ package.json / package-lock.json / vite.config.ts / tsconfig*.json
├─ index.html                                 # SPA 壳（不预载 Turnstile 脚本）
├─ migrations/0001_init.sql                   # D1 全部表、CHECK、外键、索引（本轮未改）
├─ seeds/demo.sql + ATTRIBUTION.md            # 演示档案 + 影像来源（本轮未改）
├─ scripts/
│  ├─ provision-images.mjs                    # 幂等创建 Images 命名变体
│  ├─ local-wrangler.mjs                      # 本地 Wrangler 状态/临时目录收进工作区
│  └─ test-server.mjs                         # Playwright 独立构建+迁移+seed+启动服务
├─ public/
│  ├─ _headers                                # CSP、安全头、/assets /fonts /demo 缓存
│  ├─ fonts/                                  # Noto Serif SC 子集 WOFF2 ×2 + OFL 许可
│  ├─ demo/                                   # 25 个主题 × 400/1200/2000px 演示图
│  └─ favicon.svg / robots.txt
├─ src/
│  ├─ shared/types.ts                         # 前后端共享 DTO 与常量（本轮未改）
│  ├─ worker/                                 # Worker API、Access、Turnstile、Images、D1
│  └─ client/
│     ├─ main.tsx / App.tsx                   # React 入口；Home 同步、其余 lazy 路由
│     ├─ context/SiteContext.tsx              # 公共 /api/me，Studio /api/review/me（保留）
│     ├─ lib/
│     │  ├─ archive.ts                        # 公开档案只读模型 + 纯函数筛选/排序/分面/关联
│     │  ├─ turnstile.ts                      # Turnstile 脚本按需注入
│     │  ├─ api.ts / collectionCache.ts / format.ts / image.ts
│     ├─ hooks/                               # useArchive / useScrollLock / useDebouncedValue / useMedia / useApi / usePageTitle
│     ├─ components/
│     │  ├─ SiteHeader / SiteFooter / Layout  # 新导航、页脚、条件 Studio chrome + ScrollManager
│     │  ├─ HeroCarousel / PhotoCard / PlateImage / Reveal / ResponsiveImage
│     │  ├─ Lightbox / SearchDialog / ExploreFilters
│     │  ├─ WheelExhibitions / RecentGallery / FooterWordmark   # 悬停滚轮展览 / 新近入档横向卡片 / 页脚指针场
│     │  ├─ StudioHeader / AccessGate / DevIdentityInline / TurnstileWidget / BrandMark / PageStates
│     ├─ pages/
│     │  ├─ HomePage / ExplorePage / CollectionsPage / CollectionDetailPage / ArtworkDetailPage
│     │  ├─ UploadPage / ReviewPage / AdminFeaturedPage / NotFoundPage
│     └─ styles/
│        ├─ fonts.css / tokens.css / index.css
│        ├─ base.css / pages.css / studio.css  # 共享表单/Studio 原有结构基础（Studio 样式覆盖在新层）
│        ├─ studio-redesign.css / public.css / overlays.css
├─ tests/
│  ├─ unit/                                   # worker-lib（21）+ archive（6）
│  └─ e2e/                                    # api / home / explore / discover / artwork / scroll-reveal / wheel-exhibitions / recent-gallery / footer-wordmark / studio / upload / mobile
├─ docs/
│  ├─ REDESIGN.md                             # ★ 本轮重构完整交付报告
│  ├─ DESIGN.md                               # The Living Archive 设计系统
│  ├─ CLOUDFLARE_SETUP.md / SECURITY.md       # 开通/部署/Access 与信任边界
│  └─ previews/                               # 当前实际运行截图
├─ dist/                                      # npm run build 产物（不提交到源码控制）
└─ playwright.config.ts / vitest.config.ts
```

## 3. 架构与数据（后端零改动）

```text
浏览器（React SPA，Workers Static Assets）
  ├─ 公开读取：/api/config、/api/me、/api/collections、/api/collections/featured、
  │            /api/collections/:slug、/api/photos?limit=1..24
  │            └─ archive.ts 汇总为公开档案快照（30s 内存缓存），Explore/Search/索引/关联均在快照上计算
  ├─ 上传：/api/upload-url → Images 一次性直传（浏览器→Images）→ /api/photos/confirm
  │        └─ Turnstile Siteverify + Rate Limit（5/60s）+ D1 日配额 + waitUntil 原图流式归档 R2
  ├─ 审核/策展：/review、/admin/* 走 Access 边缘；/api/review/*、/api/admin/* 经 Access + Worker JWT/角色双检
  └─ 图片：<img srcset="thumb 400w / card 1200w / hero 2400w" sizes="…">；本地 wrangler dev 用 Images mock
```

- **公开数据**: `GET /api/photos?limit=` 只返回 approved；`/api/collections` 只返回 approved（≤24）；`/api/collections/:slug` 只返回 approved 作品集与其 approved 照片；`featured` 只取 `featured=1 AND approved ORDER BY featured_order`。
- **筛选/搜索的真实边界**：现有接口没有服务端搜索、筛选、分页、单图详情、物种/地点表、坐标、点赞/收藏/评论/个人主页、作品描述字段或公开原图 URL。前端没有伪造这些能力，详见 [docs/REDESIGN.md](docs/REDESIGN.md) §8–9。所有搜索/筛选都是对 `archive.ts` 读到的**真实公开档案**做客户端计算；更早的独立照片、超过 24 个专题等情况会受现有接口上限影响。
- **权限模型（未改）**：
  - Visitor：公开读取/上传（Turnstile、限流、配额）；`/api/review/*`、`/api/admin/*` 403/401。
  - Reviewer（`reviewer`/`admin`）：待审照片与作品集队列、通过/拒绝（拒绝必须备注）、`review_actions` + 条件状态更新原子 batch、重复处理 409。
  - Admin：`featured`/`featured_order` 唯一写路径、新建已通过作品集、审核员任命/撤销；Admin 不能被 reviewer API 撤销。
  - 详见 [docs/SECURITY.md](docs/SECURITY.md)。

## 4. 本地运行

```powershell
npm install
Copy-Item .dev.vars.example .dev.vars   # 如尚无；仅用于本地 loopback dev bypass
npm run setup:local                     # 本地 D1 迁移 + 演示 seed（seed 会清空本地业务表）
npm run dev                             # build + 本地 Worker → http://127.0.0.1:8788
```

本地身份切换在页脚 / 移动菜单 / Studio 顶部“本地身份预览”：`visitor@terra-lens.test`（访客）、`reviewer@terra-lens.test`（苏禾·审核员）、`admin@terra-lens.test`（顾清和·管理员）。仅 `ENVIRONMENT=development` + `DEV_*_BYPASS=true` + loopback 生效，生产不开启。

常用脚本：

| 命令 | 作用 |
|---|---|
| `npm run dev` | 构建并启动 8788 本地 Worker（`dev:worker` 可不重新构建只启动） |
| `npm run build` / `npm run typecheck` | `tsc -b` + Vite；类型门禁 |
| `npm test` | Vitest 单元测试（当前 32） |
| `npm run test:e2e` | Playwright（独立 test-server 构建/迁移/seed，当前 45） |
| `npm run db:migrate:local` / `db:seed:local` / `setup:local` | 本地数据 |
| `npm run db:migrate:remote` | 远程 D1 迁移（不提供远程 seed 脚本，避免误清生产数据） |
| `npm run provision:images` | 幂等创建 Images 命名变体（需 Images 权限的 API Token） |
| `npm run deploy` / `npm run deploy:preview` | 完整配置部署 / 无 R2 兼容配置部署（`deploy:preview` 会覆盖同名 Worker `terra-lens` 且共用 D1；仅用于尚无真实数据的演示实例，不是隔离预览） |

## 5. API 路由（本轮未改）

| Method & Path | 权限 | 说明 |
|---|---|---|
| `GET /api/health` / `GET /api/config` | 公开 | 服务健康、公开配置（Turnstile site key、上传限制、环境） |
| `GET /api/me` / `GET /api/review/me` | 公开 / Access（dev bypass 例外） | 公共会话探测 / Studio 会话引导（后者在生产无身份 401 fail-closed） |
| `GET /api/collections/featured` / `GET /api/collections` | 公开 | 首页当前精选（≤12）/ 全部 approved（≤24） |
| `GET /api/collections/:slug` | 公开 | approved 专题 + approved 照片（ORDER BY created_at ASC） |
| `GET /api/photos?limit=1..24` | 公开 | 最新 approved 照片（默认 6） |
| `POST /api/upload-url` | 公开 + Turnstile | 校验 → 限流 → 日配额 → Images direct upload URL |
| `POST /api/photos/confirm` | 公开（需 owner 一致） | 校验 Images 状态/metadata，写 pending，异步 R2 归档 |
| `GET /api/review/queue` | reviewer/admin | 待审照片、作品集与计数 |
| `POST /api/review/:type/:id` | reviewer/admin | `{action: approve|reject, note}`；拒绝必须备注；409 重复/冲突 |
| `GET /api/admin/featured`、`PATCH /api/admin/featured/:id`、`PUT /api/admin/featured/order` | admin | 首页展示与排序（服务端 featured 上限 12、行存在/approved/重复校验） |
| `GET/POST /api/admin/reviewers`、`DELETE /api/admin/reviewers/:id` | admin | 用户列表 / 按邮箱任命（不变量） / 撤销（仅 reviewer） |
| `POST /api/admin/collections` | admin | 新建 approved 专题，初始不展示 |

所有写接口有同源 Origin / Sec-Fetch-Site 防 CSRF 校验、统一 JSON 错误、no-store；详细详见 [docs/SECURITY.md](docs/SECURITY.md)。

## 6. 前端实现索引

| 主题 | 位置 |
|---|---|
| 档案读取/缓存/纯函数 | [`src/client/lib/archive.ts`](./src/client/lib/archive.ts)、[`hooks/useArchive.ts`](./src/client/hooks/useArchive.ts) |
| 全幅首屏轮播 | [`components/HeroCarousel.tsx`](./src/client/components/HeroCarousel.tsx) |
| 照片卡/图像失败恢复 | [`components/PhotoCard.tsx`](./src/client/components/PhotoCard.tsx)、[`PlateImage.tsx`](./src/client/components/PlateImage.tsx) |
| 探索页/筛选抽屉 | [`pages/ExplorePage.tsx`](./src/client/pages/ExplorePage.tsx)、[`ExploreFilters.tsx`](./src/client/components/ExploreFilters.tsx) |
| 全屏查看器 | [`components/Lightbox.tsx`](./src/client/components/Lightbox.tsx) |
| 全站文字滚动浮现 | [`hooks/useScrollTextReveal.ts`](./src/client/hooks/useScrollTextReveal.ts)、[`styles/public.css`](./src/client/styles/public.css)（`.tl-scroll-text`） |
| 本期展览悬停滚轮卡片 | [`components/WheelExhibitions.tsx`](./src/client/components/WheelExhibitions.tsx) |
| 新近入档等尺寸横向卡片带 | [`components/RecentGallery.tsx`](./src/client/components/RecentGallery.tsx) |
| 页脚 Terra Lens 指针场 | [`components/FooterWordmark.tsx`](./src/client/components/FooterWordmark.tsx) |
| 命令面板搜索 | [`components/SearchDialog.tsx`](./src/client/components/SearchDialog.tsx) |
| 专题索引/详情 | [`pages/CollectionsPage.tsx`](./src/client/pages/CollectionsPage.tsx)、[`CollectionDetailPage.tsx`](./src/client/pages/CollectionDetailPage.tsx) |
| 作品详情 | [`pages/ArtworkDetailPage.tsx`](./src/client/pages/ArtworkDetailPage.tsx) |
| 导航/页脚/滚动恢复 | [`SiteHeader.tsx`](./src/client/components/SiteHeader.tsx)、[`SiteFooter.tsx`](./src/client/components/SiteFooter.tsx)、[`Layout.tsx`](./src/client/components/Layout.tsx) |
| 新设计 Tokens / 样式 | [`tokens.css`](./src/client/styles/tokens.css)、[`fonts.css`](./src/client/styles/fonts.css)、[`public.css`](./src/client/styles/public.css)、[`overlays.css`](./src/client/styles/overlays.css)、[`studio-redesign.css`](./src/client/styles/studio-redesign.css) |
| 上传/审核/策展 | [`UploadPage.tsx`](./src/client/pages/UploadPage.tsx)、[`ReviewPage.tsx`](./src/client/pages/ReviewPage.tsx)、[`AdminFeaturedPage.tsx`](./src/client/pages/AdminFeaturedPage.tsx) |
| 字体子集 | [`public/fonts/NotoSerifSC-OFL.txt`](./public/fonts/NotoSerifSC-OFL.txt)、`fonts.css` |

## 7. 测试与性能

```bash
npm run typecheck
npm test
npm run test:e2e
```

- **类型检查通过**；**Vitest 32/32 通过**（Worker 26 + 档案模型 6）；**Playwright 45/45 通过**（桌面 39 + 移动 6，约 3.5 分钟）。审查修复轮新增回归：搜索关闭保持挂载与焦点恢复、Hero/本期展览的键盘焦点隔离、查看器分享兜底复制规范作品 URL、新近入档触控方向与旧待定目标、站点配置失败保留；Worker 侧覆盖多 chunk JSON 流、无 `Content-Length` 超限取消、空体/声明超限、完整 Origin 比较、缺少 `exp` 的 JWT。原有覆盖保留：Hero 自动播放/暂停/键盘/触滑、全站文案浮现与重播、本期展览悬停滚轮卡片、页脚 Canvas 指针场、新近入档统一卡片带/滚轮横滚/箭头与触摸、探索/专题/作品/查看器/搜索/上传/审核/策展回归。
- 项目没有 ESLint/lint 脚本；未执行 lint，亦未新增。
- 字体子集、性能优化历程、INP 的诚实限制与复现方法见 [docs/REDESIGN.md §7](./docs/REDESIGN.md)。审查修复后的最终构建概览：**Lighthouse 13.9.1 移动端模拟（Slow 4G、4× CPU）Performance / Accessibility / Best Practices / SEO = 100 / 100 / 100 / 100；LCP 1.1s、TBT 70ms、CLS 0、Speed Index 2.1s、传输 1,264 KiB / 25 请求。** 桌面 preset 同样四类 100（LCP 0.3s、TBT 0ms、CLS 0、Speed Index 0.8s、1,732 KiB / 28 请求）。这不是线上真实用户数据；INP 尚无场数据，4× CPU 本地键入搜索峰值 448ms 仍超过 200ms，不能声称低端设备稳定达标。

测试配置：默认本机 Chrome channel；若使用 Playwright 自带 Chromium，执行 `npx playwright install chromium` 并设置环境变量 `PLAYWRIGHT_CHANNEL=''`（PowerShell `$env:PLAYWRIGHT_CHANNEL=""`）。`npm run test:e2e` 的 webServer 会在 8788 启动独立构建/迁移/seed 的服务；若端口已有服务则复用，建议先关闭预览服务以得到干净演示数据。

## 8. 部署到 Cloudflare

> 从零开通、Access 多路径 Destination、AUD、Turnstile、Images 变体、故障排查见 **[docs/CLOUDFLARE_SETUP.md](./docs/CLOUDFLARE_SETUP.md)**。

```bash
npm install
npm run build
wrangler d1 create terra-lens-db                       # 写入 wrangler.jsonc database_id
wrangler r2 bucket create terra-lens-uploads            # 需账户已完成 R2 checkout
wrangler d1 migrations apply DB --remote
CLOUDFLARE_ACCOUNT_ID=... CLOUDFLARE_API_TOKEN=... npm run provision:images
wrangler secret put TURNSTILE_SECRET
wrangler secret put IP_HASH_SALT
wrangler deploy
```

部署前在 `wrangler.jsonc` 的 `vars` 配置：`TURNSTILE_SITE_KEY`、`IMAGES_DELIVERY_BASE`、`TEAM_DOMAIN`、`POLICY_AUD`、`BOOTSTRAP_ADMIN_EMAILS`、`IMAGE_DELIVERY_MODE`（`named` 或 `flexible`）。Access 用一个 Self-hosted 应用保护 `/review`、`/review/*`、`/admin`、`/admin/*`、`/api/review/*`、`/api/admin/*`；`/api/review/me` 是 Studio 的会话引导，`/api/me` 保持公开。Studio 链接全部用完整 `<a href>` 触发边缘 Access。

**Images 质量说明**：命名变体 API 无 `quality` 字段，托管图自动 AVIF/WebP；精确 q=75/82/88 需 `FLEXIBLE_VARIANTS=true node scripts/provision-images.mjs` 并在 `wrangler.jsonc` 设置 `IMAGE_DELIVERY_MODE="flexible"`（URL 形如 `w=400,q=75,fit=scale-down,f=auto`）。

**当前实际线上状态**：此前已部署一个演示 Worker `terra-lens`（`https://terra-lens.r6mhh6hkwj.workers.dev`，D1 `terra-lens-db`、演示种子、Turnstile Widget、Static Assets，使用无 R2 绑定的 [`wrangler.preview.jsonc`](./wrangler.preview.jsonc)）。该 Cloudflare 账号尚未开通 R2、Images 付费存储与 Zero Trust Access，因此线上仍为**旧版静态演示**；本次重构没有重新部署。**注意：`wrangler.preview.jsonc` 与 `wrangler.jsonc` 使用相同的 Worker 名称 `terra-lens` 和同一个 D1 数据库，并不是隔离的预览环境，Worker 也没有只读模式；`npm run deploy:preview` 会覆盖同名 Worker 的配置。** 在共享 D1 中写入真实数据前，请先为预览单独设置 Worker 名称与 D1 数据库。账号持有者完成 R2/Images/Zero Trust 开通并回填 `TEAM_DOMAIN`/`POLICY_AUD`/`IMAGES_DELIVERY_BASE`/`BOOTSTRAP_ADMIN_EMAILS` 后，以完整配置 `npm run deploy` 才能启用上传、R2 原图归档、Images 变体与 Studio；仅在确认是演示实例时使用 `npm run deploy:preview`。

## 9. 限制、后端诉求与交付对照

完整的限制与所需后端能力见 **[docs/REDESIGN.md §8–9](./docs/REDESIGN.md)**。摘要：没有收藏/点赞/评论/个人中心/摄影师主页/独立物种图鉴/地图/作品描述/原图 URL；现有公开接口无服务端检索/筛选/分页；这些功能没有伪造，前端用真实字段提供索引、关联、查看、搜索与分享，上传/审核/策展保持原样。建议后端补：`GET /api/photos` 服务端 q/facets/cursor、`GET /api/photos/:id`、species/locations 数据与敏感坐标规则、摄影师公开主页、收藏/评论等写接口与真实用户体系。

| 交付物 | 位置 |
|---|---|
| 重构报告（理念/文件/组件/交互/保留/测试/性能/限制/后端/启动部署） | [docs/REDESIGN.md](./docs/REDESIGN.md) |
| 设计系统 | [docs/DESIGN.md](./docs/DESIGN.md) |
| 前端设计 tokens/字体/样式 | [tokens.css](./src/client/styles/tokens.css)、[fonts.css](./src/client/styles/fonts.css)、[public.css](./src/client/styles/public.css)、[overlays.css](./src/client/styles/overlays.css) |
| 首页/探索/专题/作品 | [HomePage.tsx](./src/client/pages/HomePage.tsx)、[ExplorePage.tsx](./src/client/pages/ExplorePage.tsx)、[CollectionsPage.tsx](./src/client/pages/CollectionsPage.tsx)、[CollectionDetailPage.tsx](./src/client/pages/CollectionDetailPage.tsx)、[ArtworkDetailPage.tsx](./src/client/pages/ArtworkDetailPage.tsx) |
| 核心交互组件 | [HeroCarousel.tsx](./src/client/components/HeroCarousel.tsx)、[Lightbox.tsx](./src/client/components/Lightbox.tsx)、[SearchDialog.tsx](./src/client/components/SearchDialog.tsx)、[ExploreFilters.tsx](./src/client/components/ExploreFilters.tsx)、[PhotoCard.tsx](./src/client/components/PhotoCard.tsx)、[WheelExhibitions.tsx](./src/client/components/WheelExhibitions.tsx)、[RecentGallery.tsx](./src/client/components/RecentGallery.tsx)、[FooterWordmark.tsx](./src/client/components/FooterWordmark.tsx) |
| 上传/审核/策展与权限 | [UploadPage.tsx](./src/client/pages/UploadPage.tsx)、[ReviewPage.tsx](./src/client/pages/ReviewPage.tsx)、[AdminFeaturedPage.tsx](./src/client/pages/AdminFeaturedPage.tsx)、[SECURITY.md](./docs/SECURITY.md) |
| Cloudflare 配置/部署/Access | [wrangler.jsonc](./wrangler.jsonc)、[docs/CLOUDFLARE_SETUP.md](./docs/CLOUDFLARE_SETUP.md) |
| 测试 | [tests/unit](./tests/unit)、[tests/e2e](./tests/e2e)、`playwright.config.ts`、`vitest.config.ts` |
| 当前实际运行截图 | [docs/previews](./docs/previews) |

---

**Terra Lens** · 记录，是为了更长久地共存。
