# OmniScreen 跨 Mod 接口契约、耦合清单与待办路线图

> **维护原则（防耦合失控红线）**：
> 1. **严格单向依赖**：`OmniScreen` 是通用底座，**不再为任何新 Mod 添加定向特判代码**（不再硬编码其他 Mod 的 `packageId`、`localStorage` 键名或私有 JS 函数名）。
> 2. **先契约、后实现**：任何跨 Mod 交互都必须先登记到本清单并归类为通用协议，再写代码。
> 3. **历史特判已清零**：早期仅存的 3 处 RimTalk 历史特判已全部退场（见 1.3 节），OmniScreen 现与所有下游 Mod 保持 100% 通用协议解耦，禁止再新增任何特定 Mod 特判。
>
> **接入文档**：[INTEGRATION_GUIDE.md](./INTEGRATION_GUIDE.md) · **AI 适配提示词**：[AI_ADAPTATION_PROMPT.md](./AI_ADAPTATION_PROMPT.md)

---

## 一、已生效的跨 Mod 耦合点总表（v1.3.0 完整契约）

### 1.1 公开稳定契约（Frozen — 修改会破坏外部 Mod 或用户存档/缓存）

| 层级 | 精确标识 / 签名 | 提供方 | 已知消费方 | 兼容要求 |
| :--- | :--- | :--- | :--- | :--- |
| Mod 标识 | `packageId = Longifolene.Omniscreen` | OmniScreen (`About.xml`) | RimTalkWebUI (`loadAfter` & `ModLister` 检测)、Steam Workshop | **永久冻结**（显示名用 `OmniScreen`，包名不变） |
| C# 面板注册 | `Omniscreen.PanelRegistry.Register(string id, string title, string url)` | OmniScreen (`PanelRegistry.cs`) | 代码显式注册 Mod / 旧版兼容回退 | **永久冻结**（命名空间 `Omniscreen`、类名、静态签名大小写敏感） |
| C# 面板辅助 | `Unregister(id)` / `IsRegistered(id)` / `Clear()` / `GetPanels()` / `ExplicitCount` / `ClearDeclarative()` / `RegisterDeclarative(PanelInfo)`（v1.3.0 新增可选字段 `PanelInfo.GroupId` / `GroupTitle` / `DefaultDock: PanelDockSpec`） | OmniScreen (`PanelRegistry.cs`) | 未来外部 Mod | 保持向后兼容；只增可选字段 |
| C# 主题注册 | `Omniscreen.ThemeRegistry.Register(ThemeManifest)` / `RegisterFromJson(json, sourceMod)` / `Unregister(id)` / `GetThemes()` / `GetTheme(id)` / `GetActiveThemeId()` / `SetActiveTheme(id, broadcast)` / `RegisterAdapterCss(...)` / `GetAdapters()` | OmniScreen (`ThemeRegistry.cs`) | 外部 UI/主题 Mod、前端 | 只增不删改签名；所有 DTO 均为精确 camelCase |
| C# 事件总线 | `Omniscreen.EventBus.Publish(string topic, object payload)` / `PublishBinaryFrame(string topic, string mimeType, byte[] data)` / `ClientCount` | OmniScreen (`EventBus.cs`) | 外部监控/状态 Mod | 只增不删改签名；统一使用 `System.Text.Json` `PropertyNamingPolicy = JsonNamingPolicy.CamelCase`（`DictionaryKeyPolicy = null` 保留字典键原样），标准 C# PascalCase DTO 会自动序列化为 camelCase |
| C# 声明式扫描 | `<AnyEnabledMod>/OmniScreen/panels.json`、`themes/*.json`、`themes/*.css`、`adapters/*.css` | OmniScreen (`DeclarativeScanner.cs`) | 任意零代码接入 Mod / 社区补丁包 | 加载顺序后者覆盖前者；优先级：显式 C# > 声明式 > `Config/panels.json` |
| C# 实机采样 | `Omniscreen.InGameThemeSampler.SampleAndRegisterSafe()` / `GetOrExportTextureAsync(slot, path)` | OmniScreen (`InGameThemeSampler.cs`) | 自身及外部主题消费者 | 主线程导出一次后常驻 `byte[]` PNG 缓存 |
| C# 主线程调度 | `Omniscreen.MainThreadDispatcher.EnqueueAsync<T>(work, timeoutMs)` | OmniScreen (`MainThreadDispatcher.cs`) | 自身后端服务 | 自动检测主线程避免死锁 |
| HTTP 入口 | `GET /api/v1/omniscreen/ui`（及 `/ui/...` 静态资源） | OmniScreen (`OmniscreenExtension.cs`) | RimTalkWebUI 设置页快捷按钮、用户书签 | **永久冻结** |
| HTTP 面板表 | `GET /api/v1/omniscreen/panels` → `[{ id, title, url, sourceMod?, allowStyleInjection?, adapterCssUrl?, groupId?, groupTitle?, defaultDock?: { target, side, ratio?, openTogether?, collapsible?, collapsed? } }]` | OmniScreen (`OmniscreenExtension.cs`) | OmniScreen 前端、第三方工具 | 只增字段，不删改 `id/title/url`（全端点采用 `System.Text.Json` 原样输出 camelCase，规避 RIMAPI `SnakeCaseContractResolver`） |
| HTTP 主题 | `GET /api/v1/omniscreen/themes`、`GET/POST /api/v1/omniscreen/theme`、`GET /api/v1/omniscreen/adapters`、`POST /api/v1/omniscreen/rescan` | OmniScreen (`OmniscreenExtension.cs`) | 前端、外部 Mod、跨设备同步 | 稳定契约；`ThemeManifest` 含可选只增字段 `sourceModName`、`sourceModIconUrl`（供设置面板按 Mod 图标分组）；`POST /rescan` 同步刷新 `I18nRegistry` 快照 |
| HTTP 原生本地化 | `GET /api/v1/omniscreen/i18n?prefix=<默认OmniUI_>&lang=<可选>` | OmniScreen (`I18nRegistry.cs`, `OmniscreenExtension.cs`) | OmniScreen 外壳、外部 WebUI Mod、`bridge.js` | 返回 `{ language, langCode, prefix, strings }`（`strings` 键剥离 `prefix` 并保留原大小写）；未传 `lang` 读取 `LanguageDatabase.activeLanguage`，传入 `lang`（BCP-47 短码如 `en`/`zh`/`zh-TW`/`ja`/`ko`/`ru`/`fr` 或 RimWorld 语言目录名）时在 `AllLoadedLanguages` 匹配，缺失键回退 `defaultLanguage`（English）；`prefix` 校验 `^[A-Za-z0-9_.-]{1,64}$`，非法返回 `400`；`Cache-Control: no-cache` |
| 首页零闪烁本地化注入 | `GET /api/v1/omniscreen/ui`（`HandleGetUiIndexAsync`） | OmniScreen (`OmniscreenExtension.cs`) | OmniScreen 首页（`omni-i18n.js` 前置消费） | 在 `<head>` 末尾（`omni-i18n.js` 之前）内联注入 `<script>window.__OMNI_I18N__=...;</script>`（支持 `?lang=` 覆盖，安全 JSON 转义防 `</script>` 注入，动态计算 `ETag`） |
| HTTP Mod 图标 | `GET /api/v1/omniscreen/mod-icon?packageId=<pkg>` | OmniScreen (`OmniscreenExtension.cs`) | OmniScreen 前端主题分组 | 仅按 `About/ModIcon.*` → `About.xml <modIconPath>` → `OmniScreen/icon.*` 严格根目录白名单解析（不回退 `About/Preview.*`），返回原始图片二进制 + `ETag`/`304` + `Cache-Control: public, max-age=600` |
| HTTP 资产托管 | `GET /api/v1/omniscreen/assets/{packageId}/{relPath}` | OmniScreen (`OmniscreenExtension.cs`) | 外部主题包 CSS/图片、零 C# 静态面板 | 原始二进制 + `ETag`/`304`；代码文件（`.html/.js/.css/.json`）发 `Cache-Control: no-cache` 确保热更即时生效，图片/字体发 `public, max-age=300`；仅暴露各 Mod `OmniScreen/` 白名单目录 |
| HTTP 实机贴图 | `GET /api/v1/omniscreen/texture?slot=<slot>` 或 `?path=<unityTexPath>` | OmniScreen (`OmniscreenExtension.cs`) | `ingame-live` 与外部 Mod | 支持 `button_bg` / `button_bg_hover` / `button_bg_click` / `button_subtle` / `title_bg` / `window_bg`；原始 PNG + `ETag`/`304` + 缓存 |
| HTTP 事件总线 | `GET /api/v1/omniscreen/stream`（别名 `GET /api/v1/omniscreen/bus`，支持 `?topics=a,b`）、`POST /api/v1/omniscreen/bus/publish` | OmniScreen (`OmniscreenExtension.cs`) | OmniScreen 外壳、`bridge.js` 独立页面 | 分块 SSE（`connected` / `message` / `heartbeat`）；因 RIMAPI WatsonWebserver 无原生 WS 升级，采用 SSE 复用 + 二进制帧 URL 通知 |
| HTTP 二进制帧 | `GET /api/v1/omniscreen/frame?topic=<topic>` | OmniScreen (`OmniscreenExtension.cs`) | 高频画面订阅方 | 原始 `image/*` 二进制流（零 Base64 开销） |
| HTTP 健康检查 | `GET /api/v1/omniscreen/health` | OmniScreen (`OmniscreenExtension.cs`) | 顶栏全局健康指示灯、外部探测 | 返回 `{ status, version, programState, tick, saveKey, activeTheme, panelCount, themeCount, busClients }` |
| 前端 SDK | `GET /api/v1/omniscreen/sdk/bridge.js`、`GET /api/v1/omniscreen/sdk/shared-worker.js` | OmniScreen (`WebUI/sdk/`) | 外部 WebUI Mod | 暴露 `window.OmniScreen`（v1.3.2+）：`getTheme()`/`onThemeChange` 返回 `{ id, colorScheme, tokens }`（非 `.theme`），`openSharedSse` 返回标准 `EventSource` 兼容对象（`addEventListener`/`removeEventListener`/`close`），`getDockState()`/`onDockChange(cb)`，`getTranslations(prefix, opts)`（返回 `Promise<{ language, langCode, prefix, strings } \| null>`，内存缓存，脱离 OmniScreen 静默降级 `null`）与 `formatString(template, ...args)`（`{0}`/`{1}` 占位符同步格式化） |
| 自动化校验工具 | `DevKit/Tools/verify-adaptation.mjs` | OmniScreen (`DevKit/Tools/`) | 适配开发者 / AI Agent | 零外部依赖，三道门禁：Gate 1（静态/ABI/WCAG/SDK 误用/`defaultDock` 校验/静默丢图检测）+ Gate 2（`--live` 实机 HTTP/SSE 键名比对 + `Player.log`）+ Gate 3（`--screenshot` 无头浏览器 0 报错、坏图检测与空占位符检测） |
| URL 参数 | `?theme=<id>`、`?lang=zh\|en`、`?popup=1` | OmniScreen (`index.html`, `app.js`) | 独立小窗、外链、子页面 | 保持向后兼容 |
| 本地配置回退 | `Mods/Omniscreen/Config/panels.json` | OmniScreen (`PanelRegistry.cs`) | 用户手工配置 / 测试 | JSON 数组 `[{ id, title, url }]`，热加载 |
| 本地存储 | `localStorage['omniscreen.workspace.v1']` (v5 复合分屏/标签树 JSON) | OmniScreen (`app.js`) | OmniScreen 自身 | 含 `frames[]`（分屏/标签递归树）、`paneMeta`（含 `homeDock` 归位记忆、`themeOverride` 单窗独立配色与 `styleInject`）、`layoutLocked`；无损自动迁移 v1–v4 存档并清理下线僵尸面板 |
| 本地存储 | `localStorage['omniscreen.profiles.v1']` | OmniScreen (`app.js`) | OmniScreen 自身 | 3 槽工作区预设（`{ activeSlot, slots: [{ name, workspaceSnapshot }] }`） |
| 本地存储 | `localStorage['omniscreen_theme']`、`localStorage['omniscreen_theme_scheme']`、`localStorage['omniscreen_sync_child_theme']` | OmniScreen (`index.html`, `app.js`, `bridge.js`) | 首屏脚本 / 主逻辑 / SDK | 7 套内置 ID + `ingame-live` + 外部主题 ID |

### 1.2 前端跨帧通用约定（v1.3.0 正式契约）

| 通道 | 精确格式 / 约定 | 方向 | 说明 |
| :--- | :--- | :--- | :--- |
| `postMessage` | `{ type: 'omniscreen:theme-change', theme, colorScheme, tokens?, extraCss?, adapterCss? }` | OmniScreen → 子 `iframe` | 通用主题与样式下发 |
| `postMessage` | `{ type: 'omniscreen:request-theme', theme }` | 子 `iframe` (`bridge.js`) → OmniScreen | 子页面反向请求全局切换主题 |
| `postMessage` | `{ type: 'omniscreen:visibility', panelId, state: 'visible'\|'minimized'\|'hidden', hidden }` | OmniScreen → 子 `iframe` | 生命周期降频通知（含复合分屏折叠态与非激活标签页） |
| `postMessage` | `{ type: 'omniscreen:dock-change', panelId, docked: boolean, mode: 'standalone'\|'split'\|'tab', frameId }` | OmniScreen → 子 `iframe` | v1.3.0 拼接/拆离状态通知（便于子页面按需隐藏重复顶栏或调整紧凑布局） |
| `postMessage` | `{ type: 'omniscreen:bus-subscribe', topic }` | 子 `iframe` (`bridge.js`) → OmniScreen | 向外壳订阅总线主题（零额外 HTTP 连接） |
| `postMessage` | `{ type: 'omniscreen:bus-event', topic, payload, ts }` | OmniScreen → 子 `iframe` | 外壳单连接中继事件给子页面 |
| 样式注入节点 | `<style id="omniscreen-injected-theme">`（外壳注入）/ `<style id="omniscreen-sdk-theme">`（SDK 兜底）/ `<style id="omniscreen-drag-affordance">`（顶栏拖拽光标） | 同源子 `iframe` `head` | 按窗口 `styleInject` 开关控制；保护自定义画布 |
| DOM 属性 | `<html data-theme="<id>" data-color-scheme="dark\|light" data-omni-visibility="visible\|minimized\|hidden" data-omni-docked="true\|false" data-omni-dock-mode="standalone\|split\|tab" data-omni-layout-locked="true">`；子元素可选 `data-omni-drag` / `data-omni-no-drag` | OmniScreen / `bridge.js` | 统一主题、可见性、拼接态与智能拖窗区域声明（零声明时外壳自动识别 `<header>` / 顶部结构栏与非文字空白区，保留按钮、`<canvas>`、滚动条与划词复制） |
| 内嵌精简类名 | `document.body.classList.add('embedded-mode')` | OmniScreen / `bridge.js` | 通知子页面隐藏冗余外框与独立小窗按钮 |
| CSS 语义变量 | 34 个标准变量：`--bg-primary` / `--bg-header` / `--bg-secondary` / `--bg-card` / `--bg-canvas` / `--bg-log` / `--bg-tertiary` / `--border-*` / `--text-*` / `--brand*` / `--green` / `--yellow` / `--red` / `--btn-bg*` / `--btn-border*` / `--btn-text` / `--btn-text-hover` / `--btn-primary-*`（含 `--btn-primary-text-hover`） / `--radius-*`；后端与前端自动对所有内置及第三方主题执行悬停文字 WCAG ≥ 4.5:1 守卫，并支持 `data-omni-btn="normal\|primary\|plain"`（未标注时 `bridge.js` 自动按背景色识别填充按钮，自动继承 RimWorld 45° 斜切、Monolyn 极性反色与 `ingame-live` 九宫格贴图） | 共同约定 | 见 [INTEGRATION_GUIDE.md](./INTEGRATION_GUIDE.md) 完整表 |

### 1.3 历史定向特判（Legacy — 已全部清零）

> 以下 3 处早期针对 RimTalk 的定向兼容特判已随着 `RimTalkWebUI` 全面迁移至 OmniScreen v1.3.0 标准协议（`OmniScreen/panels.json` + `bridge.js` `onThemeChange` / `openSharedSse` / `onVisibilityChange`）**全部退场清除**，当前遗留特判数为 **0**。

| 历史耦合点 | 原所在位置 | 状态 | 现行标准替代协议 |
| :--- | :--- | :--- | :--- |
| 读写 `localStorage['rimtalk_webui_theme']` | `WebUI/index.html`, `WebUI/app.js` | **已清除 (Retired)** | 统一走 `omniscreen_theme` + `bridge.js` `onThemeChange` |
| 直调 `iframe.contentWindow.applyTheme(id, false)` | `WebUI/app.js` (`syncSingleIframeTheme`) | **已清除 (Retired)** | 统一走 `<style id="omniscreen-injected-theme">` + `postMessage('omniscreen:theme-change')` |
| 硬编码检测 `Longifolene.RimTalkWebUI` 与默认 `/api/v1/rimtalk/ui` | `Source/PanelRegistry.cs`, `Config/panels.json` | **已清除 (Retired)** | 由下游 Mod 自身 `OmniScreen/panels.json` 声明式自动发现；`Config/panels.json` 仅保留为空数组 `[]` 供用户手工热配置 |

### 1.4 外部框架硬依赖（RIMAPI）

| 依赖点 | 用途 | 所在位置 |
| :--- | :--- | :--- |
| `IRimApiExtension` / `IExtensionRouter` / `RimApiContext` / `ResponseBuilder` | 挂载 `/api/v1/omniscreen/*` HTTP 路由（注：JSON 序列化改用 `System.Text.Json` + `SendRawJson` 规避 `SnakeCaseContractResolver`） | `Source/OmniscreenExtension.cs` |
| `RIMAPI_Mod.Settings` / `RIMAPI_GameComponent.IsServerRunning()` / `RestartServer()` | 设置页显示监听端口与重启服务按钮 | `Source/OmniscreenMod.cs` |

### 1.5 图片与媒体传输边界（复用 RIMAPI vs 新增通用契约）

| 图片类别 | 复用现行 API / 已落地端点 | 返回格式与备注 |
| :--- | :--- | :--- |
| 小人肖像 / 全身立绘 | **直接复用 RIMAPI**：`GET /api/v1/pawn/portrait/image`、`GET /api/v1/colonist/body/image` | JSON Base64；前端串行队列拉取 |
| 派系图标 / Mod 预览图 | **直接复用 RIMAPI**：`GET /api/v1/faction/icon`、`GET /api/v1/mods/preview` | JSON Base64 |
| 物品 / 建筑 / 地形图标 | **直接复用 RIMAPI**：`GET /api/v1/item/image`、`GET /api/v1/terrain/image` | JSON Base64 |
| 游戏主镜头单帧截图 | **直接复用 RIMAPI**：`POST /api/v1/camera/screenshot` | JSON `data_uri`；单帧低频使用 |
| OmniScreen 自带静态图 | **现行路由**：`GET /api/v1/omniscreen/ui/...` | 原始二进制 |
| Mod 图标（用于主题分组等） | **已落地**：`GET /api/v1/omniscreen/mod-icon?packageId=<pkg>` | 原始图片二进制 + `ETag`/`304` + 缓存（仅 `About/ModIcon.*` / `<modIconPath>` / `OmniScreen/icon.*`，不回退 `Preview.*`） |
| 其他 Mod 静态图 / 主题素材 | **已落地**：`GET /api/v1/omniscreen/assets/{packageId}/{relPath}` | 原始二进制 + `ETag`/`304` + 缓存 |
| 游戏内任意 UI / 内存贴图 | **已落地**：`GET /api/v1/omniscreen/texture?slot=...` / `?path=...` | 原始 PNG + `ETag`/`304` + 内存缓存 |
| 远程公开图源（如 Steam UGC 预览图） | **直接透传安全 `http(s)://` URL**（前端 `<img referrerpolicy="no-referrer">`）或由 Mod 本地缓存代理 | 禁止用 `!StartsWith("http")` 静默过滤为空导致横幅消失 |
| 高频动态画面（小地图/雷达） | **已落地**：`EventBus.PublishBinaryFrame` + `GET /api/v1/omniscreen/frame?topic=...` | SSE 仅发轻量通知 `{ topic, seq, mimeType, bytes, url }`，前端按需拉取原始二进制 |

---

## 二、未完成功能与解耦路线图（Backlog — v1.3.0 已全部完成）

> 勾选状态：`[ ]` 未开始 · `[~]` 设计中 · `[x]` 已完成

### Phase 1 — 降耦合核心（把“一对一定制”收拢成“一对多标准协议”）

- [x] **声明式零代码自动发现 + 跨 Mod 静态资产托管（消除 C# 反射硬耦合）**
  - 已落地 `DeclarativeScanner.cs`（自动扫描所有启用 Mod 的 `OmniScreen/panels.json`、`themes/*.json`、`themes/*.css`、`adapters/*.css`）与白名单静态资产路由 `GET /api/v1/omniscreen/assets/{packageId}/{relPath}`（含路径穿越防护与 `ETag`/`304` 缓存）。
- [x] **主题协议后端 API + 外部主题注册表**
  - 已落地 `ThemeRegistry.cs`（内置 7 套 + `ingame-live` + 外部主题）与 `GET /themes`、`GET/POST /theme`、`GET /adapters`、`POST /rescan`，全局持久化在 `OmniscreenSettings.activeThemeId`。
- [x] **同源样式注入器（跨 Mod 强力换肤：如 YART → RimTalk）**
  - 已在 `WebUI/app.js` 落地 `<style id="omniscreen-injected-theme">` 动态注入与右键菜单按窗口开关 `注入主题样式`（持久化 `win.styleInject`），并在无头 Chrome E2E 中验证将外部 `yart-demo` 主题零改动注入 RimTalk。
- [x] **前端 1 行接入 SDK（`/api/v1/omniscreen/sdk/bridge.js`）**
  - 已落地 `WebUI/sdk/bridge.js`（暴露 `window.OmniScreen` 全部方法，独立打开静默降级）。

### Phase 2 — 信道复用与高并发稳定性（打破浏览器 6 连接限制）

- [x] **前端同源长连接共享（`SharedWorker`）**
  - 已落地 `WebUI/sdk/shared-worker.js` + `OmniScreen.openSharedSse(url)`（支持跨标签页/跨 `iframe` 复用单条 `EventSource` 与 1.5s 宽限期防抖，不可用时自动回退原生 `EventSource`）。
- [x] **跨 Mod 统一事件总线（Multiplexed Bus）**
  - 已落地 `EventBus.cs`（`Publish` / `PublishBinaryFrame`、`GET /stream` & `/bus`、`POST /bus/publish`、`GET /frame`）及外壳单连接中继机制；E2E 实测多窗口订阅总连接数恒为 `1`。
- [x] **后台/最小化窗口生命周期通知**
  - 已落地 `postMessage({ type: 'omniscreen:visibility', panelId, state, hidden })` + `data-omni-visibility` 属性（E2E 实测 `visible → minimized → visible` 完整流转）。

### Phase 3 — 游戏内主题采样、工作台打磨与生态推广

- [x] **游戏内 UI 皮肤实时采样 & 通用内存贴图导出（YART / RimThemes 零适配自动扒皮）**
  - 已落地 `InGameThemeSampler.cs` 与 `GET /api/v1/omniscreen/texture?slot=...` / `?path=...`，自动反射私有 `Widgets` 字段导出九宫格按钮 PNG 与 WCAG 自适应令牌，注册动态主题 `ingame-live` 并通过 `border-image` 1:1 渲染。
- [x] **工作台交互补齐**
  - [x] 锁定布局开关（`#btn-lock-layout` + `body.is-layout-locked`，持久化 `layoutLocked`）
  - [x] 多套工作区布局预设切换 + 导入/导出 JSON（3 槽预设 `omniscreen.profiles.v1`，支持双击/右键重命名）
  - [x] 触屏/平板自适应（`@media (hover: none), (pointer: coarse)` 自动常驻窄标题栏 + 24px 大热区）
  - [x] 顶栏全局 RIMAPI 健康状态灯（`#btn-health-status` + `GET /health` + SSE 心跳实时更新与点击重连）
- [x] **“为既有 Mod 添加联动”低成本工作流文档（统一收拢至 `DevKit/`）**
  - [x] 1 页式 [DevKit/Docs/INTEGRATION_GUIDE.md](./INTEGRATION_GUIDE.md)
  - [x] 单一通用交互式 AI 适配提示词 [DevKit/Docs/AI_ADAPTATION_PROMPT.md](./AI_ADAPTATION_PROMPT.md)
  - [x] 零依赖自动化校验脚本 [DevKit/Tools/verify-adaptation.mjs](../Tools/verify-adaptation.mjs)
- [x] **视觉宣发资产**
  - [x] Steam 创意工坊正式主题画 [About/Preview.png](../../About/Preview.png)（`1280×720`）与高清图标 [About/ModIcon.png](../../About/ModIcon.png)（`128×128`）

### Phase 4 — 原生复合分屏、标签页拼接与媒体保真升级（v1.3.0）

- [x] **纯原生递归分屏 + 条件标签栏引擎（`WebUI/dock-tree.js` + `WebUI/app.js` Schema v5）**
  - 零第三方库依赖、保持 4K 原生 ClearType 锐度与单窗格 100% 无顶栏纯净体验；
  - 支持 5 区磁吸窗口拼合（左/右/上/下分屏 + 中央合并标签页）、可拖分割线 + 一键折叠/展开导轨（`◀`/`▶` + 自动推送 `visibility: minimized`）、右上角 `≡` 拖出/点击拆离独立窗口、独立窗口一键 **`归位`** 拼回原宿主；
  - 支持 `panels.json` 声明 `groupId` / `groupTitle` / `defaultDock` 实现多关联窗口一键联动复合打开。
- [x] **媒体全分支保真工作流与坏图/丢图自动拦截**
  - 强化 `AI_ADAPTATION_PROMPT.md`、`INTEGRATION_GUIDE.md` 与 `verify-adaptation.mjs`（新增 `defaultDock` 静态校验、C# `!StartsWith("http")` 静默丢图检测与 Gate 3 `<img>` 加载失败检测）。

---

## 三、开发自检清单（每次改跨 Mod 功能前看一眼）

1. 这个改动有没有修改“1.1 公开稳定契约”里的任何名字、路由或方法签名？如果有，**禁止直接破坏**，必须保留兼容别名。
2. 这个改动有没有往 OmniScreen 里塞入某个特定 Mod 的名字、键名或私有方法？如果有，**停下来**，改成通用声明文件或通用消息协议。
3. 新增了任何 API、URL 参数、`postMessage` 事件或 `localStorage` 键名？**同步补进本文件第一章**。
4. 涉及伴生/面板 Mod 独立运行？确认其自带独立首页路由（如 `/api/v1/<ext>/ui`）且游戏内 Mod 设置页具备双态连接指南（无 OmniScreen 时展示完整本机/局域网连接指南；检测到 `Longifolene.Omniscreen` 启用时折叠为提示 +「前往 OmniScreen 设置」按钮）。
