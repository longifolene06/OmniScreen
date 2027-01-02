# OmniScreen 开发者接入指南（Integration Guide）

> **适用版本**：OmniScreen v1.3.0+（显示名 `OmniScreen`，`packageId = Longifolene.Omniscreen`）  
> **完整契约清单**：[API_CONTRACT_AND_ROADMAP.md](./API_CONTRACT_AND_ROADMAP.md) · **AI 适配入口提示词**：[AI_ADAPTATION_PROMPT.md](./AI_ADAPTATION_PROMPT.md)  
> **核心理念**：严格单向协议、零硬依赖、独立打开时自动静默降级。

---

## 按需阅读导航（Progressive Disclosure）

| 你的任务 | 必读章节 | 无需阅读 |
| :--- | :--- | :--- |
| 注册面板、提取主题包、写第三方旧面板 CSS 补丁、托管零 C# 静态面板 | **Tier L0**（含目录与 `panels.json` / `themes/` / `adapters/` / `assets/`） | Tier L2 |
| 给已有或新建 WebUI 接入主题联动、内嵌去外框、32 令牌、`bridge.js`、最小化降频 | **Tier L0 + Tier L1** | Tier L2 |
| 写 C# `IRimApiExtension`（RimWorld 1.7 / RIMAPI 2.0）或软反射调用 `Omniscreen.EventBus` | **Tier L0 + Tier L1 + Tier L2 + 独立运行与游戏内连接指南**（重点看 2.5 节 1.7 红线） | — |
| 展示小人肖像、立绘、游戏内贴图或动态帧快照 | **媒体与图片传输规范**（文末） | — |

---

## 快速选型表（Quick Decision Table）

| 接入层级 | 适合场景 | 需要改动 | 依赖方式 |
| :--- | :--- | :--- | :--- |
| **L0 零代码声明式包** | 注册面板入口、发布主题包、给第三方旧面板写换肤补丁 | 仅新增 `<YourMod>/OmniScreen/` 目录下的 JSON / CSS / 图片 | 零 C#、零 JS、零 DLL 引用 |
| **L1 1 行前端 SDK** | 已有 RIMAPI WebUI，希望跟随主题、隐藏冗余外框、最小化暂停轮询 | 加 1 行 `<script>` + CSS 变量映射 + 几行回调 | 静默降级（无 OmniScreen 时照常运行） |
| **L2 总线复用与 C# 软反射** | 多面板/高频数据推送防 6 连接阻塞、二进制帧传输、运行期动态注册面板/主题 | 调用 `bridge.js` 总线 API 或粘贴 C# 反射桥接类 | 零硬引用（运行时反射检测 `Omniscreen`） |

---

## Tier L0 — 零代码声明式接入包（`<YourMod>/OmniScreen/`）

OmniScreen 启动时会自动扫描所有已启用 Mod 的 `OmniScreen/` 目录，无需引用 `Omniscreen.dll`，也无需在 `About.xml` 中添加硬前置依赖（仅可选加 `loadAfter`）。

```text
<YourMod>/
└── OmniScreen/
    ├── panels.json            # 可选：声明面板入口（支持单 Mod 声明多个精选窗口）
    ├── panels/                # 可选：零 C# 纯静态 WebUI 面板目录（通过 /assets/ 白名单直接托管）
    │   └── <windowId>/
    │       └── index.html
    ├── themes/
    │   ├── my-theme.json      # 可选：声明主题色板与令牌
    │   └── my-theme.css       # 可选：与 JSON 同名的附加 CSS
    ├── adapters/
    │   └── <panelId>.css      # 可选：为无侵入第三方旧面板提供皮肤适配
    └── assets/                # 可选：按钮九宫格、背景贴图等静态素材
        └── btn-bg.png
```

### 1. 面板声明：`OmniScreen/panels.json`

```json
[
  {
    "id": "my-mod-main",
    "title": "My Mod Main",
    "url": "/api/v1/omniscreen/assets/Author.MyMod/panels/main/index.html",
    "allowStyleInjection": true,
    "groupId": "my-mod",
    "groupTitle": "My Mod"
  },
  {
    "id": "my-mod-drawer",
    "title": "My Mod Drawer",
    "url": "/api/v1/omniscreen/assets/Author.MyMod/panels/drawer/index.html",
    "allowStyleInjection": true,
    "groupId": "my-mod",
    "groupTitle": "My Mod",
    "defaultDock": {
      "target": "my-mod-main",
      "side": "right",
      "ratio": 0.45,
      "openTogether": true,
      "collapsible": true,
      "collapsed": false
    }
  }
]
```

> **零 C# 纯静态面板提示**：若只想把 RimWorld 本体（`Core`）或某 Mod 的 1~2 个窗口做成 WebUI，且 RIMAPI 现有接口已覆盖所需数据，无需编写 C# 扩展 DLL——直接将原生 `index.html / style.css / app.js` 放入 `<YourMod>/OmniScreen/panels/<windowId>/`，在 `panels.json` 中填写 `/api/v1/omniscreen/assets/{packageId}/panels/<windowId>/index.html` 即可自动同源托管。
>
> **v1.3.0 关联窗口复合分屏提示**：若你的 Mod 在游戏内原本是“主窗 + 可折叠/可拖出侧栏”（如主聊天 + 动态墙），只需给伴生面板声明 `defaultDock`（指向主面板 `id`）。点击主面板时，OmniScreen 会自动将两者以**单一复合分屏窗口**联动打开，并原生提供中间折叠分割线（`◀`/`▶`）、右上角 `≡` 拖出为独立窗口，以及独立窗口一键 **`归位`** 按钮——子页面无需重复实现拖拽外壳。

| 字段 | 必填 | 说明 |
| :--- | :---: | :--- |
| `id` | 是 | 全局唯一面板 ID（小写字母、数字、连字符） |
| `title` | 是 | 工具栏与窗口标题栏默认显示名称 |
| `url` | 是 | 相对路径（推荐，自动同源）或完整 `http(s)://` 地址 |
| `allowStyleInjection` | 否 | 是否允许 OmniScreen 注入当前主题 CSS 变量与 Adapter（默认 `true`；小地图/自定义 Canvas 画布类面板建议设为 `false`） |
| `groupId` | 否 | v1.3.0 逻辑分组标识（同一 Mod 的多个关联窗口可共享） |
| `groupTitle` | 否 | v1.3.0 复合窗口顶栏优先展示的紧凑分组标题 |
| `defaultDock` | 否 | v1.3.0 默认拼靠关系：`{ target, side: "left"\|"right"\|"top"\|"bottom"\|"tab", ratio?: 0.15..0.85, openTogether?: true, collapsible?: true, collapsed?: false }` |

### 2. 主题声明：`OmniScreen/themes/<id>.json`

> **克制准入建议**：仅建议专门的 UI 皮肤 / 视觉主题 Mod（如 YART、RimThemes 等具独立贴图或鲜明美术风格的 Mod）向 OmniScreen 注册全局主题；普通功能型 Mod 只需让自身面板复用 OmniScreen 的 32 个标准 CSS 令牌即可，避免向全局主题选择器塞入雷同配色。

```json
{
  "id": "my-theme",
  "name": "示例主题",
  "nameEn": "Sample Theme",
  "colorScheme": "dark",
  "swatch": {
    "bg": "#1e2028",
    "border": "#586078",
    "dots": ["#c8a45d", "#69b869", "#dbdee1"],
    "btnBg": "#4d5670",
    "btnBorder": "#7380a3",
    "btnRadius": "2px",
    "btnClipPath": "none",
    "btnImageUrl": "/api/v1/omniscreen/assets/Author.MyMod/assets/btn-bg.png"
  },
  "tokens": {
    "--bg-primary": "#16181f",
    "--bg-header": "#16181f",
    "--bg-secondary": "#1e2028",
    "--bg-card": "#232630",
    "--bg-canvas": "#191b22",
    "--bg-log": "#13151b",
    "--bg-tertiary": "#14161c",
    "--border-subtle": "#3c4252",
    "--border-strong": "#586078",
    "--border-divider": "rgba(88, 96, 120, 0.45)",
    "--text-normal": "#e2e6ef",
    "--text-header": "#f5f7fc",
    "--text-muted": "#9aa3b8",
    "--brand": "#c8a45d",
    "--brand-hover": "#d9b772",
    "--brand-text": "#1b160d",
    "--green": "#69b869",
    "--yellow": "#e0b354",
    "--red": "#d96262",
    "--btn-bg": "#2e3342",
    "--btn-bg-hover": "#3a4052",
    "--btn-border": "#4c546a",
    "--btn-border-hover": "#7380a3",
    "--btn-text": "#edf0f7",
    "--btn-primary-bg": "#c8a45d",
    "--btn-primary-bg-hover": "#d9b772",
    "--btn-primary-border": "#a88644",
    "--btn-primary-text": "#1b160d",
    "--radius-btn": "2px",
    "--radius-panel": "2px",
    "--radius-badge": "2px",
    "--radius-card": "2px"
  },
  "extraCss": ""
}
```

- **可选附加样式文件**：在 `themes/<id>.json` 同目录放置 `<id>.css`（与 `extraCss` 二选一或叠加生效），适合书写九宫格 `border-image`、斜切按钮 `clip-path` 或滚动条细节。
- **对比度要求**：确保 `--text-normal` / `--text-muted` 在 `--bg-primary`、`--bg-secondary`、`--bg-card` 上的 WCAG 对比度 ≥ 4.5:1。

### 3. 第三方旧面板适配：`OmniScreen/adapters/<panelId>.css`

无需改动原 Mod 任何代码，即可将任意旧面板的硬编码配色映射到 OmniScreen 语义令牌：

```css
/* 文件名：<YourMod>/OmniScreen/adapters/some-third-party-panel.css */
body.embedded-mode {
  background: var(--bg-primary) !important;
  color: var(--text-normal) !important;
}

.legacy-card,
.legacy-panel {
  background: var(--bg-card) !important;
  border-color: var(--border-subtle) !important;
  border-radius: var(--radius-card) !important;
  color: var(--text-normal) !important;
}

.legacy-btn {
  background: var(--btn-bg) !important;
  border-color: var(--btn-border) !important;
  color: var(--btn-text) !important;
  border-radius: var(--radius-btn) !important;
}
```

### 4. 静态资产 URL 规则

```text
GET /api/v1/omniscreen/assets/{packageId}/{relPath}
```

- **白名单安全边界**：仅暴露各已启用 Mod 目录下的 `OmniScreen/` 子目录，禁止路径穿越。
- **传输格式**：直接返回原始二进制流 + `ETag` / `Cache-Control` 缓存头，可直接用于 `<img src="...">` 与 CSS `url(...)`。
- **示例**：`<YourMod>/OmniScreen/assets/btn-bg.png` → `/api/v1/omniscreen/assets/Author.MyMod/assets/btn-bg.png`。

---

## Tier L1 — 1 行前端 SDK（`/api/v1/omniscreen/sdk/bridge.js`）

在你的 WebUI HTML `<head>` 末尾加入 1 行脚本（推荐带 `defer` 或放在业务逻辑之前）：

```html
<script src="/api/v1/omniscreen/sdk/bridge.js"></script>
```

> **静默降级**：当用户未安装 OmniScreen 或直接在独立浏览器标签页打开你的 WebUI 时，该脚本不会报错阻断页面；建议在业务 JS 中始终使用 `if (window.OmniScreen?.isEmbedded)` 进行安全保护。
>
> **无需重复制作配色弹窗**：OmniScreen 已在每个窗口与分屏窗格的悬浮条 `⚙` 按钮中原生提供单窗口独立配色与「跟随全局」开关；子面板只需消费 32 个标准 CSS 语义令牌或监听 `onThemeChange`，无需在面板内自建冗余配色选择器。

### 1. 内嵌精简模式约定（`.embedded-mode`）

当你的页面被嵌入 OmniScreen 窗口内时，外壳（及 `bridge.js`）会自动在 `<body>` 上添加 `embedded-mode` 类名，并在 `<html>` 上同步 `data-theme="<id>"` 与 `data-color-scheme="dark|light"`：

```css
/* 嵌入 OmniScreen 时移除重复外框，隐藏独立小窗/外链按钮 */
body.embedded-mode {
  margin: 0;
  background: var(--bg-primary);
}
body.embedded-mode .outer-frame,
body.embedded-mode .standalone-window-border {
  border: none;
  border-radius: 0;
  box-shadow: none;
}
body.embedded-mode .btn-popout,
body.embedded-mode .standalone-only {
  display: none !important;
}
```

### 2. 标准 CSS 语义令牌表（34 个通用 Token）

> **按钮材质与防反色白字约定**：
> 1. 所有填充按钮的 `:hover` 规则**必须成对书写** `background: var(--btn-bg-hover)` 与 `color: var(--btn-text-hover, var(--btn-text))`（主按钮对应 `--btn-primary-bg-hover` + `--btn-primary-text-hover`），避免高反差/极性反色主题（如 `monolyn` 或第三方主题）在悬停时出现白底白字或黑底黑字。
> 2. OmniScreen 内置 `bridge.js` 会自动识别使用 `var(--btn-bg)` / `var(--btn-primary-bg)` 的按钮并注入 RimWorld 45° 斜切、`ingame-live` 九宫格贴图与悬停反色守卫；你也可显式添加 `data-omni-btn="normal" | "primary" | "plain"` 精确指定或排除特定语义彩色按钮（如绿色确认/红色警告按钮）。
> 3. **单色按钮图标约定**：按钮内的单色图标优先随 `currentColor` 着色（内联 SVG 或 CSS `mask-image`）；若使用外部 PNG 贴图需随深浅反色，直接读取 `--btn-text` / `--btn-text-hover` / `--btn-primary-text` 等 CSS 变量计算极性，切勿通过 JS 读取 `getComputedStyle(btn).color`（会被 `color` 过渡动画的中间帧污染，导致切主题或悬停/激活反色时图标卡黑或隐身）。
> 4. **智能拖窗区域约定（可选）**：OmniScreen 外壳会自动识别子页面 `<header>` / 顶部结构栏空白区与正文非文字留白作为拖窗热区（自动保护按钮、输入框、`<canvas>`、滚动条与文本划词复制；任意处按 `Alt + 左键` 可强制拖窗）。对于特殊自定义布局，也可在任意容器上显式标注 `data-omni-drag`（允许拖窗）或 `data-omni-no-drag`（禁止触发拖窗）。

| 分类 | CSS 变量名 | 含义说明 | 默认基准（`rimworld`） |
| :--- | :--- | :--- | :--- |
| **背景层级** | `--bg-primary` | 页面主底色 / 最外层背景 | `#15181d` |
| | `--bg-header` | 顶栏 / 工具栏背景 | `#15181d` |
| | `--bg-secondary` | 侧栏 / 二级面板背景 | `#212121` |
| | `--bg-card` | 卡片 / 模块容器背景 | `#212121` |
| | `--bg-canvas` | 内容画布 / 工作区底色 | `#262626` |
| | `--bg-log` | 日志 / 终端 / 文本输出区底色 | `#161616` |
| | `--bg-tertiary` | 输入框 / 凹槽 / 三级深底色 | `#1a1a1a` |
| **边框分隔** | `--border-subtle` | 常规容器弱边框 | `#5c5c5c` |
| | `--border-strong` | 强调框 / 悬浮边框 | `#686d73` |
| | `--border-divider` | 内部列表与栏位分隔线 | `rgba(92, 92, 92, 0.65)` |
| **文字层级** | `--text-normal` | 正文主文字 | `#e6e6e6` |
| | `--text-header` | 标题 / 高对比文字 | `#f2f2f2` |
| | `--text-muted` | 次要说明 / 时间戳 / 占位文字 | `#a3a3a3` |
| **品牌语义** | `--brand` | 主题强调色 / 高亮标识 | `#7b6036` |
| | `--brand-hover` | 强调色悬停态 | `#8d6e3f` |
| | `--brand-text` | 强调色背景上的前景文字 | `#f7f1e1` |
| | `--green` | 成功 / 在线 / 正常状态 | `#69b869` |
| | `--yellow` | 警告 / 暂停 / 注意状态 | `#d9ac56` |
| | `--red` | 错误 / 离线 / 危险状态 | `#d45d5d` |
| **按钮体系** | `--btn-bg` | 普通按钮背景 | `#6a512e` |
| | `--btn-bg-hover` | 普通按钮悬停背景 | `#7a5e36` |
| | `--btn-border` | 普通按钮边框 | `#4f3d21` |
| | `--btn-border-hover` | 普通按钮悬停边框 | `#92723e` |
| | `--btn-text` | 普通按钮文字 | `#f2eee6` |
| | `--btn-text-hover` | 普通按钮悬停文字（可选，缺省时 OmniScreen 按 WCAG ≥ 4.5:1 自动补齐/反色） | `#fff8e6` |
| | `--btn-primary-bg` | 主操作按钮背景 | `#846537` |
| | `--btn-primary-bg-hover` | 主操作按钮悬停背景 | `#967340` |
| | `--btn-primary-border` | 主操作按钮边框 | `#594322` |
| | `--btn-primary-text` | 主操作按钮文字 | `#fff8e6` |
| | `--btn-primary-text-hover` | 主操作按钮悬停文字（可选，缺省时自动 WCAG 守卫） | `#ffffff` |
| **几何圆角** | `--radius-btn` | 按钮圆角 | `0px` |
| | `--radius-panel` | 面板 / 弹窗圆角 | `1px` |
| | `--radius-badge` | 角标 / 标签胶囊圆角 | `1px` |
| | `--radius-card` | 卡片圆角 | `1px` |

> **提示**：你的 CSS 始终建议附带 fallback，例如 `color: var(--text-normal, #e6e6e6);`，保证独立运行且未加载 OmniScreen 时外观同样完整。若需在 JS 中对动态业务颜色（如玩家名/状态标签）做暗/亮主题对比度校正，建议调整 HSL/Lab 亮度或配置暗/亮双色板，避免直接向纯白 `(255,255,255)` 线性混色提亮导致彩色文本发灰漂白。

### 3. `window.OmniScreen` JS API 表

| 属性 / 方法 | 签名 / 类型 | 说明 |
| :--- | :--- | :--- |
| `version` | `string` | SDK 协议版本号（例如 `"1.3.0"`） |
| `isEmbedded` | `boolean` | 当前页面是否嵌入在 OmniScreen `iframe` 中 |
| `getTheme()` | `() => { id, colorScheme, tokens }` | 读取当前生效的主题（**注意属性名为 `id`，不是 `theme`**）、明暗模式（`'dark' \| 'light'`）与当前令牌 |
| `setTheme(id)` | `(id: string) => void` | 请求切换全局主题（同步通知外壳与兄弟窗口） |
| `onThemeChange(cb, opts)` | `(cb: ({ id, colorScheme, tokens }) => void, opts?: { immediate?: boolean }) => () => void` | 监听主题切换事件（**注意入参主题键为 `id`，不是 `theme`**），返回取消订阅函数 |
| `getVisibility()` | `() => 'visible' \| 'minimized' \| 'hidden'` | 获取当前窗口在 OmniScreen 中的可见状态（复合分屏被折叠或切到后台标签页时也会收到 `'minimized'`） |
| `onVisibilityChange(cb)` | `(cb: (state: 'visible' \| 'minimized' \| 'hidden') => void) => () => void` | 窗口最小化/折叠/后台标签/恢复时触发；**请在此暂停高频轮询与 `<canvas>` 渲染** |
| `getDockState()` | `() => { docked: boolean, mode: 'standalone' \| 'split' \| 'tab', frameId: string }` | v1.3.0 读取当前面板是否拼合在复合窗口中（同时在 `<html>` 上同步 `data-omni-docked` 与 `data-omni-dock-mode`） |
| `onDockChange(cb, opts)` | `(cb: ({ docked, mode, frameId }) => void, opts?: { immediate?: boolean }) => () => void` | v1.3.0 监听面板在独立窗口、分屏窗格、标签页之间切换 |
| `openSharedSse(url, opts)` | `(url: string, opts?: { events?: string[], withCredentials?: boolean }) => EventSourceLike` | 复用同源 SSE 长连接；返回标准 `EventSource` 兼容对象（`addEventListener` / `removeEventListener` / `close` / `onopen` / `onmessage` / `onerror` / `readyState`，**不是** `.on()` / `.off()`） |
| `subscribe(topic, cb)` | `(topic: string, cb: (payload, meta: { topic, ts }) => void) => () => void` | 订阅 OmniScreen 统一事件总线上的指定主题 |
| `publish(topic, payload)` | `(topic: string, payload: any) => Promise<any>` | 向统一事件总线广播轻量 JSON 事件 |
| `getTranslations(prefix, opts)` | `(prefix?: string, opts?: { lang?: string, force?: boolean }) => Promise<{ language, langCode, prefix, strings } \| null>` | 读取 RimWorld 原生 `Languages/<Lang>/Keyed/*.xml` 中匹配 `prefix`（默认 `"OmniUI_"`）的译文字典，按 `(prefix, lang)` 内存缓存；脱离 OmniScreen 或请求失败时静默返回 `null` |
| `formatString(template, ...args)` | `(template: string, ...args: any[]) => string` | 同步占位符格式化辅助函数，按序替换 `{0}`、`{1}`…（未传入或 `null`/`undefined` 的槽位保留原占位符） |

**典型接入片段**：

```js
if (window.OmniScreen) {
  // 1. 监听主题切换（注意字段名是 id，不是 theme！）
  window.OmniScreen.onThemeChange(({ id, colorScheme }) => {
    if (id) document.documentElement.dataset.theme = id;
    if (colorScheme) document.documentElement.dataset.colorScheme = colorScheme;
    redrawCanvasIfNeeded();
  }, { immediate: true });

  // 2. 窗口最小化时暂停高频轮询与动画，恢复时立即刷新一次
  window.OmniScreen.onVisibilityChange((state) => {
    if (state === 'minimized' || state === 'hidden') {
      stopPolling();
    } else {
      startPolling();
      refreshOnce();
    }
  });
}
```

### 4. RimWorld 原生 Keyed 本地化协议（`/api/v1/omniscreen/i18n`）

任何 WebUI Mod 都可直接复用 RimWorld 原生 `Languages/<Language>/Keyed/*.xml` 词条，无需在 JS 中重复维护多语言表，也天然兼容社区翻译补丁包：

- **HTTP 端点**：`GET /api/v1/omniscreen/i18n?prefix=<前缀，默认 OmniUI_>&lang=<可选>`
  - **返回格式**：`{ "language": "ChineseSimplified", "langCode": "zh-CN", "prefix": "MyModUI_", "strings": { "<剥离prefix后的key>": "<译文>" } }`。
  - **语言匹配与回退**：未传 `lang` 时读取当前游戏激活语言 `LanguageDatabase.activeLanguage`；传入 `lang`（支持 BCP-47 短码如 `en` / `zh` / `zh-TW` / `ja` / `ko` / `ru` / `fr` 或精确 RimWorld 语言目录名如 `ChineseSimplified`）时在 `LanguageDatabase.AllLoadedLanguages` 中匹配；缺失键自动回退至 `LanguageDatabase.defaultLanguage`（`English`）。
  - **`prefix` 安全校验**：仅允许 `[A-Za-z0-9_.-]{1,64}`，非法返回 `400`。
  - **首页零闪烁注入**：`GET /api/v1/omniscreen/ui` 托管工作台 `index.html` 时，后端自动将当前语言（支持 `?lang=` 覆盖）的 `OmniUI_` 词典以 `<script>window.__OMNI_I18N__=...;</script>` 内联注入 `<head>`（位于 `omni-i18n.js` 之前，已做防 `</script>` 转义）；`POST /api/v1/omniscreen/rescan` 时自动刷新本地化快照缓存。
- **前端 SDK 调用示例**：

```js
const i18n = await window.OmniScreen?.getTranslations('MyModUI_');
const t = (key, ...args) => {
  const tpl = i18n?.strings?.[key] ?? FALLBACK_STRINGS[key] ?? key;
  return window.OmniScreen
    ? window.OmniScreen.formatString(tpl, ...args)
    : tpl;
};
// 例：Keyed XML 中定义 <MyModUI_ColonistCount>殖民者：{0} 人</MyModUI_ColonistCount>
label.textContent = t('ColonistCount', 8); // "殖民者：8 人"
```

### 5. 内置主题 ID 与动态 `ingame-live`

- **7 套内置主题**：`rimworld`（dark，默认）、`discord`（dark）、`monolyn`（dark）、`cyberpunk`（dark）、`ratkin`（light）、`milira`（light）、`kurin`（dark）。
- **动态主题 `ingame-live`**：Phase 3 实机采样功能启用后，OmniScreen 会从当前游戏内生效的 `Widgets.WindowBGFillColor`、`WindowBGBorderColor` 与 `TexUI.ButtonBGAtlas` 九宫格贴图动态生成 `ingame-live` 主题（自动兼容 YART / RimThemes 等游戏内皮肤 Mod）。

---

## Tier L2 — 信道复用、二进制帧与 C# 软反射

### 1. 为什么必须复用长连接（HTTP/1.1 6 连接限制）

浏览器对同一源（`http://127.0.0.1:<port>`）的 HTTP/1.1 并发连接数上限为 **6 条**。如果用户同时挂着 6 个各自独享 `EventSource`（SSE）的 Mod 面板，后续所有图片请求与 API 调用都会永久 `Pending` 卡死。

**推荐方案**：
- **已有独立 SSE 接口的面板**：改为调用 `window.OmniScreen.openSharedSse(url, opts)`，多开同类副屏或标签页仅占用 1 条底层连接。
- **新面板 / 跨 Mod 实时数据**：接入 OmniScreen 统一事件总线，外壳全局只维护 **1 条**长连接，子页面通过 `window.OmniScreen.subscribe(topic, cb)` 收消息。

### 2. 总线与帧传输端点

| 端点 | 方法 | 用途 |
| :--- | :--- | :--- |
| `/api/v1/omniscreen/stream?topics=a,b` | `GET` | 聚合分块 SSE 统一事件总线（外壳与 `bridge.js` 共用） |
| `/api/v1/omniscreen/bus?topics=a,b` | `GET` | `/stream` 的兼容别名（分块 SSE，因 RIMAPI 2.0 WatsonWebserver 不暴露原生 WS 升级） |
| `/api/v1/omniscreen/bus/publish` | `POST` | HTTP 发布事件：`{ "topic": "mymod.tick", "payload": { ... } }` |
| `/api/v1/omniscreen/frame?topic=<name>` | `GET` | 获取指定主题最新一帧二进制位图（如低频/按需雷达快照） |

### 2.5 RimWorld 1.7 / RIMAPI 2.0 扩展避坑红线（路径 3 必读）

1. **严禁误引旧版 RIMAPI 1.5 / 1.6 DLL**：RimWorld 1.7 运行的是 **RIMAPI 2.0**（使用 `RIMAPI.Http.RimApiContext` / `RimApiResponse`），而本地 `Mods\RIMAPI\1.6\Assemblies\RIMAPI.dll` 仍使用已废弃的 `System.Net.HttpListenerContext`。误引 1.6 会导致 `dotnet build` **假绿灯通过**，但进 1.7 后所有路由因签名不匹配全部 404！
   - 正确引用优先级：优先检查工坊 `3593423732\1.7\Assemblies\RIMAPI.dll` 或 `Mods\RIMAPI\1.7\Assemblies\RIMAPI.dll`（与 `Mods\Omniscreen\Source\Omniscreen.csproj` 保持一致）。
2. **避开 `ResponseBuilder.Success` 的 `SnakeCaseContractResolver`**：该方法会强制把 `camelCase` 键改写成 `snake_case`。请使用 `System.Text.Json.JsonSerializer`（显式 `PropertyNamingPolicy = JsonNamingPolicy.CamelCase`）配合 `ResponseBuilder.SendRawJson(context.Response, json, HttpStatusCode.OK)`。
3. **对齐 `Omniscreen.EventBus.Publish` 序列化大小写**：`EventBus.Publish(topic, payload)` 使用 `System.Text.Json` `PropertyNamingPolicy = JsonNamingPolicy.CamelCase`（`DictionaryKeyPolicy = null`），标准 C# PascalCase DTO 属性会自动转为 `camelCase`（字典键原样保留）；若使用自定义字典或需兼容旧版 OmniScreen，请显式保持字典键为 `camelCase` 或标注 `[JsonPropertyName]`，并务必用 `--live` 实测核对总线报文与前端字段一致。
4. **防休眠红线：隐藏游戏内窗口后不得停止数据更新**：OmniScreen 的核心价值是让玩家**关闭/隐藏游戏内窗口**、改在副屏浏览。很多 RimWorld Mod 把数据生成、缓存刷新或状态推进写在 `Window.DoWindowContents(Rect)`、`MainTabWindow.PostOpen()` 或 `if (Find.WindowStack.IsOpen<MyWindow>())` 里——一旦关闭游戏内窗口，副屏 WebUI 就会卡死不动！
   - **正确做法**：排查目标 Mod 是否存在“仅游戏内窗口打开时才刷新/生成”的门控条件；若有，请在 `GameComponentTick` 中引入轻量级**副屏活跃租约（WebUI Lease）**——每次 `GET` 接口被调用或 `EventBus` 有订阅者时刷新 `lastWebUiUtc = DateTime.UtcNow`，在租约有效期（如 30 秒）内即便游戏内窗口关闭也照常推进数据更新（无副屏打开时零额外开销）。
5. **交付前必跑自动化校验工具**：
   ```powershell
   node "<RimWorldDir>\Mods\Omniscreen\DevKit\Tools\verify-adaptation.mjs" --mod "<TargetModRoot>" --live --screenshot "<outDir>"
   ```

### 3. 零硬依赖 C# 反射桥接（可直接复制粘贴）

无需引用 `Omniscreen.dll`，在你的 Mod 启动时（如 `[StaticConstructorOnStartup]`）调用即可；未安装 OmniScreen 时静默跳过：

```csharp
using System;
using System.Linq;
using System.Reflection;
using Verse;

namespace MyMod
{
    public static class OmniScreenBridge
    {
        private static Type _panelRegistryType;
        private static Type _themeRegistryType;
        private static Type _eventBusType;
        private static MethodInfo _registerPanel;
        private static MethodInfo _registerThemeFromJson;
        private static MethodInfo _publishEvent;
        private static bool _initialized;

        private static void EnsureInit()
        {
            if (_initialized) return;
            _initialized = true;

            try
            {
                Assembly asm = AppDomain.CurrentDomain.GetAssemblies()
                    .FirstOrDefault(a => string.Equals(a.GetName().Name, "Omniscreen", StringComparison.OrdinalIgnoreCase));
                if (asm == null) return;

                _panelRegistryType = asm.GetType("Omniscreen.PanelRegistry");
                _themeRegistryType = asm.GetType("Omniscreen.ThemeRegistry");
                _eventBusType = asm.GetType("Omniscreen.EventBus");

                _registerPanel = _panelRegistryType?.GetMethod(
                    "Register", new[] { typeof(string), typeof(string), typeof(string) });
                _registerThemeFromJson = _themeRegistryType?.GetMethod(
                    "RegisterFromJson", new[] { typeof(string), typeof(string) });
                _publishEvent = _eventBusType?.GetMethod(
                    "Publish", new[] { typeof(string), typeof(object) });
                // 如需推送二进制帧快照，同样可反射获取：
                // _eventBusType?.GetMethod("PublishBinaryFrame", new[] { typeof(string), typeof(string), typeof(byte[]) });
            }
            catch (Exception ex)
            {
                Log.Warning($"[MyMod] OmniScreen 软反射初始化跳过: {ex.Message}");
            }
        }

        public static void RegisterPanel(string id, string title, string url)
        {
            EnsureInit();
            _registerPanel?.Invoke(null, new object[] { id, title, url });
        }

        public static void RegisterThemeFromJson(string json, string sourceMod)
        {
            EnsureInit();
            _registerThemeFromJson?.Invoke(null, new object[] { json, sourceMod });
        }

        public static void Publish(string topic, object payload)
        {
            EnsureInit();
            _publishEvent?.Invoke(null, new object[] { topic, payload });
        }
    }
}
```

> **命名大小写提醒**：展示名用 `OmniScreen`，但 C# 命名空间与程序集历史冻结为 `Omniscreen`（如 `Omniscreen.PanelRegistry.Register`、`packageId = Longifolene.Omniscreen`），反射字符串**严格区分大小写**。

---

## 独立运行与游戏内连接指南规范（Standalone Access & ModSettings Guide）

所有接入 OmniScreen 的伴生/面板 Mod 都承诺**可脱离 OmniScreen 独立运行**（无硬依赖）。因此，只要你的 Mod 包含自己的 WebUI 面板与 C# `IRimApiExtension`，**必须同时满足以下 3 条要求**：

1. **自有独立 HTTP 入口路由（严禁只依赖 `/api/v1/omniscreen/assets/...`）**
   - 必须在自己的 `IRimApiExtension` 中挂载直观的独立首页路由（推荐 `GET /api/v1/<ext>/ui` 及对应静态资源路由，如 `/api/v1/<ext>/ui/{file}` 或 `/api/v1/<ext>/asset/{file}`）。
   - 若用户卸载了 OmniScreen，`/api/v1/omniscreen/*` 会全部 404；只有自带 `/api/v1/<ext>/ui` 才能保证独立浏览器正常打开。
   - 前端引入 `<script src="/api/v1/omniscreen/sdk/bridge.js"></script>` 404 时须静默降级，且本地化保留自有兜底词典或独立 `/api/v1/<ext>/i18n` 端点。

2. **游戏内 Mod 设置页双态连接指南（`DoSettingsWindowContents`）**
   - **状态 A — 未启用 OmniScreen（独立运行模式）**：必须像 `OmniScreen - RimTalk` 一样，在 Mod 设置页提供完整、开箱即用的连接指南，包括：
     - 当前 RIMAPI 服务端口（动态读取 RIMAPI 设置，缺省 `8767`）与本机访问地址 `http://localhost:<port>/api/v1/<ext>/ui`；
     - **「打开本地网页」**（`Application.OpenURL`）与 **「复制地址」**（`GUIUtility.systemCopyBuffer`）按钮；
     - **局域网 / 手机平板访问地址**（`http://<lan-ip>:<port>/api/v1/<ext>/ui`）及「前往 RIMAPI 设置开启 `0.0.0.0` 局域网监听」快捷按钮/提示。
   - **状态 B — 已启用 OmniScreen（工作台模式）**：为避免与 OmniScreen 设置页重复造成冗余，**自动隐藏上述冗长的独立连接指南**，改为仅展示：
     - 一行简明提示（如：`已接入 OmniScreen 工作台，可直接通过 OmniScreen 统一打开与管理。`）；
     - 一个 **「前往 OmniScreen 设置」** 按钮（零硬依赖跳转 OmniScreen 的 `Dialog_ModSettings`）；
     - （可选）保留一个紧凑的次级按钮/折叠链接用于独立打开单面板。

3. **零硬依赖检测与跳转 OmniScreen 设置参考代码（可直接复制粘贴）**

```csharp
using System;
using System.Linq;
using UnityEngine;
using Verse;

public static class OmniScreenSettingsHelper
{
    public const string OmniScreenPackageId = "Longifolene.Omniscreen";

    public static bool IsOmniScreenActive()
    {
        return ModLister.GetActiveModWithIdentifier(OmniScreenPackageId, true) != null;
    }

    public static bool TryOpenOmniScreenSettings()
    {
        Mod omniMod = LoadedModManager.ModHandles.FirstOrDefault(m =>
            string.Equals(m?.Content?.PackageId, OmniScreenPackageId, StringComparison.OrdinalIgnoreCase));
        if (omniMod == null) return false;
        Find.WindowStack.Add(new Dialog_ModSettings(omniMod));
        return true;
    }
}

// 在 Mod.DoSettingsWindowContents(Rect inRect) 中：
if (OmniScreenSettingsHelper.IsOmniScreenActive())
{
    listing.Label("MyMod_Settings_ManagedByOmniScreen".Translate());
    if (listing.ButtonText("MyMod_Settings_OpenOmniScreenSettings".Translate()))
    {
        OmniScreenSettingsHelper.TryOpenOmniScreenSettings();
    }
}
else
{
    // 独立模式：展示本机地址 + 打开/复制按钮 + 局域网地址 + RIMAPI 局域网监听引导
    DrawStandaloneConnectionGuide(listing);
}
```

---

## 媒体与图片传输规范（Media / Image Rules）

移植游戏内窗口时，**必须逐一审计原始 C# 渲染代码中的每一处 `GUI.DrawTexture` / `Widgets.DrawTexture*` / `PortraitsCache.Get` / 图片加载器分支**，按下方 4 类来源精确路由，**严禁将任何非空图片字段静默过滤为空字符串**：

| 游戏内图片来源（C# 特征） | 推荐 WebUI 路由方式 | 避坑红线 |
| :--- | :--- | :--- |
| **1. 游戏内肖像 / 物品 / 派系图标** (`PortraitsCache.Get`、`ThingDef.uiIcon`、`FactionDef.FactionIcon`) | **直接复用 RIMAPI 原生端点**：`/api/v1/pawn/portrait/image`、`/api/v1/colonist/body/image`、`/api/v1/faction/icon`、`/api/v1/item/image`、`/api/v1/terrain/image` | 肖像/立绘前端须串行队列拉取，避免并发导出 `RenderTexture` 冲突 |
| **2. Mod 静态图 / 内存 Unity 贴图** (`ContentFinder<Texture2D>.Get(path)`、`TexUI.*`) | Mod `OmniScreen/` 目录图走 `/api/v1/omniscreen/assets/{packageId}/{relPath}`；游戏内任意 Unity 路径贴图走 `/api/v1/omniscreen/texture?path=<unityTexPath>` 或 `?slot=button_bg` | 禁止只用 `Path.GetFileName(texPath)` 拒绝含 `/` 的 Unity 相对路径 |
| **3. Mod 本地磁盘截图/缓存图** (`File.ReadAllBytes(...)`、`SaveDataFolderPath/...`) | 由 Mod 扩展提供安全白名单二进制 GET 端点（如 `/api/v1/<mod>/photo?file=<safeName>`，返回原始 `image/png` + `Cache-Control`） | 仅对本地磁盘分支做文件名白名单校验，切勿波及远程 URL 分支 |
| **4. 远程公开图片 URL** (`UnityWebRequest` 下载 `http(s)://...`，如 Steam UGC 安利横幅图) | C# 校验 `Uri.Scheme` 为 `http`/`https` 后**直接透传 URL**（或做同源代理缓存），前端用 `<img src="..." referrerpolicy="no-referrer" loading="lazy">` 渲染并附错误兜底 | **严禁写 `!texPath.StartsWith("http")` 把远程图片静默置空**，否则游戏内有图的卡片在 WebUI 里会无报错凭空少图！ |

其他规则：
- **动态位图帧快照**：使用 `EventBus.PublishBinaryFrame` + `GET /api/v1/omniscreen/frame?topic=<name>`（更高频场景优先走总线推轻量坐标由 `<canvas>` 重绘）；主镜头单帧截图可低频复用 `POST /api/v1/camera/screenshot`（并发返回 `409`）。
- **禁止在 JSON / 文本 SSE 中内联大体积 Base64 图片**：`themes/*.json`、`panels.json` 与 `EventBus` 文本消息中只存 URL，严禁塞入 `data:image/png;base64,...` 大块数据。
