# OmniScreen AI 辅助适配提示词模板

> 直接一键复制下方唯一提示词代码块发给任意 AI 编程助手（Claude Code / Gemini / Codex / Cursor）即可，无需手动拼接；Agent 会先盘点候选窗口清单并向开发者确认目标窗口、改造方式与适配选项，再动手修改。  
> 相关规范参考：[INTEGRATION_GUIDE.md](./INTEGRATION_GUIDE.md) · [API_CONTRACT_AND_ROADMAP.md](./API_CONTRACT_AND_ROADMAP.md)

```text
请帮我将 RimWorld Mod（或 RimWorld 本体 Core 的指定窗口）适配接入 OmniScreen 多窗口工作台（显示名 OmniScreen，packageId = Longifolene.Omniscreen）。

【第一步：先盘点候选窗口并确认方案（未确认前禁止修改任何文件）】
1. 扫描当前目录结构（如 About/About.xml、Source/、Defs/、WebUI 前端 HTML/CSS/JS、Textures/、已有 OmniScreen/ 等）；若目标是 RimWorld 本体（Core）或外部 Mod，按其目录结构或我指定的窗口名盘点。
2. 不要把整个 Mod 一锅端，先输出一份简明的【候选窗口 / 主题清单】向我汇报：
   - 若已有 WebUI：列出全部现存 HTTP 路由 / 页面入口 / 独立视图 Tab 及用途。
   - 若为纯游戏内窗口（包括本体 Core）：列出扫描到的主要 MainTabWindow / ITab / Window / Dialog / MainButtonDef，并标注“高推荐外置（表格、日志、曲线、状态监控）”与“建议跳过（设置窗、确认框、依赖主画面点选的交互窗）”。
   - 若含 UI 皮肤或贴图：列出可提取的皮肤变体 / 主题套数。
   - 若已有 OmniScreen/panels.json：列出已登记的面板，方便后续增量追加。
3. 给出你的推荐方案，并请我一次确认以下 3 项：
   - ① 目标范围（Scope）：本次只处理清单中的哪 1~N 个窗口（其余明确排除，禁止顺手改动），或由我直接指定具体窗口名。
   - ② 改造方式（二选一）：
     - 方式 A：原地改造本 Mod（直接在本 Mod 目录内修改）
     - 方式 B：新建独立伴生 / 补丁 Mod（不改动原 Mod 或本体任何文件，在旁边新建独立 Mod 目录；适配本体 Core 或未维护第三方 Mod 时自动锁定方式 B）
   - ③ 适配内容（可多选，方式 A / 方式 B 均可组合勾选）：
     - 选项 1：WebUI 面板接入 / 新建（逐个勾选窗口说明将采用的最轻路径：路径 1 已有路由接入 / 路径 2 零 C# 静态面板直调 RIMAPI / 路径 3 补最小 IRimApiExtension 数据端点）
     - 选项 2：主题包提取（将所选游戏内 UI 皮肤/贴图如 YART / RimThemes，或本 Mod 配色，提取为零代码 OmniScreen/themes/ 主题包供所有面板共用）
   （若选择方式 B 且采用路径 1，顺带向我确认目标 Mod 的已有 WebUI 路由与面板标题。）
4. 等待我回复确认后，再仅针对勾选范围执行最小化、可验证的修改。

【硬性反耦合红线（所有组合必须遵守）】
1. 严格单向协议：禁止硬编码其他第三方 Mod 的 packageId、localStorage 键名或私有 JS 全局函数名。
2. 零硬依赖：禁止在 .csproj 中添加对 Omniscreen.dll 的硬引用；若需在 C# 中调用注册或事件总线，必须使用运行时反射且未安装 OmniScreen 时静默跳过；About/About.xml 禁止将 Longifolene.Omniscreen 设为强依赖（modDependencies），仅可选添加 loadAfter。
3. 图片与媒体规范：小人肖像、立绘、物品/派系图标与单帧截图优先直接复用 RIMAPI 原生图片端点；自定义贴图与动态帧必须走 /api/v1/omniscreen/assets/{packageId}/{relPath}、/api/v1/omniscreen/texture 或 /api/v1/omniscreen/frame 二进制端点。严禁在 themes/*.json、panels.json 或 SSE 文本消息中嵌入大体积 Base64 图片（data:image/...）。
4. 独立降级与零破坏：未安装 OmniScreen 或用户在独立浏览器标签页打开时，原 Mod 所有功能必须照常运行且控制台零报错；不要破坏现有 API、路由、布局或构建脚本。

【OmniScreen v1.2.0 关键契约速查】
- 零代码自动发现目录：<TargetRoot>/OmniScreen/
  - panels.json：[{ "id", "title", "url", "allowStyleInjection" }]（数组，天然支持单 Mod 注册多个精选窗口）
  - panels/<windowId>/：可选，零 C# 纯静态面板目录（含 index.html / style.css / app.js，由静态白名单路由直接托管）
  - themes/<id>.json：{ id, name, nameEn, colorScheme, swatch: { bg, border, dots, btnBg, btnBorder, btnRadius, btnClipPath, btnImageUrl }, tokens, extraCss }，可选同目录 <id>.css
  - adapters/<panelId>.css：为第三方旧面板注入主题映射样式
  - assets/：按钮九宫格、纹理等静态素材
- 白名单静态托管 URL：/api/v1/omniscreen/assets/{packageId}/{relPath}（仅暴露 OmniScreen/ 目录，支持 .html/.css/.js/.json/.png/.svg 等原始文件 + ETag/Cache-Control；{packageId} 为存放该文件的 Mod 自身 packageId）
- 前端 1 行 SDK：<script src="/api/v1/omniscreen/sdk/bridge.js"></script>
  - window.OmniScreen：{ version, isEmbedded, getTheme(), setTheme(id), onThemeChange(cb), getVisibility(), onVisibilityChange(cb), openSharedSse(url, opts), subscribe(topic, cb), publish(topic, payload) }
- DOM 约定：body.embedded-mode；<html data-theme="<id>" data-color-scheme="dark|light" data-omni-visibility="visible|minimized|hidden">
- 全部 32 个标准 CSS 语义令牌：
  --bg-primary, --bg-header, --bg-secondary, --bg-card, --bg-canvas, --bg-log, --bg-tertiary,
  --border-subtle, --border-strong, --border-divider,
  --text-normal, --text-header, --text-muted,
  --brand, --brand-hover, --brand-text,
  --green, --yellow, --red,
  --btn-bg, --btn-bg-hover, --btn-border, --btn-border-hover, --btn-text,
  --btn-primary-bg, --btn-primary-bg-hover, --btn-primary-border, --btn-primary-text,
  --radius-btn, --radius-panel, --radius-badge, --radius-card
- C# 反射精确签名（注意：展示名为 OmniScreen，但 C# 命名空间与 packageId = Longifolene.Omniscreen 为历史冻结拼写 Omniscreen，反射字符串严格区分大小写）：
  - Omniscreen.PanelRegistry.Register(string id, string title, string url)
  - Omniscreen.ThemeRegistry.RegisterFromJson(string json, string sourceMod)
  - Omniscreen.EventBus.Publish(string topic, object payload)
  - Omniscreen.EventBus.PublishBinaryFrame(string topic, string mimeType, byte[] data)

【实施细则（仅针对我确认的“目标窗口 + 改造方式 + 适配内容”组合执行）】

- 【改造方式】确定目标根目录 <TargetRoot>：
  - 方式 A（原地改造本 Mod）：<TargetRoot> 为当前 Mod 根目录；严格只改与已勾选窗口相关的代码/文件，不触碰无关窗口、游戏内 XML、Textures 或构建脚本。
  - 方式 B（新建独立伴生 / 补丁 Mod）：绝不修改原 Mod 或 RimWorld 本体任何文件，在旁边新建独立 Mod 目录作为 <TargetRoot>，并创建 About/About.xml（含清晰的 name、author、packageId、supportedVersions、description 与可选 loadAfter；不将 Longifolene.Omniscreen 设为强依赖）。优先零 C#（路径 1 / 路径 2 禁止引入多余 DLL）；仅当选中窗口确有 RIMAPI 数据缺口（路径 3）时，才允许携带最小数据桥接 DLL。

- 【选项 1：WebUI 面板接入 / 新建（逐窗口隔离，支持增量追加）】
  - 公共步骤：在 <TargetRoot>/OmniScreen/panels.json 中为每一个已勾选窗口登记一条 { id, title, url, allowStyleInjection }（普通 UI 设为 true，小地图/自定义画布设为 false）；未勾选窗口严禁写入；若 panels.json 已存在，必须增量追加并保留既有条目。
  - 按每个选中窗口的现状选择最轻实现路径：
    - 路径 1 — 该窗口已有现成 WebUI 路由：
      - 方式 A（原地改造）：
        1. 在该页面 HTML 中引入 <script src="/api/v1/omniscreen/sdk/bridge.js"></script>，确保脱离 OmniScreen 时静默降级零报错。
        2. 将硬编码颜色与圆角映射到上述 32 个标准 CSS 语义令牌，保留原配色作为 var(--token, fallback) 默认值；确保亮色（ratkin / milira）与暗色主题下文字对比度 >= 4.5:1。
        3. 补充 body.embedded-mode 样式规则：移除多余最外层边框/阴影/圆角，隐藏独立弹窗或独立标题栏按钮。
        4. 接入 window.OmniScreen.onVisibilityChange(state => ...)：当 state === 'minimized' 时暂停轮询定时器与高频 <canvas> 重绘，恢复为 'visible' 时立即恢复并刷新一次。
        5. 若使用了 EventSource（SSE），当 window.OmniScreen?.openSharedSse 或 subscribe 可用时优先复用共享信道，避免多窗口耗尽浏览器 HTTP/1.1 同源 6 连接上限。
        6. （可选）仅当需要动态面板名或运行时推送事件时，新增零硬依赖的 C# 反射桥接类（严格捕获缺失程序集与异常），不要添加 Omniscreen.dll 引用。
      - 方式 B（独立补丁）：
        - 创建 <TargetRoot>/OmniScreen/adapters/<panelId>.css，通过 CSS 选择器覆盖该面板硬编码配色并映射到标准 CSS 语义令牌，在 body.embedded-mode 下隐藏冗余外框。
    - 路径 2 — 尚无 WebUI，但 RIMAPI 现成端点已覆盖所需数据（零 C# 首选，适用于多数本体窗口）：
      1. 在 <TargetRoot>/OmniScreen/panels/<windowId>/ 下编写纯原生零构建静态页面（index.html、style.css、app.js），直接调用 RIMAPI 现有接口渲染该窗口，严禁引入 Node/打包工具或外部 CDN。
      2. 在 panels.json 中将 url 指向 /api/v1/omniscreen/assets/{packageId}/panels/<windowId>/index.html（{packageId} 取自 <TargetRoot>/About/About.xml）。
      3. 原生引入 bridge.js，直接使用 32 个标准 CSS 语义令牌，并完整实现 body.embedded-mode、onVisibilityChange 最小化降频与共享信道复用。
    - 路径 3 — 尚无 WebUI，且 RIMAPI 缺少该窗口所需数据：
      1. 仅针对已勾选窗口补充最小化 IRimApiExtension 数据端点（只暴露该窗口必需的只读/最小写接口，不要顺手暴露无关系统；严禁硬引用 Omniscreen.dll，高频推送通过反射调用 Omniscreen.EventBus）。
      2. 前端页面优先放入 <TargetRoot>/OmniScreen/panels/<windowId>/ 静态托管（或由该扩展路由托管），并遵守路径 2 的全部前端规范。

- 【选项 2：主题包提取（方式 A / 方式 B 通用，零 C# 改动）】
  1. 读取原 Mod 的色板配置、前端配色或游戏内 UI 贴图（窗口底色、边框色、强调色、按钮九宫格贴图等），将核心按钮/纹理素材复制到 <TargetRoot>/OmniScreen/assets/（严禁转为 Base64 写入 JSON；不要修改原 Mod 的任何游戏内 XML、Textures 或 C# 源码）。
  2. 创建 <TargetRoot>/OmniScreen/themes/<theme-id>.json，填写：
     - id、name、nameEn、colorScheme（"dark" 或 "light"）
     - swatch：bg、border、dots、btnBg、btnBorder、btnRadius、btnClipPath、btnImageUrl（使用 /api/v1/omniscreen/assets/{packageId}/assets/...，其中 {packageId} 取自 <TargetRoot>/About/About.xml）
     - tokens：完整映射全部 32 个标准 CSS 语义令牌，确保各级文本与背景 WCAG 对比度 >= 4.5:1
     - extraCss（或同目录新建 <theme-id>.css）：补充按钮九宫格 border-image、斜切 clip-path 或滚动条样式

【修改完成后自检清单（逐项核验并汇报结果）】
[ ] 范围收敛校验：仅处理了开发者勾选的目标窗口，未擅自改动或暴露清单外的其他窗口/路由；增量追加时保留了原有 panels.json 条目。
[ ] JSON 语法校验：panels.json 与 themes/*.json 为合法 UTF-8 无 BOM JSON，无尾随逗号或注释错误。
[ ] 无硬耦合校验：无硬引用 Omniscreen.dll，About.xml 无强依赖，无硬编码其他 Mod 的 packageId / localStorage / 私有 JS 全局函数。
[ ] 无 Base64 大图校验：JSON 与 SSE 文本消息中未嵌入 data:image/... 大块数据。
[ ] 独立降级校验：未加载 OmniScreen（window.OmniScreen 为 undefined）时页面零报错、功能完整。
[ ] 主题对比度校验：暗色与亮色主题下正文/次要文字与背景的 WCAG 对比度均 >= 4.5:1。
[ ] 内嵌精简校验：启用 body.embedded-mode 时无重复外框、独立弹窗按钮已隐藏。
[ ] 连接数校验：嵌入 OmniScreen 后不会新增多余的独立 SSE 长连接（同 Mod 多窗口共享连接）。
[ ] 原功能回归：原 Mod / 本体既有功能、构建与交互零破坏。
```
