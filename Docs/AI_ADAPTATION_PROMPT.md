# OmniScreen AI 辅助适配提示词模板（AI Adaptation Prompt）

> 复制下方对应语言与场景的提示词，粘贴到任意 AI 编程助手（Claude Code / Gemini / Codex / Cursor）即可一次性完成 RimWorld Mod 对 **OmniScreen**（`packageId = Longifolene.Omniscreen`）的规范接入。  
> 相关技术规范参考：[INTEGRATION_GUIDE.md](./INTEGRATION_GUIDE.md) · [API_CONTRACT_AND_ROADMAP.md](./API_CONTRACT_AND_ROADMAP.md)

---

## 一、中文版提示词模板

### 通用前置指令（每次必选，与下方任一场景拼接发送）

```text
请帮我将当前 RimWorld Mod 适配接入 OmniScreen 多窗口工作台（显示名 OmniScreen，packageId = Longifolene.Omniscreen）。

【硬性反耦合红线（严禁违反）】
1. 严格单向协议：禁止硬编码其他第三方 Mod 的 packageId、localStorage 键名或私有 JS 全局函数名。
2. 零硬依赖：禁止在 .csproj 中添加对 Omniscreen.dll 的硬引用；若需在 C# 中调用注册或事件总线，必须使用运行时反射（且未安装 OmniScreen 时静默跳过）。
3. 禁止内联大图：严禁在 themes/*.json、panels.json 或 SSE 文本消息中写入大体积 Base64 图片（data:image/...），必须使用相对 URL 指向 OmniScreen/ 目录资产或二进制端点。
4. 独立降级：未安装 OmniScreen 或用户直接在独立浏览器标签页打开时，原 Mod 所有功能必须照常运行且无报错。
5. 保护现有功能：不要破坏现有 API、路由、布局或构建脚本。

【OmniScreen 关键约定】
- 零代码自动发现目录：<ModRoot>/OmniScreen/
  - panels.json：[{ id, title, url, allowStyleInjection }]
  - themes/<id>.json：{ id, name, nameEn, colorScheme, swatch: { bg, border, dots, btnBg, btnBorder, btnRadius, btnClipPath, btnImageUrl }, tokens, extraCss }，可选同目录 <id>.css
  - adapters/<panelId>.css：为第三方旧面板注入主题映射样式
- 静态资产 URL：/api/v1/omniscreen/assets/{packageId}/{relPath}（仅暴露 OmniScreen/ 白名单目录，原始二进制 + 缓存）
- 前端 1 行 SDK：<script src="/api/v1/omniscreen/sdk/bridge.js"></script>
  - window.OmniScreen：{ version, isEmbedded, getTheme(), setTheme(id), onThemeChange(cb), getVisibility(), onVisibilityChange(cb), openSharedSse(url, opts), subscribe(topic, cb), publish(topic, payload) }
- 内嵌精简类名：body.embedded-mode；主题属性：<html data-theme="<id>" data-color-scheme="dark|light">
- 标准 CSS 语义令牌：--bg-primary / --bg-header / --bg-secondary / --bg-card / --bg-canvas / --bg-log / --bg-tertiary / --border-subtle / --border-strong / --border-divider / --text-normal / --text-header / --text-muted / --brand / --brand-hover / --brand-text / --green / --yellow / --red / --btn-bg / --btn-bg-hover / --btn-border / --btn-border-hover / --btn-text / --btn-primary-bg / --btn-primary-bg-hover / --btn-primary-border / --btn-primary-text / --radius-btn / --radius-panel / --radius-badge / --radius-card
- C# 反射签名（命名空间精确为 Omniscreen，区分大小写）：
  - Omniscreen.PanelRegistry.Register(string id, string title, string url)
  - Omniscreen.ThemeRegistry.RegisterFromJson(string json, string sourceMod)
  - Omniscreen.EventBus.Publish(string topic, object payload)

我选择的适配场景是下方【场景 _】（请先扫描当前目录确认结构，再执行最小化、可验证的修改）：
```

### 场景 A — 已有 RIMAPI WebUI Mod 接入 OmniScreen

```text
【场景 A：已有 RIMAPI WebUI Mod 接入 OmniScreen】
请完成以下改造：
1. 在 Mod 根目录新建 OmniScreen/panels.json，声明本 Mod 的面板 id、title、相对 url（例如 /api/v1/<mod>/ui）及合理的 allowStyleInjection（普通 UI 为 true，纯小地图/自定义画布视情况设为 false）。
2. 在 WebUI HTML 中引入 <script src="/api/v1/omniscreen/sdk/bridge.js"></script>（确认独立打开无 OmniScreen 时静默降级）。
3. 梳理 WebUI CSS，将硬编码背景/文字/边框/按钮/圆角颜色映射到 OmniScreen 标准 CSS 语义令牌，并保留原配色作为 var(--token, fallback) 默认值；确保亮色（ratkin / milira）与暗色主题下文字对比度 >= 4.5:1。
4. 补充 body.embedded-mode 样式规则：移除多余最外层边框/阴影/圆角，并隐藏独立弹窗或独立标题栏按钮。
5. 使用 window.OmniScreen.onVisibilityChange(state => ...)：当 state === 'minimized' 时暂停轮询定时器与高频 <canvas> 重绘，恢复为 'visible' 时立即恢复并刷新一次。
6. 若本 Mod 使用了 EventSource（SSE），当 window.OmniScreen?.openSharedSse 或 subscribe 可用时优先复用共享信道，避免多窗口耗尽浏览器 HTTP/1.1 同源 6 连接上限。
7. （可选）仅当本 Mod 需要动态面板名或运行时推送事件时，添加一个零硬依赖的 C# 反射桥接类（严格捕获缺失程序集与异常），不要添加 Omniscreen.dll 引用。
```

### 场景 B — 游戏内 UI 皮肤 / 贴图 Mod 提取为主题包（如 YART / RimThemes）

```text
【场景 B：游戏内 UI 皮肤 / 贴图 Mod 提取为 OmniScreen 主题包】
请在不修改任何 C# 代码的前提下，生成一个零代码主题包：
1. 读取本 Mod 的色板配置与 UI 贴图（如窗口底色、边框色、强调色、按钮九宫格贴图），挑选最核心的按钮/纹理素材复制到 OmniScreen/assets/（严禁转为 Base64 塞进 JSON）。
2. 创建 OmniScreen/themes/<theme-id>.json，完整填写：
   - id、name、nameEn、colorScheme（"dark" 或 "light"）
   - swatch：bg、border、dots、btnBg、btnBorder、btnRadius、btnClipPath、btnImageUrl（使用 /api/v1/omniscreen/assets/{packageId}/assets/...）
   - tokens：完整映射 OmniScreen 全部 32 个标准 CSS 语义令牌，确保各级文本与背景对比度 >= 4.5:1
   - extraCss（或同目录新建 <theme-id>.css）：补充按钮九宫格 border-image、斜切 clip-path 或滚动条样式
3. 不要修改原 Mod 的任何游戏内 XML、Textures 或 C# 源码。
```

### 场景 C — 为未维护的第三方 WebUI Mod 制作独立社区联动补丁包

```text
【场景 C：为未维护的第三方 WebUI Mod 制作独立社区联动补丁包】
请不要修改原 Mod 文件，在旁边新建一个极简独立补丁 Mod 目录：
1. 创建 About/About.xml（含清晰的 name、author、packageId、supportedVersions、description 与可选 loadAfter，不要把 Longifolene.Omniscreen 设为强依赖导致未安装时红字）。
2. 创建 OmniScreen/panels.json，声明原 Mod 已暴露的相对 WebUI 路由及合适标题。
3. 创建 OmniScreen/adapters/<panelId>.css，通过 CSS 选择器覆盖原面板的硬编码配色，将其映射到 OmniScreen 标准 CSS 语义令牌（--bg-* / --border-* / --text-* / --btn-* / --radius-*），并在 body.embedded-mode 下隐藏冗余外框。
4. 补丁包内禁止包含 C# DLL 或大体积 Base64 图片。
```

### 完成后自检清单（Verification Checklist）

```text
修改完成后请逐项核验并汇报结果：
[ ] JSON 语法校验：panels.json 与 themes/*.json 为合法 UTF-8 无 BOM JSON，无尾随逗号或注释错误。
[ ] 无硬耦合校验：无硬引用 Omniscreen.dll，无硬编码其他 Mod 的 packageId / localStorage / 私有 JS 全局函数。
[ ] 无 Base64 大图校验：JSON 与 SSE 文本消息中未嵌入 data:image/... 大块数据。
[ ] 独立降级校验：未加载 OmniScreen（window.OmniScreen 为 undefined）时页面零报错、功能完整。
[ ] 主题对比度校验：暗色与亮色主题下正文/次要文字与背景的 WCAG 对比度均 >= 4.5:1。
[ ] 内嵌精简校验：启用 body.embedded-mode 时无重复外框、独立弹窗按钮已隐藏。
[ ] 连接数校验：嵌入 OmniScreen 后不会新增多余的独立 SSE 长连接。
[ ] 原功能回归：原 Mod 既有功能、构建与交互零破坏。
```

---

## 二、English Version Prompt Templates

### Common Preamble (Required — Combine with One Scenario Below)

```text
Please adapt this RimWorld mod to integrate with the OmniScreen multi-window workspace (display name: OmniScreen, packageId: Longifolene.Omniscreen).

[STRICT ANTI-COUPLING RED LINES]
1. One-way protocol only: Do NOT hardcode another mod's packageId, localStorage keys, or private JS global functions.
2. Zero hard dependencies: Do NOT add a hard reference to Omniscreen.dll in .csproj. Any C# registration or event bus call must use runtime reflection and silently no-op when OmniScreen is absent.
3. No large Base64 blobs: Do NOT embed Base64 image data URIs inside themes/*.json, panels.json, or SSE text payloads. Use relative URLs pointing to OmniScreen/ assets or binary endpoints.
4. Graceful standalone fallback: When OmniScreen is not installed or the WebUI is opened in a standalone tab, all original features must work with zero console errors.
5. Preserve existing behavior: Do not break existing routes, APIs, UI behavior, or build configuration.

[OMNISCREEN CONTRACT SUMMARY]
- Zero-code auto-discovery folder: <ModRoot>/OmniScreen/
  - panels.json: [{ id, title, url, allowStyleInjection }]
  - themes/<id>.json: { id, name, nameEn, colorScheme, swatch: { bg, border, dots, btnBg, btnBorder, btnRadius, btnClipPath, btnImageUrl }, tokens, extraCss } (plus optional sibling <id>.css)
  - adapters/<panelId>.css: non-invasive theme adapter CSS for third-party panels
- Static asset URL: /api/v1/omniscreen/assets/{packageId}/{relPath} (whitelist OmniScreen/ only, raw binary + ETag/Cache-Control)
- 1-line frontend SDK: <script src="/api/v1/omniscreen/sdk/bridge.js"></script>
  - window.OmniScreen: { version, isEmbedded, getTheme(), setTheme(id), onThemeChange(cb), getVisibility(), onVisibilityChange(cb), openSharedSse(url, opts), subscribe(topic, cb), publish(topic, payload) }
- Embedded conventions: body.embedded-mode class and <html data-theme="<id>" data-color-scheme="dark|light">
- Standard semantic CSS tokens: --bg-primary, --bg-header, --bg-secondary, --bg-card, --bg-canvas, --bg-log, --bg-tertiary, --border-subtle, --border-strong, --border-divider, --text-normal, --text-header, --text-muted, --brand, --brand-hover, --brand-text, --green, --yellow, --red, --btn-bg, --btn-bg-hover, --btn-border, --btn-border-hover, --btn-text, --btn-primary-bg, --btn-primary-bg-hover, --btn-primary-border, --btn-primary-text, --radius-btn, --radius-panel, --radius-badge, --radius-card
- C# reflection signatures (exact namespace casing "Omniscreen"):
  - Omniscreen.PanelRegistry.Register(string id, string title, string url)
  - Omniscreen.ThemeRegistry.RegisterFromJson(string json, string sourceMod)
  - Omniscreen.EventBus.Publish(string topic, object payload)

Selected scenario: [Scenario _] below. Inspect the repository first, then apply minimal, clean, verifiable changes.
```

### Scenario A — Existing RIMAPI WebUI Mod Integration

```text
[SCENARIO A: Existing RIMAPI WebUI Mod -> OmniScreen]
1. Add OmniScreen/panels.json declaring id, title, relative url (e.g. /api/v1/<mod>/ui), and allowStyleInjection (true for standard UI; false if custom canvas/minimap should stay untouched).
2. Add <script src="/api/v1/omniscreen/sdk/bridge.js"></script> to the WebUI HTML (verify silent degradation without OmniScreen).
3. Map hardcoded CSS colors and radii to the OmniScreen semantic CSS tokens while keeping var(--token, fallback) defaults for standalone use. Ensure WCAG >= 4.5:1 text contrast on both dark and light themes (ratkin / milira).
4. Add body.embedded-mode CSS rules to remove redundant outer borders/shadows/margins and hide standalone popout/header controls.
5. Wire window.OmniScreen.onVisibilityChange(state => ...) to pause polling timers and heavy <canvas> rendering when state === 'minimized', and resume + refresh once when 'visible'.
6. If the mod opens EventSource (SSE), prefer window.OmniScreen.openSharedSse or subscribe when available to stay under the HTTP/1.1 6-connection per-origin limit.
7. (Optional) Only if dynamic panel titles or runtime events are needed, add a zero-dependency C# reflection helper class without referencing Omniscreen.dll.
```

### Scenario B — In-Game UI Skin / Texture Mod Theme Pack

```text
[SCENARIO B: In-Game UI Skin / Texture Mod -> OmniScreen Theme Pack]
Create a zero-code theme pack with NO C# edits:
1. Extract the palette (window fill, border, accent, text) and copy key button/texture assets into OmniScreen/assets/ (no Base64 in JSON).
2. Create OmniScreen/themes/<theme-id>.json with:
   - id, name, nameEn, colorScheme ("dark" or "light")
   - swatch (bg, border, dots, btnBg, btnBorder, btnRadius, btnClipPath, btnImageUrl pointing to /api/v1/omniscreen/assets/{packageId}/assets/...)
   - tokens covering all 32 standard semantic CSS tokens with >= 4.5:1 WCAG contrast
   - extraCss (or sibling <theme-id>.css) for 9-slice border-image, clip-path, or scrollbar styling
3. Leave all original XML, Textures, and C# source untouched.
```

### Scenario C — Standalone Community Patch for an Unmaintained Third-Party Mod

```text
[SCENARIO C: Standalone Community Compatibility Patch Pack]
Do NOT modify the original mod. Create a tiny standalone mod folder beside it:
1. Add About/About.xml (name, author, packageId, supportedVersions, description, optional loadAfter; avoid hard dependencies that throw errors if OmniScreen is absent).
2. Add OmniScreen/panels.json pointing to the target mod's existing relative WebUI URL.
3. Add OmniScreen/adapters/<panelId>.css mapping the target mod's hardcoded selectors to OmniScreen semantic CSS tokens (--bg-*, --border-*, --text-*, --btn-*, --radius-*) and stripping redundant outer borders under body.embedded-mode.
4. Keep the patch pure declarative files: no C# DLLs and no embedded Base64 images.
```

### Verification Checklist

```text
After finishing, verify and report every item:
[ ] Valid UTF-8 (no BOM) JSON in panels.json and themes/*.json (no trailing commas or comments).
[ ] Zero hard coupling: no Omniscreen.dll reference, no hardcoded foreign packageId/localStorage/private JS globals.
[ ] No large Base64 data URIs embedded in JSON or SSE payloads.
[ ] Standalone fallback verified: zero errors and full functionality when window.OmniScreen is undefined.
[ ] WCAG >= 4.5:1 text contrast checked for both dark and light themes.
[ ] body.embedded-mode removes redundant outer borders and hides standalone popout controls.
[ ] No extra standalone SSE connections spawned when embedded inside OmniScreen.
[ ] Original mod features and build remain intact.
```
