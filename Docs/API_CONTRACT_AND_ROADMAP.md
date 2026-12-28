# OmniScreen 跨 Mod 接口契约、耦合清单与待办路线图

> **维护原则（防耦合失控红线）**：
> 1. **严格单向依赖**：`OmniScreen` 是通用底座，**不再为任何新 Mod 添加定向特判代码**（不再硬编码其他 Mod 的 `packageId`、`localStorage` 键名或私有 JS 函数名）。
> 2. **先契约、后实现**：任何跨 Mod 交互都必须先登记到本清单并归类为通用协议，再写代码。
> 3. **历史特判只减不增**：当前仅存的 3 处 RimTalk 历史特判标记为 `Legacy`，在通用协议落地后逐步降级或退场，绝不扩散到第二个 Mod。

---

## 一、已生效的跨 Mod 耦合点总表（现状盘点）

### 1.1 公开稳定契约（Frozen — 修改会破坏外部 Mod 或用户存档/缓存）

| 层级 | 精确标识 / 签名 | 提供方 | 已知消费方 | 兼容要求 |
| :--- | :--- | :--- | :--- | :--- |
| Mod 标识 | `packageId = Longifolene.Omniscreen` | OmniScreen (`About.xml`) | RimTalkWebUI (`loadAfter` & `ModLister` 检测)、Steam Workshop | **永久冻结**（显示名用 `OmniScreen`，包名不变） |
| C# 反射注册 | `Omniscreen.PanelRegistry.Register(string id, string title, string url)` | OmniScreen (`PanelRegistry.cs`) | RimTalkWebUI (`OmniscreenCompatBridge` 反射调用) | **永久冻结**（命名空间 `Omniscreen`、类名、静态签名大小写敏感） |
| C# 辅助管理 | `Omniscreen.PanelRegistry.Unregister(id)` / `IsRegistered(id)` / `Clear()` / `GetPanels()` | OmniScreen (`PanelRegistry.cs`) | 未来外部 Mod | 保持向后兼容 |
| HTTP 入口 | `GET /api/v1/omniscreen/ui`（及 `/ui/...` 静态资源） | OmniScreen (`OmniscreenExtension.cs`) | RimTalkWebUI 设置页快捷按钮、用户浏览器书签 | **永久冻结** |
| HTTP 注册表 | `GET /api/v1/omniscreen/panels` → `[{ id, title, url }]` | OmniScreen (`OmniscreenExtension.cs`) | OmniScreen 前端、第三方工具 | 只增字段，不删改 `id/title/url` |
| URL 参数 | `?theme=<id>`、`?lang=zh\|en`、`?popup=1` | OmniScreen (`index.html`, `app.js`) | 独立小窗、外链、子页面 | 保持向后兼容 |
| 本地配置回退 | `Mods/Omniscreen/Config/panels.json` | OmniScreen (`PanelRegistry.cs`) | 用户手工配置 / 测试 | JSON 数组 `[{ id, title, url }]`，热加载 |
| 本地存储 | `localStorage['omniscreen.workspace.v1']` (v4 JSON) | OmniScreen (`app.js`) | OmniScreen 自身 | 升级 schema 时必须自带迁移与容错回退 |
| 本地存储 | `localStorage['omniscreen_theme']`、`localStorage['omniscreen_sync_child_theme']` | OmniScreen (`index.html`, `app.js`) | OmniScreen 首屏脚本 & 主逻辑 | 7 套主题 ID：`rimworld` / `discord` / `monolyn` / `cyberpunk` / `ratkin` / `milira` / `kurin` |

### 1.2 前端跨帧通用约定（v1.1.0 已发出，待标准化为正式 SDK）

| 通道 | 精确格式 / 约定 | 方向 | 说明 |
| :--- | :--- | :--- | :--- |
| `postMessage` | `{ type: 'omniscreen:theme-change', theme: '<id>', colorScheme: 'dark'\|'light' }` | OmniScreen → 子 `iframe` | 跨域/同源通用主题广播（v1.1.0 已发送，消费端暂未接入） |
| DOM 属性 | `<html data-theme="<id>" data-color-scheme="dark\|light">` | OmniScreen → 同源子 `iframe` | 当子页面无 `applyTheme` 时兜底直接写入 |
| 内嵌精简类名 | `document.body.classList.add('embedded-mode')` | OmniScreen → 同源子 `iframe` | 通知子页面隐藏冗余外框与独立小窗按钮（RimTalk 已原生响应） |
| CSS 语义变量 | `--bg-primary` / `--bg-secondary` / `--bg-tertiary` / `--bg-card` / `--bg-header` / `--border-subtle` / `--border-strong` / `--text-normal` / `--text-header` / `--text-muted` / `--brand` / `--btn-*` | 共同约定 | 与 RimTalk WebUI 共享同一套核心变量名，是跨 Mod 换肤的最小交集 |

### 1.3 历史定向特判（Legacy — 仅针对 RimTalk，禁止再新增此类耦合）

| 耦合点 | 所在位置 | 耦合原因 | 计划退场方式 |
| :--- | :--- | :--- | :--- |
| 读写 `localStorage['rimtalk_webui_theme']` | `WebUI/index.html`, `WebUI/app.js` | 与 RimTalk 双向同步配色 | 待 RimTalk 接入 `omniscreen:theme-change` 或 `/api/v1/omniscreen/theme` 后仅留作可选兼容层 |
| 直调 `iframe.contentWindow.applyTheme(id, false)` | `WebUI/app.js` (`syncSingleIframeTheme`) | 零刷新热切换 RimTalk 主题 | 同上，迁移为 `sdk/bridge.js` 标准回调或样式注入 |
| 硬编码检测 `Longifolene.RimTalkWebUI` 与默认 `/api/v1/rimtalk/ui` | `Source/PanelRegistry.cs` | 早期无主动注册时的默认测试面板 | 已由 `enableFallbackPanels` 开关隔离，后续可交由声明式 `OmniScreen/panels.json` 自动发现 |

### 1.4 外部框架硬依赖（RIMAPI）

| 依赖点 | 用途 | 所在位置 |
| :--- | :--- | :--- |
| `IRimApiExtension` / `IExtensionRouter` / `RimApiContext` / `ResponseBuilder` | 挂载 `/api/v1/omniscreen/*` HTTP 路由 | `Source/OmniscreenExtension.cs` |
| `RIMAPI_Mod.Settings` / `RIMAPI_GameComponent.IsServerRunning()` / `RestartServer()` | 设置页显示监听端口与重启服务按钮 | `Source/OmniscreenMod.cs` |

### 1.5 图片与媒体传输边界（复用 RIMAPI vs 新增通用契约）

> **图片控耦合原则**：能直接调用 RIMAPI 原生图片端点的，一律不经 OmniScreen 中转；OmniScreen 新增图片端点一律返回原始二进制流 + HTTP 缓存（`ETag` / `Cache-Control`），JSON 与主题清单中仅保存相对 URL，不把 Base64 大图塞进配置或文本消息流。

| 图片类别 | 复用现行 API / 规划新端点 | 返回格式与备注 |
| :--- | :--- | :--- |
| 小人肖像 / 全身立绘 | **直接复用 RIMAPI**：`GET /api/v1/pawn/portrait/image`、`GET /api/v1/colonist/body/image` | JSON Base64；前端需串行队列避免并发导出 RenderTexture 冲突 |
| 派系图标 / Mod 预览图 | **直接复用 RIMAPI**：`GET /api/v1/faction/icon`、`GET /api/v1/mods/preview` | JSON Base64 |
| 物品 / 建筑 / 地形图标 | **直接复用 RIMAPI**：`GET /api/v1/item/image`、`GET /api/v1/terrain/image` | JSON Base64（亦自带 `POST /api/v1/item/change/image`） |
| 游戏主镜头单帧截图 | **直接复用 RIMAPI**：`POST /api/v1/camera/screenshot` | JSON `data_uri`；单帧低频使用，并发返回 `409` |
| OmniScreen 自带静态图 | **直接复用现行路由**：`GET /api/v1/omniscreen/ui/...` | 原始二进制（已放行 `.png/.jpg/.jpeg/.gif/.webp/.svg/.ico`） |
| 其他 Mod 静态图 / 主题素材 | **规划新增（Phase 1）**：`GET /api/v1/omniscreen/assets/{packageId}/{relPath}` | 原始二进制 + 缓存；仅暴露各已启用 Mod 的 `OmniScreen/` 白名单目录，可直接用于 `<img src>` 与 CSS `url()` |
| 游戏内任意 UI / 内存贴图 | **规划新增（Phase 3）**：`GET /api/v1/omniscreen/texture?path=...`（或 `?slot=button_bg`） | 主线程导出一次后常驻 `byte[]` PNG 缓存，返回原始二进制，用于 `border-image` 1:1 还原 `TexUI.ButtonBGAtlas` 等游戏皮肤 |
| 高频动态画面（小地图/雷达） | **不单设图片 REST 接口** | 优先通过事件总线传轻量坐标/网格数据由前端 `<canvas>` 重绘；确需位图帧时复用 Phase 2 WebSocket Binary Frame |

---

## 二、未完成功能与解耦路线图（Backlog）

> 勾选状态：`[ ]` 未开始 · `[~]` 设计中 · `[x]` 已完成

### Phase 1 — 降耦合核心（把“一对一定制”收拢成“一对多标准协议”）

- [ ] **声明式零代码自动发现 + 跨 Mod 静态资产托管（消除 C# 反射硬耦合）**
  - **新增契约**：
    - 启动时自动扫描所有已启用 Mod 目录下的 `OmniScreen/panels.json`、`OmniScreen/themes/*.json`、`OmniScreen/adapters/*.css`。
    - `GET /api/v1/omniscreen/assets/{packageId}/{relPath}`（仅映射各 Mod 的 `OmniScreen/` 白名单目录，返回原始二进制图片/静态资源 + `ETag`/`Cache-Control`）。
  - **收益**：其他 Mod（或社区兼容补丁包）无需引用 `Omniscreen.dll`、无需写 C#，放一个 6 行 JSON + 主题贴图即可接入面板与主题。
- [ ] **主题协议后端 API + 外部主题注册表**
  - **新增契约**：
    - `GET /api/v1/omniscreen/themes`（返回内置 7 套 + 外部扫描/注册的主题清单与色板预览元数据）
    - `GET / POST /api/v1/omniscreen/theme`（单一事实源，跨设备与游戏内共享当前主题）
    - C# `Omniscreen.ThemeRegistry.Register(ThemeManifest)`（可选代码注册入口）
  - **收益**：彻底打通“其他 Mod 提供主题 → OmniScreen 自动生成色板卡片”的闭环。
- [ ] **同源样式注入器（跨 Mod 强力换肤：如 YART → RimTalk）**
  - **新增契约**：OmniScreen 向同源子页面 `head` 动态维护 `<style id="omniscreen-injected-theme">`（下发当前主题的 CSS 变量 + 按钮规则 + 可选 Adapter 映射），并在右键菜单/设置中提供**按窗口开关样式覆写**（默认保护小地图/图表类自定义画布）。
  - **收益**：目标 WebUI（如 RimTalk）无需认识 YART，即可直接穿上外部主题皮肤；同时可逐步替代对 `cw.applyTheme` 的特判依赖。
- [ ] **前端 1 行接入 SDK（`/api/v1/omniscreen/sdk/bridge.js`）**
  - **新增契约**：暴露 `window.OmniScreen = { version, isEmbedded, getTheme, setTheme, onThemeChange, onVisibilityChange, subscribe }`。
  - **收益**：外部 Mod 只需加 1 行 `<script>` 即可接入全部联动能力；独立浏览器打开时自动静默降级。

### Phase 2 — 信道复用与高并发稳定性（打破浏览器 6 连接限制）

- [ ] **前端同源长连接共享（`SharedWorker` / `BroadcastChannel`）**
  - **解决痛点**：重复打开多个同类窗口（如 2 个 RimTalk 副屏）或多标签页时，只占 1 条 SSE 连接。
- [ ] **跨 Mod 统一事件总线（Multiplexed Bus）**
  - **新增契约**：
    - 后端提供 `/api/v1/omniscreen/bus`（WebSocket 优先，支持文本事件与 Binary Frame 位图帧；或聚合 SSE `/api/v1/omniscreen/stream?topics=...`）
    - C# 提供 `Omniscreen.EventBus.Publish(string topic, object payload)`（可选桥接 RIMAPI `IEventRegistry`）
    - 前端外壳全局维持 **1 条**长连接，子页面通过 `bridge.js` 的 `OmniScreen.subscribe(topic, cb)` 收消息。
  - **解决痛点**：HTTP/1.1 同源 6 连接上限，防止同时挂 6+ 个 Mod 面板时图片与请求永久 `Pending` 卡死。
- [ ] **后台/最小化窗口生命周期通知**
  - **新增契约**：`postMessage({ type: 'omniscreen:visibility', state: 'visible' | 'minimized' })`。
  - **收益**：最小化窗口内的小地图/高频监控自动暂停渲染与轮询，降低游戏与浏览器开销。

### Phase 3 — 游戏内主题采样、工作台打磨与生态推广

- [ ] **游戏内 UI 皮肤实时采样 & 通用内存贴图导出（YART / RimThemes 零适配自动扒皮）**
  - **新增契约**：`GET /api/v1/omniscreen/texture?path=...`（及语义别名 `?slot=button_bg|button_bg_hover|button_bg_click|window_bg`），服务端主线程导出一次后常驻 `byte[]` PNG 缓存并返回原始二进制。
  - **思路**：在游戏启动后从当前实际生效的 `Widgets.WindowBGFillColor`、`WindowBGBorderColor` 及 `TexUI.ButtonBGAtlas` 九宫格贴图实时采样并导出为动态主题 `ingame-live`，WebUI 按钮通过 `border-image: url(...)` 1:1 还原当前游戏内按钮贴图。
- [ ] **工作台交互补齐**
  - [ ] 锁定布局开关（防副屏鼠标扫过顶部误拖歪窗口）
  - [ ] 多套工作区布局预设切换 + 导入/导出 JSON（日常 / 战斗 / 竖屏一键切换）
  - [ ] 触屏/平板自适应（`@media (hover: none)` 自动显示窄标题栏，不依赖鼠标悬停抓手）
  - [ ] 顶栏全局 RIMAPI 健康状态灯（断线/读档统一感知与一键重载）
- [ ] **“为既有 Mod 添加联动”低成本工作流文档**
  - [ ] 1 页式 `Docs/INTEGRATION_GUIDE.md`（`panels.json` / `themes/*.json` / `bridge.js` / 标准 Token 表）
  - [ ] 可复制给任意 AI 编码助手的 `Docs/AI_ADAPTATION_PROMPT.md`（帮助其他 Mod 作者几分钟内自助完成接入）
- [ ] **视觉宣发资产**
  - [ ] Steam 创意工坊正式主题画（`About/Preview.png`）与高清图标（`About/ModIcon.png`）

---

## 三、开发自检清单（每次改跨 Mod 功能前看一眼）

1. 这个改动有没有修改“1.1 公开稳定契约”里的任何名字、路由或方法签名？如果有，**禁止直接破坏**，必须保留兼容别名。
2. 这个改动有没有往 OmniScreen 里塞入某个特定 Mod 的名字、键名或私有方法？如果有，**停下来**，改成通用声明文件或通用消息协议。
3. 新增了任何 API、URL 参数、`postMessage` 事件或 `localStorage` 键名？**同步补进本文件第一章**。
