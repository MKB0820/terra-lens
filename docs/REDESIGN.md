# Terra Lens 前端重构交付报告 — The Living Archive

> 本报告记录实际实现、交互、测试与测量。未被后端支持的能力明确列为限制，没有用静态假数据、空按钮或虚构接口替代。

## 1. 整体设计理念

**The Living Archive / 活的档案** = 沉浸式生态摄影博物馆 × 国际摄影画册 × 专业影像档案库。

- **摄影优先**：暗松绿展厅（`#080d0a`）让真实照片成为最高亮度的元素。首屏是当前精选作品集封面的满屏摄影轮播；没有插画装饰、霓虹或紫色渐变，也不为文字可读性把整幅照片压黑，只在文字所在侧与下缘做局部渐变。
- **编辑式排版**：Noto Serif SC 中文标题 + Fraunces 英文展示字 + Manrope/系统中文无衬线正文 + 等宽数据字。矩形细边按钮、2px 圆角、大量留白，避免“同样大小的卡片 + 胶囊按钮 + 毛玻璃”的通用模板。
- **档案的诚实**：物种、地点、摄影师、专题、EXIF、画幅、关联作品、索引数量全部来自现有 API；缺失字段直接隐藏。旧版 Lenis 平滑滚动、GSAP 与全站滚动劫持已移除；当前滚动为原生，只有“本期展览”卡片带在真实鼠标移动进入后局部响应滚轮，且到最后一场继续向下（或第一场继续向上）即交还页面滚动。

设计系统详见 [DESIGN.md](./DESIGN.md)。

## 2. 实际修改的文件清单

### 第一轮重构新增 / 重写

| 文件 | 职责 |
|---|---|
| `src/client/lib/archive.ts` | 仅用现有公开 API 构建公开档案快照、30s 缓存、in-flight 去重、generation 保护；纯函数筛选/排序/分面/关联/Hero 选题 |
| `src/client/lib/turnstile.ts` | Turnstile 脚本按需注入（公共页面零加载） |
| `src/client/hooks/useArchive.ts` | 共享档案读取、刷新态、错误重载 |
| `src/client/hooks/useScrollLock.ts` / `useDebouncedValue.ts` | 浮层引用计数滚动锁与滚动位置恢复 / 搜索防抖 |
| `src/client/components/PlateImage.tsx` | 统一加载骨架、渐显、缓存 `img.complete` 检查、错误占位与可禁用嵌套的重试 |
| `src/client/components/PhotoCard.tsx` | 保持真实比例的照片卡；hover/focus 局部说明，触摸端操作常显 |
| `src/client/components/HeroCarousel.tsx` | 全屏摄影首屏：7s 自动、850ms 交叉淡入、极轻缩放、悬停/键盘焦点/显式暂停/页面隐藏暂停、方向键/进度/触滑、后续图预载、reduced-motion |
| `src/client/components/Lightbox.tsx` | 原生 dialog 全屏查看器：键盘、双击/按钮/滚轮/双指缩放、限位平移、触滑切换、信息栏、分享、工具栏空闲淡出、焦点/滚动恢复、相邻高分辨率预载 |
| `src/client/components/SearchDialog.tsx` | Ctrl/⌘K 命令面板：真实全文匹配、分组高亮、键盘、历史/清空、无结果/错误态；懒加载 |
| `src/client/components/ExploreFilters.tsx` / `pages/ExplorePage.tsx` | 1–5 列瀑布、URL 同步、防抖无竞态、筛选/排序、加载更多、吸顶工具条与移动底部抽屉、全屏查看 |
| `src/client/pages/CollectionsPage.tsx` | 已通过专题的真实索引、统计、首展大版与错落列表 |
| `src/client/pages/ArtworkDetailPage.tsx` | contain 主图、可折叠档案、纯影像模式、EXIF、真实关联、上下帧、分享、缺失状态 |
| `src/client/pages/HomePage.tsx` | 全幅首屏 + 本期展览 + 新近入档 + 自然索引 + 观看之道 + 投稿邀请 |
| `src/client/pages/CollectionDetailPage.tsx` | 展览刊头/封面/错落展签画廊/真实 EXIF/全屏查看/上下帧 |
| `src/client/pages/UploadPage.tsx` | 保留直传流程；新增未提交离开确认与成功滚动；Turnstile 按需加载 |
| `src/client/pages/NotFoundPage.tsx` | `.tl-nf` 独立 404 展厅 |
| `src/client/components/SiteHeader.tsx` / `SiteFooter.tsx` / `Layout.tsx` / `StudioHeader.tsx` | 新导航/页脚/条件 Studio chrome + 原生滚动位置管理；StudioHeader 对齐新表面 |
| `src/client/styles/tokens.css`、`fonts.css`、`index.css`、`base.css`、`public.css`、`overlays.css`、`studio-redesign.css` | 新设计 tokens、字体子集、公共界面、浮层、Studio/表单统一表面 |
| `public/fonts/noto-serif-sc-{1,2}.woff2`、`NotoSerifSC-OFL.txt` | Noto Serif SC 子集（344KB）+ OFL 许可 |
| `index.html`、`public/_headers` | 移除全局 Turnstile；`/fonts/*` 长期缓存 |
| `tests/unit/archive.test.ts`、`tests/e2e/explore.spec.ts`、`discover.spec.ts`、`artwork.spec.ts` | 第一轮新增测试（6 单元 + 11 E2E） |
| `tests/e2e/home.spec.ts`、`mobile.spec.ts` | 重写适配新结构 |
| `README.md`、`docs/DESIGN.md`、`docs/previews/*` | 更新说明、截图与设计系统 |
| `package.json` / lock | 移除 `gsap`、`lenis`、`@fontsource-variable/noto-serif-sc` |

**第一轮删除**：`FeaturedCollections.tsx`（旧版，随后以新组件恢复）、`RecentPlates.tsx`、`ViewTransitionLink.tsx`、`context/SmoothScrollContext.tsx`、`styles/home.css`。**Worker、D1 迁移、seed、shared types 未改。**

### 追加迭代新增（用户第二轮反馈）

| 文件 | 职责 |
|---|---|
| `src/client/hooks/useScrollTextReveal.ts` | Layout 层自动标记公共文案 `.tl-scroll-text`，同组写 `--tl-scroll-i` 错峰；可逆 IntersectionObserver 回退；表单控件/Studio/弹窗排除 |
| `src/client/components/WheelExhibitions.tsx` | 恢复并改造旧版悬停滚轮卡片：指针移动激活、760ms 手势锁 + 110ms 静默门槛、最后一场向下/第一场向上交还页面滚动、线性无克隆；圆点/箭头/键盘/触摸滚动/aria-live |
| `src/client/components/FooterWordmark.tsx` | 页脚 Terra Lens 指针场：Canvas 2D 文字分块径向位移、能量缓动、显式字体加载重绘、触摸/reduced-motion 静态 DOM 降级 |
| `tests/e2e/scroll-reveal.spec.ts` | 3 个 E2E：首页滚动中间态/顶部重置/重播、各页型自动标记与 Studio/form 排除、reduced-motion 静态 |
| `tests/e2e/wheel-exhibitions.spec.ts` | 4 个 E2E：逐场滚轮与最后一场后继续滚页面、真实 pointermove 激活门槛、圆点/箭头/键盘/链接、reduced-motion 即时切换 |
| `tests/e2e/footer-wordmark.spec.ts` | 2 个 E2E：Canvas 分块位移随指针移动并回稳、reduced-motion 静态降级 |
| `docs/previews/exhibitions-wheel*.jpg`、`footer-wordmark.jpg`、`footer-hover.jpg`、`mobile-exhibitions.jpg`、`mobile-footer.jpg` | 追加迭代实际截图 |

**追加修改**：`HomePage.tsx`（本期展览改用 `WheelExhibitions`，移除旧静态展览卡与行列表渲染）、`Layout.tsx`（挂载全站文案浮现 hook）、`SiteFooter.tsx`（使用 `FooterWordmark`）、`public.css`（全局 view 时间轴、轮播卡片、页脚 Canvas/静态字体、响应式）、`FooterWordmark.tsx` 后续修正显式字体加载；`home.spec.ts` 适配轮播并改为 5 个 E2E，`mobile.spec.ts` 扩为 5 个 E2E。旧 `.exhibition-card*` 样式仍被专题索引等复用。

## 3. 核心组件与服务

- **数据层**：`archive.ts` + `useArchive.ts`；`loadCollection` 继续复用原有缓存；`api.ts` 原样保留。
- **图像基础**：`PlateImage`（缓存命中 complete 修复真实空白缺陷）、`PhotoCard`、`ResponsiveImage` 增加事件。
- **浮层/导航**：`SiteHeader`（SearchDialog 懒加载）、`HeroCarousel`、`Lightbox`、`ExploreFilters`、`Layout` + `ScrollManager`。
- **追加**：`WheelExhibitions`、`FooterWordmark`、`useScrollTextReveal`。
- **Studio**：`ReviewPage` / `AdminFeaturedPage` / `UploadPage` 业务逻辑继续使用，统一 token 与新表面；路由与 SearchDialog 懒加载。

## 4. 页面与交互

| 页面 | 已实现 |
|---|---|
| `/` | 全幅 Hero 采用真实精选封面：7s 自动、交叉淡入、极轻缩放、上一/下一/进度/暂停、悬停与键盘焦点暂停、方向键、触滑、页面隐藏暂停、后续图预载、手动重置计时、reduced-motion 不自动；**本期展览**为悬停滚轮卡片（见 §11.2）；新近入档、自然索引、关于、投稿邀请均来自真实数据；加载/空/错误态 |
| `/explore` | 1–5 列原比例瀑布；搜索 200ms 防抖（无旧 debounce 回声）；作品集/摄影师/物种/地点/仅精选/排序；桌面吸顶工具条/≤1250px 抽屉；chips 单删/清空；URL 同步 + 前进后退；加载更多；骨架/空/错误/旧结果刷新；图片失败占位重试；全屏查看器 |
| `/collections` | 所有已通过专题、统计、首展 + 错落列表、真实封面/帧数/状态；进入详情 |
| `/collections/:slug` | 刊头、主题、真实描述、摄影师、入展日期、状态、分帧；原比例展签与真实 EXIF；全屏查看以本专题为上下文；上下帧；加载/错误/缺失/空态 |
| `/photos/:id` | contain 原比例主图、可折叠档案、纯影像模式、EXIF/画幅/日期/编号、真实关联作品、上下帧、分享（Web Share/剪贴板 + aria-live）；缺失状态；无捏造描述 |
| 全站搜索 | Ctrl/⌘K 或按钮/移动菜单；自动聚焦；150ms 防抖；真实匹配标题/物种/地点/摄影师/专题主题/器材/编号；三组结果高亮；↑↓/Enter/Esc/遮罩；历史 localStorage + 清空；无结果/错误；移动全屏 |
| `/upload` | 原流程完整保留：拖放/选图/校验/预览/EXIF 展示/字段/作品集/Turnstile（生产按需加载）/直传/阶段进度/失败保留/成功/再提交；新增未提交离开确认和成功滚动对齐 |
| `/review` `/admin/featured` | 原审核与策展全部保留：待审照片/作品集、拒绝必填备注、通过/拒绝原子批处理、409、指标、权限门；featured 切换/按钮/拖拽排序、新建专题、审核员任命/撤销；新视觉 |
| 404/权限/图片/空态 | 独立、可恢复、真实的说明与出口 |

## 5. 保留的原有业务与后端

- 全部 API 路径、DTO 字段、数据库结构、迁移、seed 未改；Worker 本轮零改动。
- 首页 admin curated featured/order 仍直接决定 Hero 与本期展览轮播顺序（现有拖拽/按钮排序 E2E 仍通过）。
- 上传链 Turnstile → 限流 → D1 日配额 → Images direct upload → 浏览器直传 → confirm owner 校验 → D1 pending → waitUntil R2 归档原图：原样。
- Access JWT → D1 upsert → reviewer/admin 校验、拒绝必须备注、batch 与日志、409、审核员任命/撤销：原样；Studio 入口 `<a href>` 保证边缘 Access 拦截。
- `/review` `/admin` `/upload` fail-closed；本地 dev bypass 仅 loopback。

## 6. 构建与测试结果

| 命令 | 结果 |
|---|---|
| `npm run typecheck`（`tsc -b`，app + worker + node） | 通过 |
| `npm run build` | 通过；最终初始 JS 335.08KB（Vite gzip **105.19KB**）；CSS 211.17KB（gzip **42.94KB**）；路由/搜索/查看器独立按需 chunk（Explore 4.86KB gzip、Lightbox 4.76KB、SearchDialog 3.77KB、Upload 8.38KB、Admin 7.26KB…） |
| `npm test`（Vitest） | **2 files / 32 tests 全部通过**（Worker 26 + archive 6；审查修复轮新增 5 个 Worker 回归） |
| `npm run test:e2e`（Playwright） | **45 tests 全部通过**（约 3.5 分钟）：desktop 39 + mobile 6（api 4、artwork 3、discover 3、explore 6、footer-wordmark 2、home 5、recent-gallery 2、scroll-reveal 3、studio 5、upload 2、wheel-exhibitions 4、mobile 6）；最终审查修复轮见 §13 |
| Lint | 项目无 ESLint/其他 lint 脚本；未新增，也未声称执行 lint |

E2E 覆盖：全幅 Hero/吸顶/自动播放/三种暂停/手动与键盘/触滑/reduced-motion；文案浮现中间态、返回顶部重播、跨页自动标记、表单/Studio 排除；悬停滚轮逐场、指针激活门槛、末场后继续滚页、按钮/圆点/键盘/真实链接、reduced-motion 即时；页脚 Canvas 指针移动变形、静止不抖、离开复位、非鼠标不激活、reduced-motion 静态；探索筛选/URL/历史/空态/排序/加载更多/失败重试；查看器键盘/缩放/平移/信息/焦点滚动恢复；搜索键盘/历史/清空/真实导航；专题索引/详情/缺失；作品档案/关联/分享；上传直传全链；审核/策展/拖拽/任命撤销；移动端无横向溢出、触滑、合成双指缩放、抽屉、模态菜单与触摸轮播。

## 7. 性能测量结果与条件

**环境**：Windows，本机 `wrangler dev`（真实 Worker + 本地 D1/Images mock/Static Assets），Chrome 无头；Lighthouse 13.9.1（2026-12-27）。实验室合成数据，不是线上真实用户数据。

### Lighthouse 移动端模拟（mobile preset：412×823、DPR 1.75、RTT 150ms、下行 1.6Mbps、4× CPU）

| 指标 | 最终构建实测 | 目标 |
|---|---|---|
| Performance / Accessibility / Best Practices / SEO | **100 / 100 / 100 / 100** | — |
| FCP / LCP | **1.1 s / 1.1 s** | LCP ≤2.5s，达（实验室） |
| **CLS** | **0** | ≤0.1，达 |
| TBT（INP 实验室代理） | **70 ms** | — |
| Speed Index / TTI | 2.1 s / 4.4 s | 观察项 |
| 总传输 / 请求 / 字体 | **1,264 KiB / 25 / 5** | 初始 3.18MiB/57/31 分片 |

**Lighthouse 桌面 preset（最终构建）**：四类同样 **100 / 100 / 100 / 100**；FCP 0.3s、LCP 0.3s、TBT 0ms、CLS 0、Speed Index 0.8s、总传输 1,732 KiB / 28 请求。

优化迭代（实际测量）：初始 Performance **43**、LCP **15.8s**、TBT **2,917ms**、3.18MiB/31 字体分片 → 字体子集 344KB + 移除全局 Turnstile → **89** / LCP 1.2s / TBT 440ms / 1.43MiB → 路由与搜索按需拆包 + 首页下方 `content-visibility` → **100** / TBT 30–60ms / CLS 0 / 1.38MiB → 移动端小进度段改只读 → Accessibility 96→100。第二轮追加悬停卡片后移动首屏 1.215MiB；第三轮新增新近入档横向卡片带后移动端仍四类 100，LCP 1.1s / 1.264MiB，详见 §12。

### INP 的诚实说明

Lighthouse 不直接测 INP。用 Playwright + PerformanceObserver 在早先重构构建上测：正常 CPU 首页交互峰值 **136ms**、探索 **32ms**；强制 4× CPU 降速首页搜索键入峰值 **448ms**、探索 **200ms**。**因此不声称低端设备或真实用户稳定达到 INP≤200ms**；追加的滚轮/Canvas 交互未做真实字段 INP 测量；需上线后 RUM/Web Vitals 验证，低端搜索输入可再虚拟化结果/减少缩略图渲染。

复现：`npx --yes lighthouse http://127.0.0.1:8788/ --output=json --output-path=.wrangler/tmp/lh-home-mobile.json --chrome-flags="--headless=new --no-sandbox"`；最终报告 `.wrangler/tmp/lh-final-mobile.json`、`lh-final-desktop.json`（本地临时文件）。E2E：`npm run test:e2e`，Chrome channel，1440×900 desktop / 390×844 mobile（DPR2、hasTouch）。

## 8. 仍存在的限制（未编造能力）

1. **无独立物种图鉴 / 生态地图**：D1 无物种分类、生态介绍、经纬度、底图；只把真实 `speciesName`、`location` 做成 Explore 索引与“自然索引”目录，不伪造地图/物种资料。
2. **无收藏、点赞、评论、关注、个人中心、摄影师主页、后台编辑现有作品、设置页**：无接口无表；没有假按钮或空链接。保留真实可用的浏览、筛选、搜索、查看、分享、上传、审核、策展、角色权限。摄影师仅为真实字段/筛选项。
3. **筛选/搜索/分面/分页是客户端派生，不是服务端搜索**：现有公开接口只有 `/api/collections`（≤24）、`/api/collections/:slug`、`/api/photos?limit=1..24`。`archive.ts` 聚合真实公开档案。因此：不在已通过专题内的独立照片仅最近 24 张可达；已通过专题 >24 会被截断；数据量大时首屏读取所有专题详情的客户端筛选不再合适。
4. **没有“原图”公开 URL**：`PhotoDTO` 只暴露 `thumb/card/hero`；Lightbox 用最高的公开 `hero` 变体（演示 2000px，生产 2400px），不声称展示 R2 归档原图；未增加泄露原图的接口。
5. **无作品描述字段**：详情只展示真实标题、物种、地点、日期、EXIF、画幅、专题、摄影师、入档日期，不虚构简介。
6. **收藏/分享**：仅实现真实 Web Share/剪贴板分享；没有收藏、评论、点赞按钮。
7. **身份**：生产用 Cloudflare Access（无自建账号密码表单）；本地身份切换仅 loopback dev bypass；没有注册/登录/忘记密码页。
8. **Upload 进度是阶段条**：保留 fetch 直传阶段与 aria 状态，未用 XHR 逐字节进度；不声称精确百分比；EXIF 由用户填写，不从文件自动解析。
9. **单页初始入口约 330KB JS（103KB gzip）**：可进一步拆 Home 或去旧 Studio 底层 CSS；当前 Lighthouse 100 已达标。
10. **测试边界**：已测 45 E2E + 32 单元；未做真实 Safari/Firefox 实验室、多指硬件、线上 Access 交互或全站 axe 扫描。原生 `view()` 时间轴在无支持浏览器走 IntersectionObserver 回退（已实现，未在真实旧浏览器逐项 E2E）；页脚 Canvas 指针场仅在桌面精细指针/无 reduced-motion 启用，触摸与减少动态效果为静态 DOM。滚轮边界释放依赖浏览器原生 wheel 滚动；键盘/触摸没有滚轮“继续滚页”问题。

## 9. 需要后端 / 产品额外支持

| 需求 | 建议能力 |
|---|---|
| 服务端探索 | `GET /api/photos?q=&species=&place=&photographer=&collection=&featured=&sort=&cursor=&limit=` 返回 `items,total,nextCursor`；`GET /api/facets`；相关索引 |
| 作品详情深链 | `GET /api/photos/:id`（仅 approved）；`description`/caption 字段；可选原图签名 URL |
| 生态图鉴 | `species` 表（学名、中文名、分类、生态介绍、敏感级别）+ `photos.species_id` |
| 生态地图 | `locations` 表/经纬度 + 敏感物种位置模糊/网格化规则（只返回保护区级坐标） |
| 摄影师主页 | `GET /api/photographers/:id`（简介/作品/专题）与公开资料字段 |
| 收藏/点赞/评论/关注 | 对应表与登录态写接口、速率限制、去重、分页；需要真正用户体系与 CSRF 设计 |
| 上传体验 | XHR/TUS 真实进度、服务端 EXIF 候选、草稿自动保存 |
| 图片性能 | 生产 flexible variants（AVIF/WebP、精确 q）或增加 640/960 档位 |
| 上线 | 开通 R2/Images 付费/Zero Trust；重新部署；接 RUM 验证 INP |

## 10. 本地启动与部署

```powershell
# 根目录：D:\DSH work\生态摄影网站
npm install
Copy-Item .dev.vars.example .dev.vars
npm run setup:local       # 本地 D1 migrate + seed（会清空本地演示表）
npm run dev               # build + http://127.0.0.1:8788
```

- 本地身份：`visitor@terra-lens.test`、`reviewer@terra-lens.test`（苏禾·审核员）、`admin@terra-lens.test`（顾清和·管理员）；页脚/移动菜单/Studio 顶部切换，仅开发 loopback 生效。
- 页面：`/`、`/explore`、`/collections`、`/collections/south-of-the-mist-line`、`/photos/ph_egret`、`/upload`、`/review`、`/admin/featured`；未知路径为 404。
- 验证：`npm run typecheck`、`npm test`、`npm run test:e2e`（审查修复轮结果见 §13）。
- **Cloudflare**：本次重构、追加迭代与审查修复轮均**未重新部署**；线上仍是旧版静态演示。`wrangler.preview.jsonc` 是无 R2 的兼容配置，与 `wrangler.jsonc` 共用同名 Worker `terra-lens` 和同一个 D1，**不是隔离预览环境，Worker 也没有只读模式**；`npm run deploy:preview` 会覆盖同名 Worker 配置，仅应对尚无真实数据的演示实例使用。安全预览需改 Worker 名称、使用独立 D1 与独立 workers.dev 子域。完整功能需开通 R2、Images 付费、Zero Trust 并按 README 配置后 `npm run deploy`，详见 [CLOUDFLARE_SETUP.md](./CLOUDFLARE_SETUP.md)。

## 11. 追加迭代：全站文字浮现、恢复悬停滚轮卡片、页脚指针场

### 11.1 全站文字浮现（可重播）

- `useScrollTextReveal` 在 Layout 层用 MutationObserver 自动标记公共页面标题、说明、卡片 caption、作品信息、EXIF 组、上传页头与侧注、404 文案、页脚栏目文字；表单控件、`.upload-panel`、`.studio-page`、搜索/全屏 dialog 不参与（输入时标签不会浮动）。
- 原生路径 `.tl-scroll-text`：`animation-timeline: view(block)`，`animation-range: cover calc(0% + i×1.25%) → calc(36% + i×2%)`，不是短元素的 `entry` 小范围。`cover` 长度 = 视口 + 元素自身高度。最新调慢后实测 15px 高 eyebrow：距视口底 20px 时 opacity **0.139 / 位移22.38px**，100px 时 **0.382 / 16.07px**，220px 时 **0.746 / 6.61px**，约 300px 才接近 **1 / 0px**（此前 24% 范围在 220px 已完全显现）；回到顶部时 opacity 0 / progress 0，同一 scrollY 再下滑数值一致。四字标题 `.tl-scroll-char` 调慢到 `cover 0% → calc(24% + i×2.5%)`（距视口底 100px 时 opacity 0.585 / 15.53px，约 200px 完成）；回退 transition 调慢到 opacity 980ms / transform 1180ms、错峰 80ms。页脚栏目不参与错峰，保证移动端页面最底部可见的“阅读须知”链接在最大滚动位置能完成（实测底部可见 incomplete = 0）。仅动画 `opacity`/`transform`。
- 标题“本期展览”四字拆为 `.tl-scroll-char` 独立错峰（0.52em rise）；其余按同组 DOM 顺序写 `--tl-scroll-i` 错峰。回到顶部 → 元素回到视口下方 → view 时间轴回卷（实测 opacity 0、progress 0）；同一 `scrollY` 再次下滑，透明度与位移与第一次几乎一致（E2E 验证差 <0.08）。
- 回退：`@supports ((animation-timeline: view()) and (animation-range: entry))` 才走原生；否则 IntersectionObserver 进入加 `.is-visible`、离开移除（transition 升起、离开复位，仍可重播）。`prefers-reduced-motion` 下无动画/无 transition、全部可见。
- `.tl-footer__legal` 特意保持静态：它位于可滚动范围最末端，cover 进度到不了展示范围（实测底部仅 0.17），动画会被困在半透明；其余页脚文案正常浮现。

### 11.2 恢复并改造本期展览悬停滚轮卡片

- `WheelExhibitions` 取代静态编辑网格，数据来自同一真实 `featuredCollections`（admin featured/order 决定顺序）；线性 5 场（演示数据），**无无限克隆**。
- 卡片：左大图（PlateImage 懒加载/失败重试）+ 右侧展览主题、标题、描述、摄影师/帧数、进入 CTA、期号/摄影地；下方计数 `01 / 05`、圆点、箭头、悬停提示（触摸显示“左右滑动翻阅”）。
- 滚轮：卡片带上的原生 `wheel` 监听 `{passive:false}`；只有真实鼠标 `pointermove` 进入后才 armed；`pointerleave`、`Esc`、窗口 `blur`、页面 `scroll` 解除。页面滚动把卡片带移到静止指针下方不会偷滚轮（E2E 验证）。
- 内部逐场：deltaY 归一化 → 方向累计（反转重置）→ 阈值 42 → 单手势锁 760ms（与轨道过渡同长）→ 后续需 110ms 静默间隔，避免惯性连跳。内部事件 `preventDefault`，页面保持原位。
- **边界释放**：最后一张且继续向下（next === count）或第一张且继续向上（next < 0）时，在任何 `preventDefault` 前返回 → 浏览器原生向下/向上滚页面；窗口 scroll 解除武装，后续事件继续放行；指针重新移动才重新武装。E2E：index 0→4 时 scrollY 保持 1000；在 4 再滚，scrollY 1000→1110→1220，index 仍 4；重新移动指针后向上滚回到 index 3 且页面不滚。
- 圆点 44×44、箭头 46×46（移动 44×44）；边界 `aria-disabled` 保持可聚焦；`ArrowLeft/Right/Home/End`；`role=status` 播报；桌面只有当前卡片链接进入 Tab 顺序；触摸用原生横向滚动 + `scroll-snap-type:x mandatory`，`scrollLeft` 反推 active，箭头 `scrollTo`；`prefers-reduced-motion` 轨道过渡 0ms 但滚轮逻辑仍切换。

### 11.3 页脚 Terra Lens 指针场（TRAE 式块位移）

- 参考本地 TRAE 页脚录屏（鼠标附近字形被切成矩形碎块并错位，位移以鼠标为中心递减）用 Canvas 2D 重建。
- `FooterWordmark`：DOM 大字是布局尺寸来源及触摸/reduced-motion/无 JS 的静态回退；桌面精细指针且无 reduced-motion 时其上叠加 Canvas 光栅字。字号 `clamp(5rem, 19vw, 19rem)`，移动端 `20vw`（验证 content 范围不超出容器）；静态纸白 8.5% 填充 + 27% 描边，悬停渐亮为暖琥珀（20%/70%）。
- 显式字体加载：`document.fonts.load(computedFont, "Terra Lens")` 后重算基线、重绘才设 `data-wordmark-ready=true`，修复静止画面曾停留在回退衬线体的真实问题（静止帧与复位帧差异 <0.02% 像素）。
- 分块算法：按宽度 `clamp(18..32px)` 网格（DPR≤2）切块；以指针为中心的椭圆距离 `hypot(dx, 1.35·dy)` 经 `(1 - d/r)^1.65` 衰减；半径 `clamp(210,34%宽,470)px`，最大位移 `clamp(22,4.8%宽,68)px`。确定性哈希决定每块水平方向/强度（38%–100%）与 ≤0.2× 纵向漂移；越靠近指针位移越大，半径外为 0。每帧只重绘受影响块：整字 → 清除受影响块原槽 → 将块按偏移贴回，形成切片、缺块与错位。
- 跟随/能量缓动（约 62ms 跟随、58ms 入 / 125ms 出）；指针静止后收敛并停止 rAF（不会持续耗电）；离开约 1s 回到静止；只对 `pointerType === "mouse"` 激活。暴露 `data-wordmark-active`、`data-wordmark-energy`。
- E2E：静止 → 左半移动帧变化大 → 右半移动再变 → 静止 760ms 帧不变 → 离开 active=false、energy=0.0000，与初始静止帧仅 <300 像素（0.02%）抗锯齿舍入差、总差 <6000，与 hover 帧完全不同；合成触摸不激活；reduced-motion 无 canvas、DOM 文字可见。

### 11.4 追加后的验证与实测（第二轮结束时）

- `npm run typecheck` 通过；`npm test` **27/27 通过**；`npm run test:e2e` **40/40 通过**（约 3.0 分钟；第三轮后为 43/43，见 §12；审查修复轮后为 32/32 与 45/45，见 §13）。
- Lighthouse 13.9.1 移动端模拟：**Performance 100 / Accessibility 100 / Best Practices 100 / SEO 100**；FCP 1.1s、LCP 1.1s、TBT 60ms、CLS 0、Speed Index 2.0s、TTI 4.4s、**1,215KiB / 28 请求**。桌面 preset 同样四类 100：LCP 0.3s、TBT 0ms、CLS 0、Speed Index 0.8s、1,727KiB。新增卡片首图保持 lazy，首屏比上一版少约 163KiB。
- 追加的滚轮/Canvas 未新增真实用户 INP 测量；§7 的 INP 探针来自早先重构构建，仍不能据此声称低端设备 INP≤200ms。Canvas 仅在指针位于大字区域时运行 rAF 并静止即停；触摸/reduced-motion 为纯 DOM。
- 更新后的实际预览：`docs/previews/exhibitions-wheel.jpg`、`exhibitions-wheel-2.jpg`、`footer-wordmark.jpg`、`footer-hover.jpg`、`mobile-exhibitions.jpg`、`mobile-footer.jpg`、`home.jpg`、`mobile-home.jpg`。

## 12. 第三轮迭代：新近入档改为等尺寸横向卡片带（鼠标悬停滚轮横滚）

### 12.1 交互与实现

- 参考本地演示录屏（TRAE 功能卡片随滚轮横向移动）把 `新近入档` 从非对称 12 列拼贴改成**统一的横向卡片带**；数据仍是原 `recent`：按真实 `createdAt` 排序的最新 5 张已审核公开照片，不变造内容。
- 新 `src/client/components/RecentGallery.tsx`：横向原生滚动容器（`overflow-x:auto`，隐藏滚动条）内是 5 张固定宽度卡片。桌面每张 **400×421px**（3:2 封面 = 400×267px，说明区固定 154px，1px 边框）；≤1024px 卡片宽 `clamp(280px,38vw,340px)`、说明区 148px；≤640px 卡宽 `min(78vw,300px)`、卡高 345px。画框统一 3:2、`object-fit:cover`，标题/物种/摄影信息单行截断 + 固定说明区，确保五张严格同宽同高同顶线，右侧露出下一张作为可横向滚动的提示。旧版非对称 `recent-spread` 仅在样式表保留死规则，不再渲染。
- 卡片内容：左上大号斜体期号、右上所属专题标签（真实 collection title，独立照片显示“独立影像”）、统一画框封面；下方主题/入档日期、标题、物种学名、摄影师及“查看档案”。**整张卡片由一个真实 `<Link>` 覆盖**到对应 `/photos/:id`；PlateImage 懒加载并保留失败重试。
- **悬停滚轮横滚**：监听挂在整个 `.recent-gallery`（卡片带 + 底部控制条）上的原生 `wheel`，`{passive:false}`。鼠标位于该区域内时，所有纵向/横向滚轮事件都被 `preventDefault()`，归一化 `deltaMode` 后把 `deltaY`（或纯 `deltaX`）1:1 写入 `viewport.scrollLeft`。因此：
  - 向下滚 → 卡片向右移动（`scrollLeft` 增加），**页面纵向 `scrollY` 完全不变**；
  - 向上滚 → 卡片向左回滚，页面仍不动；
  - 到最右/最左端继续滚 → 事件仍被拦截，卡片停在边界、页面也**不会**继续滚动（与上一轮本期展览“末卡交还页面”的规则不同，按本轮“停止向下/上滚动，改为横滚”的明确要求）；
  - 仅当指针移出卡片带区域后，滚轮才恢复浏览器原生纵向滚动。E2E 实测：在区域内滚轮 `scrollLeft 0→260→140→777(max)`、再次向下到 max、再滚到 0，`scrollY` 始终 1890；指针移到 (12,12) 后滚轮 → `scrollY 1890→2110`。
  - `Ctrl/Meta` 组合键不拦截（保留浏览器缩放快捷键）；若照片不足以产生横向溢出，监听直接放行让页面滚动，避免无内容可横滚时困住用户。
- **控制与无障碍**：上一张/下一张按钮（DOM 在滚动容器之前、视觉在其下方；44×44；边界 `aria-disabled` 保留焦点不丢焦点）；`pendingTargetRef` 让快速点击从待定目标累加，滚轮、指针/触摸按下或目标已在当前位置（不会触发 `scrollend` 的无效操作）都会清空待定滚动，避免后续按钮从旧位置起算。底部细进度轨 `scaleX(scrollLeft/maxScroll)` 与提示“悬停此处 · 滚轮横览 / 左右滑动翻阅”。滚动容器 `tabIndex=0`、`:focus-visible` 琥珀描边、`touch-action:pan-x pan-y`（允许从卡片带起手的纵向翻页）；焦点在容器本身时 `←/→` 步进一张、`Home/End` 到两端，仅当 `event.target === event.currentTarget` 且无修饰键，卡片内链接/按钮的键盘行为不被拦截。`scrollend` 后在 `role=status` 播报可见范围（重叠 ≥30% 才计入，所以 3 张主卡 + 2 张仅边缘露出时不会报成 4–5 张）；不支持 `scrollend` 用 160ms 防抖回退。`role=region + aria-roledescription=carousel`，每张卡片 `role=group + aria-roledescription=slide` + 中文位置标签。触摸设备原生横向滚动 + `scroll-snap-type:x mandatory`，无 hover 依赖；`prefers-reduced-motion` 按钮即时滚动、rail 无 transition、封面无 hover 放大。
- **卡片文字稳定性**：`新近入档` 的区块标题、说明与引导文案仍参与全站纵向滚动浮现；但卡片内部的标题/物种/摄影师/查看档案**不参与** `.tl-scroll-text`，保持始终完整可读。原因：卡片说明区位于视口下缘时，纵向 view 时间轴会让底部文字半透明并向下位移最多 26px，被固定卡片高度裁切；横向滚动不会推进纵向时间轴，会使用户在横览时看到残缺文案。移除后截图中“摄影 / 查看档案”完整可见。

### 12.2 涉及文件

- 新增：`src/client/components/RecentGallery.tsx`、`tests/e2e/recent-gallery.spec.ts`、`docs/previews/recent-gallery.jpg`、`recent-gallery-scrolled.jpg`、`mobile-recent.jpg`。
- 修改：`src/client/pages/HomePage.tsx`（新近入档区接入 `RecentGallery`，删除旧 PhotoCard 拼贴、说明文案增加横滚提示）、`src/client/styles/public.css`（新增新卡片/控制/骨架/响应式/reduced-motion 规则；旧 `.recent-spread` 保留未用）、`tests/e2e/home.spec.ts`、`tests/e2e/scroll-reveal.spec.ts`、`tests/e2e/mobile.spec.ts`、`tests/e2e/footer-wordmark.spec.ts`（仅将 Canvas 复位抗锯齿容差从 <300px 调为 <900px；全量重复运行时曾出现 318px 的栅格化舍入差异，hover/rest 对比与能量复位断言未放宽）、`README.md`、`docs/DESIGN.md`、本报告。

### 12.3 验证与实测（第三轮结束时）

- `npm run typecheck` 通过；`npm test` **27/27 通过**；`npm run test:e2e` **43/43 通过**（约 3.6 分钟；desktop 37 + mobile 6；最终审查修复轮为 32/32 与 45/45，见 §13）。
- 新增 `recent-gallery.spec.ts` 2 个桌面 E2E：
  1. 五张卡片宽高一致（400×421）、顶线一致、画框比例 1.5、水平排列间距一致；横向滚动区 `scrollWidth 2096 > clientWidth 1319`；悬停区域内向下/向上滚轮仅改变 `scrollLeft`，`scrollY` 不变；到最右/最左继续滚仍不滚页面；指针移出后滚轮恢复页面滚动。
  2. 初始上一张 `aria-disabled=true`；点击下一张后 `scrollLeft≈424`，上一张启用，状态播报“当前显示第 2 至 4 张，共 5 张”；再点下一张到 max 777、下一张 `aria-disabled=true` 且按钮保持焦点，状态“第 3 至 5 张”；聚焦卡片带 `Home → 0`、`→` 步进一张、`End → max`、`Home → 0`；整卡链接真实跳转到 `/photos/ph_gull`《浮木上的歇脚》。
- `mobile.spec.ts` 新增第 6 个移动 E2E：五张移动卡片均为 300×345、同一顶线，`overflow-x:auto`、`scroll-snap-type:x mandatory`、`scrollWidth>clientWidth×3`；触摸等价横向滚动生效并启用上一张；箭头步进后回退向右/左；页面无横向溢出；触摸端提示显示而鼠标提示隐藏。
- `home.spec.ts` 与 `scroll-reveal.spec.ts` 已适配新 DOM 并回归通过。
- **Lighthouse 13.9.1 第三轮构建（本机 Wrangler Dev + Chrome 无头）移动模拟**（Slow 4G、4× CPU）：**Performance 100 / Accessibility 100 / Best Practices 100 / SEO 100**；FCP 1.1s、**LCP 1.1s**、**TBT 60ms**、**CLS 0**、Speed Index 2.2s、TTI 4.4s、总传输 **1,264 KiB / 25 请求**；审查修复后重测 TBT 70ms / Speed Index 2.1s，其余四类仍 100（§13）。
- **Lighthouse 桌面 preset（第三轮构建）**：四类 **100 / 100 / 100 / 100**；FCP 0.4s、LCP 0.4s、TBT 0ms、CLS 0、Speed Index 0.8s、总传输 1,732 KiB；审查修复后重测 LCP 0.3s。首屏仍不含卡片图片（5 张均 lazy，进入区域才加载），四类满分保持。
- 构建体积（第三轮）：初始 JS 334.5KB（**101.7KiB gzip**，+约 1.9KB gzip 来自 RecentGallery 逻辑）、CSS 211.2KB（**41.6KiB gzip**）；审查修复后为 335.08KB（gzip 105.19KB）/ 211.17KB（gzip 42.94KB），见 §13。仍无 lint 脚本；无真实用户字段 INP 数据；滚动横滚在两端持续拦截是明确的产品选择，若后续希望“到尽头再纵向滚页”可在边界返回而不 `preventDefault`（与本期展览同款处理）。
- 更新后的预览：`docs/previews/recent-gallery.jpg`（桌面初始）、`recent-gallery-scrolled.jpg`（悬停滚轮横滚后，可见 02–04 卡片）、`mobile-recent.jpg`（移动端首张 + 下一张露出 + 左右滑动提示）。

## 13. 代码审查与修复（2026-12-27）

对前端交互/无障碍与 Worker 请求安全边界做静态审查，并对修复项补充单元/E2E 回归；未改变现有 API 路由、数据结构与设计方向。

### 13.1 前端交互、无障碍与状态修复

- **新近入档卡片带**（`RecentGallery.tsx` / `public.css`）：`scrollToLeft` 对“目标已在当前位置”的无效操作立即清空 `pendingTargetRef`（不会触发 `scrollend`）；指针/触摸按下与 `scrollend` 160ms 回退定时器也会清空待定目标。修复在起点误点禁用的“上一张”后原生滑动、再点“下一张”时以旧目标 0 为基准而跳错/不动。`touch-action` 由 `pan-x` 改为 `pan-x pan-y`，手指落在卡片带时仍可纵向翻页。移动 E2E 断言 computed `touchAction` 含两轴，并在原生 `scrollLeft` 变化后、`scrollend` 前同步点击“下一张”验证从实际位置累加。
- **全站 Hero 键盘**（`HeroCarousel.tsx`）：全局 ←/→ 不再从链接、输入框、`summary`、`contenteditable` 或 Hero 之外的已聚焦控件抢走按键；Hero 内部按钮/进度条聚焦时仍能切图。E2E 在手动控制前聚焦 Hero CTA 与页头搜索按钮，按 ArrowRight 断言索引不变、焦点保留。
- **本期展览键盘**（`WheelExhibitions.tsx`）：方向键/Home/End 仅在 viewport 自身持有焦点时处理（`event.target === event.currentTarget`）；卡片内标题/CTA 链接保留原生键盘行为，避免切页后焦点落入 `aria-hidden` 卡片。E2E 增加激活卡片标题链接按 ArrowRight 不切页的断言。
- **搜索弹窗**（`SiteHeader.tsx` / `SearchDialog.tsx`）：懒加载弹窗首次打开后保持挂载，用 `open` prop 驱动原生 `dialog.showModal()/close()`，关闭后由浏览器把焦点还给打开前元素；X、遮罩、输入框 Esc 与快捷键关闭路径统一。移除 `SearchDialog` 内与 `SiteHeader` 重复的 Ctrl+K 监听，避免关闭时互相抵消的竞态；头部按钮/移动菜单入口统一 `openSearch`，移动菜单 kbd 使用平台对应的 `shortcutLabel`。搜索输入仅在结果列表真正渲染时设置 `aria-expanded=true`、`aria-controls` 与 `aria-activedescendant`。E2E 将“关闭即卸载”断言改为“保持挂载且 `open=false`”，并验证 X 与 Esc 关闭后焦点回到头部搜索按钮。
- **全屏查看器**（`Lightbox.tsx`）：分享/复制统一使用规范作品 URL（`${origin}/photos/${id}`），修复从 `/explore` 打开查看器时兜底复制探索页地址；图片加载状态重置与相邻图预载拆为两个 effect，仅当打开状态或当前照片变化时重置 `imageState`，父组件刷新传入新 `photos` 数组不会把已加载 `<img>` 重置为 loading。E2E 屏蔽 Web Share/Clipboard API，断言 `execCommand("copy")` fallback 写入的是 `/photos/ph_gull` 而非 `/explore`。
- **上传尺寸探测**（`UploadPage.tsx`）：每次接受文件/清空递增 `fileProbeRef` token；延迟的 `createImageBitmap` 或 `<img>` 回调仅在 token 仍匹配时写入尺寸，避免连续选图 A→B 后旧探测覆盖新尺寸。
- **站点配置错误**（`SiteContext.tsx`）：共享 `error` 拆为 `configError` / `meError`，`/api/me` 成功不再清掉 `/api/config` 失败，上传页稳定显示站点配置载入失败。E2E 拦截 `/api/config` 返回 500，确认身份成功后告警仍在。
- **回退项**：曾尝试 `html { scrollbar-gutter: stable; }` 防止模态锁滚动时内容横移，但实测会使 1440px 首页 Hero 变为 1430px，破坏满幅布局，已完整回退。

### 13.2 Worker、配置与文档修复

- **请求体流式上限**（`http.ts`）：`readJson` 改用 `readBoundedText` 逐块累计字节；超过 `maxBytes` 立即 `reader.cancel()` 并抛出 413 `PAYLOAD_TOO_LARGE`，不再把超大 chunked 请求全量读入内存；保留 Content-Type、Content-Length 预检与空体 400 `INVALID_JSON`。单测覆盖多 chunk UTF-8 JSON、无 Content-Length 的超限流取消、空体与声明超限。
- **完整 Origin 比较**（`http.ts`）：`assertSameOrigin` 比较完整 origin（协议 + 主机 + 端口），拒绝 `http://` 与 `https://` 混用等 scheme mismatch；保留 `Sec-Fetch-Site: cross-site` 拒绝。单测覆盖同源、scheme 不同、域后缀伪装、非法 Origin 与跨站。
- **Access JWT 必需 `exp`**（`auth.ts`）：`jwtVerify` 增加 `requiredClaims: ["exp"]`，明确拒绝无过期时间的签名 token；单测通过 `SignJWT` 省略 `exp` 验证 401 `INVALID_ACCESS_TOKEN`。
- **confirm 重复/故障区分**（`uploads.ts`）：插入改为 `INSERT ... ON CONFLICT(image_id) DO NOTHING`，以 D1 `result.meta.changes` 判断：0 行返回 409 `PHOTO_ALREADY_CONFIRMED`；数据库异常返回 500 `PHOTO_INSERT_FAILED`，不再把其他数据库错误误报为重复确认；保留原有预查、归属与输入校验。
- **兼容预览配置警示**（`wrangler.preview.jsonc` / `README.md` / `docs/CLOUDFLARE_SETUP.md` / `docs/SECURITY.md`）：明确该配置与 `wrangler.jsonc` 共用 Worker 名 `terra-lens`、同一 D1 与 workers.dev 路由，不是隔离预览、Worker 没有只读模式，`deploy:preview` 会覆盖同名 Worker；安全预览必须使用独立 Worker 名、独立 D1 与独立子域。

### 13.3 最终验证结果

- `npm run typecheck`（app + worker + node）通过；`npm run build` 通过。最终初始 JS 335.08KB（Vite gzip 105.19KB）、CSS 211.17KB（gzip 42.94KB）；Explore/SearchDialog/Lightbox 等按需 chunk 保持不变。
- `npm test`：**2 files / 32 tests 全部通过**（Worker 26 + archive 6；新增 5 个 Worker 回归）。
- `npm run test:e2e`：**45 tests 全部通过**（约 3.5 分钟；desktop 39 + mobile 6）。新增 2 个 E2E（探索分享 fallback、上传配置错误保留），其余为原有搜索/键盘/画廊/移动/Worker 边界用例的回归断言。
- Lighthouse 13.9.1 最终构建（本机 Wrangler Dev + Chrome 无头，干净 demo seed）：
  - 移动模拟：**Performance 100 / Accessibility 100 / Best Practices 100 / SEO 100**；FCP 1.1s、LCP 1.1s、TBT 70ms、CLS 0、Speed Index 2.1s、TTI 4.4s、总传输 **1,264 KiB / 25 请求**。
  - 桌面 preset：**100 / 100 / 100 / 100**；FCP 0.3s、LCP 0.3s、TBT 0ms、CLS 0、Speed Index 0.8s、总传输 **1,732 KiB / 28 请求**。
- `npm audit --omit=dev`：0 vulnerabilities。项目无 lint 脚本，未声称执行 lint。
- 本地预览运行于 `http://127.0.0.1:8788`；测试与 Lighthouse 使用的本地 D1 已重新 seed 回演示档案。

### 13.4 残余风险与本轮未改项

1. **兼容预览配置未真正隔离**：`wrangler.preview.jsonc` 仍共用同名 Worker 与 D1，本轮只修正文档与配置头注释；安全预览需要实际修改 `name`、D1 绑定和 workers.dev 子域。
2. **限流顺序与 confirm**：Turnstile 在 `UPLOAD_RATE_LIMITER` 之前，且限流只覆盖 `/api/upload-url`，confirm 无独立限流；为不改变现有配额/速率语义与测试，本轮未重排或新增限流器。高流量部署建议提前边缘限流并为 confirm 增加独立规则。
3. **匿名上传确认归属**：匿名用户统一为 `usr_guest`，依赖高熵 `imageId` 不公开；任何同时获得 `imageId` 与直传 URL 的人理论上可抢先 confirm。彻底修复需要服务端一次性 nonce 与表结构迁移，本轮未改。
4. **预审图片 URL 可访问**：Images 直传 `requireSignedURLs: false`，预审/未通过图片的投递 URL 持有者可直接访问（不进入公开 API）；若需严格保密预审素材，应改为签名 URL 并调整展示链路。
5. **部署变量仍为空**：两个 wrangler 配置的 `TEAM_DOMAIN`、`POLICY_AUD`、`IMAGES_DELIVERY_BASE` 与 `BOOTSTRAP_ADMIN_EMAILS` 当前为空；部署前必须填写后才能启用 Access、生产图片投递与管理员引导。
6. **本地旁路边界**：dev bypass 依赖 loopback hostname + `ENVIRONMENT=development` + `DEV_*_BYPASS=true`，生产配置未设置这些变量；本轮未改，部署时不要把任何 `DEV_*` 写入生产 vars。
7. **自动化覆盖边界**：上传尺寸 token 竞态由代码审查确认，未加专门 E2E；`scrollbar-gutter` 方案因布局回归已回退，未纳入最终 CSS。未做真实 Safari/Firefox、多指硬件、线上 Access 交互或全站 axe 扫描；Lighthouse 数据为实验室合成结果，不是线上真实用户字段。
