# OmniScreen AI 辅助适配提示词模板

> 直接一键复制下方唯一提示词代码块发给任意 AI 编程助手（Claude Code / Gemini / Codex / Cursor）即可，无需手动拼接；Agent 会先勘察当前 Mod 目录并向开发者确认改造方式与适配选项，再动手修改。  
> 相关规范参考：[INTEGRATION_GUIDE.md](./INTEGRATION_GUIDE.md) · [API_CONTRACT_AND_ROADMAP.md](./API_CONTRACT_AND_ROADMAP.md)

```text
请帮我将当前 RimWorld Mod 适配接入 OmniScreen 多窗口工作台（显示名 OmniScreen，packageId = Longifolene.Omniscreen）。

【第一步：先勘察并询问方案（未确认前禁止修改任何文件）】
1. 先扫描当前 Mod 目录结构（如 About/About.xml、Source/、WebUI 前端 HTML/CSS/JS、Textures/ 等），判断该项目属于 WebUI Mod、游戏内 UI 皮肤/贴图 Mod，还是两者兼有。
2. 用简短几句话向我汇报勘察结果，并向我确认以下两个维度的选择（同时给出你的推荐组合）：
   - 改造方式（二选一）：
     - 方式 A：原地改造本 Mod（直接在本 Mod 目录内新增 OmniScreen/，按需改造 WebUI / C#）
     - 方式 B：新建独立兼容补丁 Mod（不改动原 Mod 任何文件，在旁边新建极简零代码补丁 Mod 目录）
   - 适配内容（可多选，方式 A 与方式 B 均可组合勾选）：
     - 选项 1：WebUI 面板接入（将本 Mod 的 WebUI 接入 OmniScreen 面板、主题联动、内嵌精简与信道复用）
     - 选项 2：主题包提取（将游戏内 UI 皮肤/贴图 Mod 如 YART / RimThemes，或本 Mod 自带配色，提取为零代码 OmniScreen/themes/ 主题包供所有面板共用）
   （若选择方式 B 且包含选项 1，顺带向我确认目标 Mod 的已有 WebUI 路由与面板标题。）
3. 等待我回复确认后，再按下方对应的“改造方式 + 适配内容”组合执行最小化、可验证的修改。

【硬性反耦合红线（所有组合必须遵守）】
1. 严格单向协议：禁止硬编码其他第三方 Mod 的 packageId、localStorage 键名或私有 JS 全局函数名。
2. 零硬依赖：禁止在 .csproj 中添加对 Omniscreen.dll 的硬引用；若需在 C# 中调用注册或事件总线，必须使用运行时反射且未安装 OmniScreen 时静默跳过；About/About.xml 禁止将 Longifolene.Omniscreen 设为强依赖（modDependencies），仅可选添加 loadAfter。
3. 图片与媒体规范：小人肖像、立绘、物品/派系图标与单帧截图优先直接复用 RIMAPI 原生图片端点；自定义贴图与动态帧必须走 /api/v1/omniscreen/assets/{packageId}/{relPath}、/api/v1/omniscreen/texture 或 /api/v1/omniscreen/frame 二进制端点。严禁在 themes/*.json、panels.json 或 SSE 文本消息中嵌入大体积 Base64 图片（data:image/...）。
4. 独立降级与零破坏：未安装 OmniScreen 或用户在独立浏览器标签页打开时，原 Mod 所有功能必须照常运行且控制台零报错；不要破坏现有 API、路由、布局或构建脚本。

【OmniScreen v1.2.0 关键契约速查】
- 零代码自动发现目录：<TargetRoot>/OmniScreen/
  - panels.json：[{ "id", "title", "url", "allowStyleInjection" }]
  - themes/<id>.json：{ id, name, nameEn, colorScheme, swatch: { bg, border, dots, btnBg, btnBorder, btnRadius, btnClipPath, btnImageUrl }, tokens, extraCss }，可选同目录 <id>.css
  - adapters/<panelId>.css：为第三方旧面板注入主题映射样式
  - assets/：按钮九宫格、纹理等静态素材（通过白名单路由暴露）
- 静态资产 URL：/api/v1/omniscreen/assets/{packageId}/{relPath}（仅暴露 OmniScreen/ 目录，原始二进制 + ETag/Cache-Control；{packageId} 为存放该资产的 Mod 自身 packageId）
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

【实施细则（按我确认的“改造方式 + 适配内容”组合执行）】

- 【改造方式】确定目标根目录 <TargetRoot>：
  - 方式 A（原地改造本 Mod）：<TargetRoot> 为当前 Mod 根目录，不改动无关的游戏内 XML、Textures 或构建脚本。
  - 方式 B（新建独立兼容补丁 Mod）：绝不修改原 Mod 任何文件，在旁边新建极简补丁 Mod 目录作为 <TargetRoot>，并创建 About/About.xml（含清晰的 name、author、packageId、supportedVersions、description 与可选 loadAfter；不将 Longifolene.Omniscreen 设为强依赖；补丁包内禁止包含 C# DLL 或大体积 Base64 图片）。

- 【选项 1：WebUI 面板接入】
  - 公共步骤：在 <TargetRoot>/OmniScreen/panels.json 声明面板的 id、title、相对 url（如 /api/v1/<mod>/ui）及合理的 allowStyleInjection（普通 UI 为 true，纯小地图/自定义画布视情况设为 false）。
  - 若为方式 A（原地改造）：
    1. 在 WebUI HTML 中引入 <script src="/api/v1/omniscreen/sdk/bridge.js"></script>，确认脱离 OmniScreen 时静默降级零报错。
    2. 梳理 WebUI CSS，将硬编码颜色与圆角映射到上述 32 个标准 CSS 语义令牌，保留原配色作为 var(--token, fallback) 默认值；确保亮色（ratkin / milira）与暗色主题下文字对比度 >= 4.5:1。
    3. 补充 body.embedded-mode 样式规则：移除多余最外层边框/阴影/圆角，隐藏独立弹窗或独立标题栏按钮。
    4. 接入 window.OmniScreen.onVisibilityChange(state => ...)：当 state === 'minimized' 时暂停轮询定时器与高频 <canvas> 重绘，恢复为 'visible' 时立即恢复并刷新一次。
    5. 若本 Mod 使用了 EventSource（SSE），当 window.OmniScreen?.openSharedSse 或 subscribe 可用时优先复用共享信道，避免多窗口耗尽浏览器 HTTP/1.1 同源 6 连接上限。
    6. （可选）仅当需要动态面板名或运行时推送事件时，新增一个零硬依赖的 C# 反射桥接类（严格捕获缺失程序集与异常），不要添加 Omniscreen.dll 引用。
  - 若为方式 B（独立补丁）：
    - 创建 <TargetRoot>/OmniScreen/adapters/<panelId>.css，通过 CSS 选择器覆盖原面板硬编码配色，映射到标准 CSS 语义令牌（--bg-* / --border-* / --text-* / --btn-* / --radius-*），并在 body.embedded-mode 下隐藏冗余外框。

- 【选项 2：主题包提取（方式 A / 方式 B 通用，零 C# 改动）】
  1. 读取原 Mod 的色板配置、前端配色或游戏内 UI 贴图（窗口底色、边框色、强调色、按钮九宫格贴图等），将核心按钮/纹理素材复制到 <TargetRoot>/OmniScreen/assets/（严禁转为 Base64 写入 JSON；不要修改原 Mod 的任何游戏内 XML、Textures 或 C# 源码）。
  2. 创建 <TargetRoot>/OmniScreen/themes/<theme-id>.json，填写：
     - id、name、nameEn、colorScheme（"dark" 或 "light"）
     - swatch：bg、border、dots、btnBg、btnBorder、btnRadius、btnClipPath、btnImageUrl（使用 /api/v1/omniscreen/assets/{packageId}/assets/...，其中 {packageId} 取自 <TargetRoot>/About/About.xml）
     - tokens：完整映射全部 32 个标准 CSS 语义令牌，确保各级文本与背景 WCAG 对比度 >= 4.5:1
     - extraCss（或同目录新建 <theme-id>.css）：补充按钮九宫格 border-image、斜切 clip-path 或滚动条样式

【修改完成后自检清单（逐项核验并汇报结果）】
[ ] JSON 语法校验：panels.json 与 themes/*.json 为合法 UTF-8 无 BOM JSON，无尾随逗号或注释错误。
[ ] 无硬耦合校验：无硬引用 Omniscreen.dll，About.xml 无强依赖，无硬编码其他 Mod 的 packageId / localStorage / 私有 JS 全局函数。
[ ] 无 Base64 大图校验：JSON 与 SSE 文本消息中未嵌入 data:image/... 大块数据。
[ ] 独立降级校验：未加载 OmniScreen（window.OmniScreen 为 undefined）时页面零报错、功能完整。
[ ] 主题对比度校验：暗色与亮色主题下正文/次要文字与背景的 WCAG 对比度均 >= 4.5:1。
[ ] 内嵌精简校验：启用 body.embedded-mode 时无重复外框、独立弹窗按钮已隐藏。
[ ] 连接数校验：嵌入 OmniScreen 后不会新增多余的独立 SSE 长连接。
[ ] 原功能回归：原 Mod 既有功能、构建与交互零破坏。
```
