# Terra Lens · Design System — The Living Archive

> 不是图片网站，而是一座关于野生世界的数字摄影博物馆。  
> 深色展厅负责沉浸，编辑式排版负责叙事，档案数据负责可信度。

## 1. 艺术方向

**The Living Archive / 活的档案** 把三种气质压在同一条视觉线索里：

1. **摄影展厅的暗**：近黑曜石绿墙面（`#080d0a`）让照片本身发光；没有紫蓝渐变、霓虹或发光描边。
2. **摄影画册的静**：中文标题使用 Noto Serif SC，英文与数字使用 Fraunces；大字号、宽留白、非对称网格。界面元素保持直线、细边、少圆角，避免“卡片堆叠”的 SaaS 模板感。
3. **自然史档案馆的准**：琥珀只用于索引、策展标记与可操作入口；苔藓绿用于物种与生态信息；EXIF、编号、时间和坐标均使用等宽字体并真实取自 D1 数据。

首页是全幅摄影开场，而不是一块带插画的营销 Hero：实际展出作品集的封面成为满屏幻灯片，标题、物种、摄影师与专题信息从照片的暗部自然出现。

## 2. Design Tokens (`src/client/styles/tokens.css`)

| 类别 | Tokens |
|---|---|
| 展厅底色 | `--tl-bg #080d0a` · `--tl-bg-deep #050907` · `--tl-bg-soft #101512` · `--tl-pine #1b241f` |
| 纸张与文字 | `--tl-paper #f2efe7` · `--tl-paper-soft #dcd8cd` · `--tl-fog #a4ada5` · `--tl-mist #7e8d84` |
| 强调色 | `--tl-amber #c9a66b` · `--tl-amber-bright #e3c895` · `--tl-amber-ink #17130c` · `--tl-moss #b8c7a3` · `--tl-moss-bright #d4e0c4` |
| 线条 | `--tl-line` / `--tl-line-soft` / `--tl-line-strong`（低对比细线，不靠厚重卡片阴影分区） |
| 字体 | `--tl-font-display`: Fraunces → Noto Serif SC；`--tl-font-serif-cn`: Noto Serif SC；`--tl-font-sans`: Manrope → 系统中文字体；`--tl-font-mono`: 系统等宽 |
| 容器 | `--tl-container 1520px`（≥1800px 1640px），`--tl-container-narrow 1240px`，`--tl-gutter clamp(20px, 4.2vw, 64px)` |
| 间距 | 4 / 8 / 12 / 16 / 24 / 32 / 48 / 64 / 96 / 128 / 176 px |
| 圆角 | 2px（按钮、输入、标签）；4–8px（面板/模态）；50%（仅图标按钮与圆形箭头载体） |
| 动效 | 主缓动 `cubic-bezier(0.22, 1, 0.36, 1)`；按压 100ms，按钮 180ms，弹窗 260ms，图像 420ms，首屏切换 850ms，自动轮播 7000ms |

与旧版后台共用的 `--ink / --paper / --amber / --font-display / --button` 等别名映射到新 Tokens；Studio 页面由 `studio-redesign.css` 对齐新面板、细边与矩形控件语言。

## 3. 字体策略

- **Fraunces Variable** 与 **Manrope Variable** 自托管（`@fontsource-variable`），仅含拉丁字形，体积极小。
- **Noto Serif SC** 不再整包加载 101 个 unicode-range 分片。改为按当前界面与演示档案使用的 ~964 个字符（870 个中文/标点 + ASCII）制作的两个 WOFF2 子集，共 **344 KB**，由 `public/fonts/noto-serif-sc-{1,2}.woff2` 自托管，`fonts.css` 声明 UNICODE-RANGE。  
  - 生产中出现子集之外的汉字时，自动回退到 `"Songti SC", "STSong", "SimSun", serif`，不会出现豆腐块，也不会额外请求字体分片。  
  - 子集字体来自 Google Fonts Noto Serif SC v36，SIL OFL 1.1；许可文本在 `public/fonts/NotoSerifSC-OFL.txt`。重新生成子集的方法见 `docs/REDESIGN.md`。
- 中文正文不依赖 Web 字体：使用 Manrope + `PingFang SC / Noto Sans SC / Microsoft YaHei` 回退；中文展示标题才使用子集宋体。
- 所有字体 `font-display: swap`；文字在字体加载前后都能使用。

## 4. 色彩与层次

- **深色为主**：首页、探索、策展、作品详情、上传与 Studio 都在近黑松绿与深森林黑中，照片是最高亮度的元素。
- **不使用整幅黑色蒙版压暗照片**：Hero 使用只覆盖文字侧与下缘的局部渐变（左/底/顶三束），画面中心与主体保留原始亮度。竖构图会切换到更偏下的遮罩。
- **琥珀金**只标记策展动作、当前状态、编号与链接；**苔藓绿**只承载物种/生态语义；错误用低饱和锈红，不用大面积警示色。
- **状态不单靠颜色**：按钮 loading 保留原宽度并显示旋转符；禁用状态同时有 `aria-disabled` / `opacity`；表单错误是 `role="alert"` 文本；搜索分组有文字标题与 `aria-label`。

## 5. 布局与栅格

- 12 列作为叙事网格的思想（不强制全局 grid）：`home-exhibitions` 是一张横向轮播的大幅“图像 1.2 : 文字 0.8”展览卡片（≤900px 上下堆叠）；`新近入档` 是统一的横向卡片带（桌面卡 400×421px、移动 300×345px，3:2 画框 + 固定说明区，五张一行并可横向滚动）；`home-index` 3 列；`collection detail` 1.25/0.75 分栏；`artwork` 1fr / 310–368px 信息栏。
- **探索页**使用 CSS multi-column masonry：≥1600px 5 列、1200–1599px 4 列、900–1199px 3 列、481–899px 2 列、≤480px 1 列；列顺序 = DOM 顺序 = Tab 顺序（从上到下逐列）。
- **不同页面用不同节奏**：首页是满屏摄影 → 悬停滚轮翻览的本期展览卡片 → 错落新近 → 检索式索引目录 → 宣言 → 全幅邀请；探索是工具条 → 纯照片瀑布；专题页是大型刊头 → 整幅封面 → 错落展品；作品页是“展台 + 档案侧栏”。
- 所有图片保留原始宽高比（`width/height` 来自 D1），不以统一 `object-fit: cover` 的固定卡片裁掉动物头部。作品详情主图使用 `object-fit: contain`，不裁切。

## 6. 动效系统

所有动画都服务于理解或直接反馈。**原生滚动 + 无平滑劫持**：Lenis/GSAP 已从依赖与代码中移除。仅两处局部接管滚轮：①“本期展览”卡片带只有真实鼠标移动进入后才激活，到最后一场向下（或第一场向上）立即交还页面滚动；②“新近入档”卡片带悬停时把向下/向上滚轮转成横向滚动，且到两端仍不让页面滚动，移出区域才恢复页面纵向滚动。

| 场景 | 动效 | 规则 |
|---|---|---|
| 首屏轮播 | 850ms 交叉淡入 + 8.5s 极轻缩放（1.065 → 1.005） | 7s 自动；悬停/键盘焦点/暂停按钮/页面不可见都会停；恢复时重新计满 7s |
| 首屏进度线 | 当前段的 `scaleX` 7s linear | 暂停时清空、恢复时重新开始，与计时器一致；移动端为只读指示，避免小触控目标 |
| 导航吸顶 | 60px 后由透明过渡为半透明模糊 + 细边 | 约 320ms；非首页始终实底 |
| 菜单/抽屉/对话框 | 220–320ms opacity/translate | 原生 `<dialog>`/`showModal()`，焦点由浏览器约束，Esc 关闭并恢复 |
| 照片 hover | 图片 scale ≤1.035 / 420–560ms | 卡片自身不位移；触摸设备不依赖 hover，操作始终可见 |
| 图像加载 | 骨架 shimmer → opacity 420ms 渐显 | 缓存命中也检查 `img.complete`；加载失败显示占位与“重试” |
| 全站文案浮现 | CSS `view(block)` 滚动进度时间轴，`animation-range: cover 0% → (36% + i×2%)`；`cover` 长度 = 视口 + 元素高度，短标题也能随约 300–330px 滚动缓慢显现（比最初 24% 范围慢约 1.5 倍） | 上移 26px + 透明度 0→1，仅动 `opacity/transform`；回到顶部（元素离开下方视口）时间轴回卷，再次下滑重播；`.tl-scroll-char` 对“本期展览”四字以 0–24% + 2.5%/字错峰更缓地上浮；JS 只做自动加类与 `unsupported/reduced` 回退 |
| 文案回退 | 无原生 `view()` 时 IntersectionObserver + CSS transition；进入加 `.is-visible`、离开移除 | `@supports ((animation-timeline: view()) and (animation-range: entry))` 同时检测；回退渐显放慢到 opacity 980ms / transform 1180ms，错峰 80ms；`prefers-reduced-motion` 无动画直接可读；Studio、表单控件、弹窗不参与 |
| 本期展览卡片 | 760ms `cubic-bezier(.22,1,.36,1)` 横向轨道切换；图片 hover 轻放大 900ms | 真实 `pointermove` 后才武装滚轮；单手势锁 760ms + 110ms 静默门槛；最后一场滚轮向下不 `preventDefault`，交还页面；reduced-motion 轨道 0ms |
| 新近入档横向卡片 | 原生 `overflow-x:auto` 横向滚动；桌面滚轮 delta 1:1 写入 `scrollLeft`；箭头 `scrollTo({behavior:smooth})`；触摸 `scroll-snap-type:x mandatory` | 悬停卡片带（含控制条）时 `wheel` `{passive:false}` 全部 `preventDefault`，上下/左右滚轮均映射为横向，左右尽头也不漏滚页面；移出才恢复纵向滚动；卡片固定同宽同高（3:2 图 + 固定说明区）；卡片说明文字不参与纵向浮现，避免横向浏览时被裁切/半透明；reduced-motion 按钮即时滚动、无 rail transition |
| 页脚 Terra Lens | Canvas 2D 光栅大字按网格块切片，指针附近水平位移 + 少量纵向漂移，能量、坐标均缓动 | 径向距离 `hypot(dx, dy×1.35)` 经 `(1-d/r)^1.65` 衰减；位移只在半径内、越近越大；指针离开约 1s 内能量归零；只重建受影响块；鼠标专用；触摸/reduced-motion 不创建 canvas |
| reduced motion | 去掉位移/缩放/自动播放/进度动画；颜色反馈保留 1ms | 自动轮播暂停按钮禁用并说明原因；全屏查看器无过渡；原生滚动 |

## 7. 关键组件规则

- **按钮**：矩形 2px 圆角，主操作用琥珀实底，次操作用细边；有 hover / active（scale .98）/ disabled / loading；图标箭头仅作方向补充。
- **图像媒体盒 `PlateImage`**：统一管理加载渐显、骨架、错误占位与重试、缓存命中 `complete` 检查；外框宽高比由真实图片尺寸或所在帧拥有，因此失败时占位不会塌陷。
- **照片卡 `PhotoCard`**：图片保持原始比例；点击图片进入作品档案；右上放大按钮打开全屏（桌面 hover/focus 出现，触摸常显）；桌面 hover 图内底部出现标题/物种/摄影师/所属专题，移动端改用图下常驻说明，避免 hover-only。
- **全屏查看器 `Lightbox`**：桌面与移动端共享一套缩放模型——滚轮/按钮/双击围绕焦点缩放，放大后单指/鼠标拖动平移（以真实显示的 contain 尺寸限位），双指捏合同时追踪距离与中点；未放大时触摸横滑才切换作品，放大后不会误切换。工具栏 3.6s 空闲淡出，鼠标/键盘活动唤醒，焦点位于工具栏时不隐藏；关闭按钮常驻。关闭恢复原滚动与触发焦点。
- **搜索 `SearchDialog`**：命令面板式原生 dialog；`Ctrl/⌘+K` 或导航搜索按钮；输入 150ms 防抖；结果按“摄影作品 / 策展专题 / 生态索引”分组；`↑↓` 选择、`Enter` 打开、`Esc` 关闭、点击遮罩关闭；高亮真实匹配子串；历史存 localStorage 可清空；没有结果时解释仅搜索公开审核内容。
- **筛选 `ExploreFilters`**：桌面吸顶工具条（关键词 + 作品集/摄影师/物种/地点 + 仅首页精选 + 排序）；≤1250px 折叠进底部抽屉；已选条件 chip 可单独删除或一键清空；数量用 `aria-live` 播报；移动端搜索与排序同排。
- **原生模态优先**：移动菜单、筛选抽屉、搜索、查看器、Studio 的新建/撤销确认都用原生 `<dialog>`；没有手写 `role="dialog"`、`aria-modal` 或手动焦点陷阱。
- **本期展览滚轮卡片 `WheelExhibitions`**：桌面显示当前卡片，非当前卡片 `aria-hidden` 且链接 `tabIndex=-1`；触摸设备使用原生水平滚动 + `scroll-snap-type: x mandatory`，箭头按钮调用 `scrollTo`；计数器、圆点（44×44 触控目标，`aria-current`）、箭头、键盘 `ArrowLeft/Right/Home/End` 与 `role=status` 播报同步；边界箭头 `aria-disabled` 保持可聚焦。
- **新近入档横向卡片 `RecentGallery`**：`role=region` + `aria-roledescription=carousel`，每张 `role=group` + `aria-roledescription=slide` + 中文位置标签；整卡是一层 `<Link>` 覆盖（可访问名称“查看作品《…》的影像档案”），图片/标题/物种/摄影师/入档日期一目了然；固定宽高、3:2 封面裁切保证五张严格同尺寸。上一张/下一张按钮位于 DOM 轨迹之前（视觉在下方），44×44 触控目标、边界 `aria-disabled` 保留焦点；原生横向滚动容器 `tabIndex=0` 可聚焦，此时 ←/→ 步进一张、Home/End 到两端（仅 `event.target === currentTarget`，不拦截卡片内链接/按钮）。`scrollend`（无支持时 160ms 防抖）后，仅当可见卡片重叠 ≥30% 才计入状态范围，通过 `role=status` 播报“当前显示第 N 至 M 张，共 5 张：《…》”。切换箭头用 `pendingTargetRef` 累积快速点击，滚轮会取消待定目标；`ResizeObserver` 重算进度/按钮状态。
- **文案浮现 `useScrollTextReveal`**：在 `.site-shell` 上以 MutationObserver 自动给公共页面的标题/正文/卡片说明/页脚文案添加 `.tl-scroll-text`，同级元素按 DOM 顺序写入 `--tl-scroll-i` 做轻微错峰；不匹配表单控件、Studio、搜索/全屏 dialog 内部。性能：仅合成属性，`prefers-reduced-motion` 全部关闭；`@supports` 门槛防止半支持浏览器跳过滚动进度。
- **页脚指针场 `FooterWordmark`**：Canvas 字体由隐藏的 DOM 文本计算样式读取，显式 `document.fonts.load` 后重绘并标记 `data-wordmark-ready`；当前指针场以 `devicePixelRatio ≤ 2` 绘制；`data-wordmark-effect=canvas|static`、`data-wordmark-active`、`data-wordmark-energy` 作为可验证状态；不承载链接/信息，`aria-hidden`。

## 8. 无障碍清单

- 语义化 `header/nav/main/article/section/aside/footer`，每页一个清晰 `h1`；Hero 与本期展览轮播均带 `aria-roledescription="carousel"`，手动切换通过 `role="status"` 宣布新作品；装饰性大字标 `aria-hidden`，页面主品牌链接提供可访问名称。
- 所有图片有描述性 `alt`；纯装饰图 `alt=""` + `aria-hidden`；图标按钮均有 `aria-label`，图标 `aria-hidden`。
- 表单标签持久可见、必填 `*` + `aria-hidden`、提示与错误通过 `aria-describedby` 关联；失败用 `role="alert"` 并在提交后保留输入；错误文本说明如何修复。
- 键盘可达：全局跳转链接、原生对话框焦点陷阱与返回、Tab 顺序与画廊 DOM/视觉顺序一致、全屏查看器方向键/`+`/`-`/`0`/`Home`/`End`/`i`。
- 触控目标：移动端主导航项最低 62px、关闭/搜索/菜单/箭头/展览圆点 44px、页脚链接 34–44px；Hero 小进度段在粗指针设备改为只读，避免 21×28px 可点击目标（Lighthouse 移动端 accessibility 100）。
- `prefers-reduced-motion` 覆盖所有位移、缩放、轮播自动播放与加载 shimmer。

## 9. 性能守则（已实施）

- 首屏只加载 Home 路由与必要组件；Explore / 各详情 / Upload / Review / Admin / SearchDialog 都是动态 chunk；Lightbox 随详情/探索 chunk 按需加载；Turnstile 脚本只在真正挂载上传表单且非 dev bypass 时注入。
- 字体子集化（344KB → 原先加载的 31 个分片约 2.3MB）；`/fonts/*` 与 `/assets/*` 长期缓存。
- 首页下方展厅用 `content-visibility: auto` + `contain-intrinsic-size`，把首帧的样式/布局/绘制留给首屏。
- 所有图片 `srcset` 3 档（400/1200/2400w）+ `sizes`；Hero 首图 `fetchpriority="high"`；下一张 Hero 在首图绘制后预加载；其余图片 lazy；Lightbox 才加载最高公开变体（hero），并预取相邻两张。
- 只读公开模型缓存 30s，刷新保留旧结果并在后台更新；页面卸载/重载有 generation 保护；筛选在快照上同步计算，无逐键网络竞态。
- Lighthouse 13.9.1（本地 Wrangler Dev，模拟移动 Slow 4G + 4× CPU，最终构建）：Performance / Accessibility / Best Practices / SEO 全部 100；LCP 1.1s、TBT 60ms、CLS 0、Speed Index 2.2s、传输 1264 KiB / 25 请求。详见 `docs/REDESIGN.md` §12。
