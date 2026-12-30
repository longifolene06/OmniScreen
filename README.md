# OmniScreen

![OmniScreen Preview](./About/Preview.png)

[Steam 创意工坊 / Steam Workshop](https://steamcommunity.com/sharedfiles/filedetails/?id=3863599075) · [GitHub 仓库 / Repository](https://github.com/longifolene06/OmniScreen) · [中文](#中文) · [English](#english)

---

<a id="中文"></a>

在把 [RimTalk](https://steamcommunity.com/sharedfiles/filedetails/?id=3551203752) 从游戏主屏幕踢到副屏浏览器之后，我很快意识到了下一个问题：如果以后我把小地图、殖民者状态或者别的什么 UI 也一个个挪出去，副屏上会有十几个浏览器窗口，难以管理。所以我做出了这个玩意儿，它可以把这么多窗口都装进同一个窗口里统一管理。

利用本 mod，你可以在同一个网页（或极简独立小窗）里像在 Windows 桌面上一样自由摆放、缩放、分屏和拼接多个面板。至于现在里面能装什么？好吧，目前正式接入的只有我自己做的 [OmniScreen - RimTalk](https://steamcommunity.com/sharedfiles/filedetails/?id=3834016812) ——也就是说你现在可以同时开好几个不同风格的 RimTalk 对话框。但至少架子不仅搭好了，连配色联动和给开发者准备的适配工具包也备齐了，不是吗？

## 主要功能

- **自由桌面与窗口拼接**
  默认采用无顶栏的纯净窗口（按住顶部居中小横条拖动，悬停展开按钮，也可一键切换常驻窄标题栏）。支持八向自由缩放和 Windows 风格贴边半屏/四分屏吸附；窗口之间还能互相拖拽分屏、合并标签、折叠收起、单独拆出或一键「归位」。

- **多套配色与单窗独立主题**
  内置 7 套深浅主题（默认 RimWorld 原生配色），按来源 Mod 分组展示；如果安装了 UI 换肤 Mod，会自动提取游戏里的当前皮肤配色。切换配色可实时同步给支持的子窗口，也可以给单个窗口单独指定配色或切回「跟随全局」。

- **布局预设、锁定与平板适配**
  提供布局锁定开关（防止误拖误缩放）、3 组可改名的工作区预设（支持导入/导出）、顶栏连接状态灯（断线可点击重连），并会自动适配触屏与平板设备。

- **自定义页面与极简独立小窗**
  除了自动加载已接入的 Mod 面板外，点击顶栏「自定义页面」即可手动添加任意同源页面。支持一键弹出无地址栏的「独立小窗」，以及在局域网平板/副屏上打开。

## 如何使用

1. 点击游戏主界面底部栏（菜单键左侧）的 **OmniScreen** 快捷按钮 ➔ **打开本地网页**（也可在 **选项 ➔ Mod 设置 ➔ OmniScreen** 中打开，或隐藏底部栏按钮）。
2. 如需在手机、平板或另一台设备上查看，请先在 RIMAPI（或 OmniScreen - RimTalk）设置中开启局域网访问（监听 `0.0.0.0`），随后通过 OmniScreen 设置页列出的局域网地址打开即可。

## Q&A

**我想要 xxx 窗口！**
你可以选择去「策动」对应 Mod 的作者，或者自己写一个**独立的伴生/桥接 Mod** 来接入（只读取对方的数据并挂载 OmniScreen 面板，**不要修改或搬运原 Mod 的代码与资源重发**；如果是开源项目，也可以直接提 PR）。我们把适配说明和校验脚本都打包进了 `DevKit/`，配合 AI 编程工具从零搭一个伴生 Mod 其实没那么难（详情见下方「致开发者」）。

**支持 1.6 吗？**
我猜它可以。

**存档兼容性？**
中途添加和移除不会有任何风险，它只是一个纯前端工作台与路由外壳，完全不会往 `.rws` 存档里写任何数据。当然，你最好总是在改动 mod 列表的时候做好备份。

*注：这一 mod 的制作大量使用了生成式 AI。*

## 致开发者

OmniScreen 已与所有下游 Mod 100% 解耦（包名 `Longifolene.Omniscreen`）。如果你想把自己的 WebUI 面板或主题接入进来，最省事的方法是直接交给 AI：

- **直接交给 AI 适配（推荐，可直接跳过下方细节）**
  本 Mod 目录下的 `DevKit/` 附带了完整工具包。把 [`DevKit/Docs/AI_ADAPTATION_PROMPT.md`](./DevKit/Docs/AI_ADAPTATION_PROMPT.md) 交给你的 AI 编程工具，它会自动对照 [`DevKit/Docs/INTEGRATION_GUIDE.md`](./DevKit/Docs/INTEGRATION_GUIDE.md) 完成面板/主题接入，并调用 `DevKit/Tools/verify-adaptation.mjs` 进行自动校验。适配第三方 Mod 时请务必做成独立的伴生/桥接 Mod（只依赖原 Mod，不打包其代码与贴图）。

- **零代码声明式接入**
  在你的 Mod 根目录下新建 `OmniScreen/` 文件夹，放入 `panels.json`（可选 `groupId` / `defaultDock` 声明多窗口默认拼接关系）、`themes/*.json`、`themes/*.css` 或 `adapters/*.css`，OmniScreen 会自动扫描发现并通过白名单路由托管静态资源。也支持用户通过 `Config/panels.json` 手动热配置。

- **前端 SDK 与共享事件总线**
  子页面引入 `/api/v1/omniscreen/sdk/bridge.js` 后，即可通过 `window.OmniScreen` 接入主题实时同步、动态样式注入、拼接/可见性状态通知与统一 SSE 多路复用总线（内置 SharedWorker 长连接共享与二进制帧推送，规避浏览器连接数上限）；脱离 OmniScreen 独立打开时会自动静默降级。

- **C# 接口与路由**
  如需代码注册，可调用 `Omniscreen.PanelRegistry`、`Omniscreen.ThemeRegistry` 与 `Omniscreen.EventBus`（主入口路由为 `/api/v1/omniscreen/ui`，面板表为 `/api/v1/omniscreen/panels`）。

## 支持语言

简体中文 / 繁體中文 / English / 日本語 / 한국어 / Français / Русский

## 已接入的 Mod

- [OmniScreen - RimTalk](https://steamcommunity.com/sharedfiles/filedetails/?id=3834016812)

## 更新日志

### v1.3.1

- 改进窗口移动交互：支持直接拖动子面板顶栏空白与正文非文字留白移窗（自动保护按钮、画布、滚动条与划词复制），支持双击顶栏最大化/还原，以及任意处 `Alt + 左键` 强制拖窗。
- 将无顶栏悬浮控制条外置到窗顶上方，不再遮挡子面板顶栏（最大化或贴顶时自动内翻防裁切）。
- 拖拽合并或贴边吸附时新增「按住 `Shift` 取消合并/吸附」实时快捷键与预览徽章提示，方便将窗口自由叠放在其他窗口上方。
- 分屏窗格右上角 `≡` 拖出手柄自动在子面板顶栏首行右侧预留空间并垂直居中对齐，避免与面板自带右侧按钮撞车（拆离或合并标签页后无痕复原）。
- 撕离合并标签页或拖动分屏 `≡` 拆出窗口时新增半透明跟随窗口虚影与精准落点预览，并优化快速划动与跨 `iframe` 焦点下的拖拽稳定性。

### v1.3.0

- 新增窗口间分屏与标签页磁吸拼接：支持折叠收起、单独拆出、一键「归位」以及多关联窗口联动打开。
- 新增单窗口独立配色设置与「跟随全局」开关。
- 新增游戏底部栏（菜单键左侧）OmniScreen 快捷入口，可在设置中隐藏。
- 优化主题按钮质感与悬停文字可读性，并彻底移除了早期对 RimTalk 的硬编码适配（[OmniScreen - RimTalk](https://steamcommunity.com/sharedfiles/filedetails/?id=3834016812) v1.3.0 已同步迁移至标准协议）。

### v1.2.0

- 支持自动发现其他 Mod 的面板与主题包，支持实机游戏皮肤实时采样与子页面主题注入。
- 内置配色扩充至 7 套，并按来源 Mod 图标分组展示。
- 新增布局锁定、3 组可导入/导出的工作区预设、顶栏连接状态灯与触屏/平板适配。
- 新增共享事件总线、前端接入 SDK 与 `DevKit/` 适配工具包；更新正式版封面与图标，并修复部分缓存与数据显示问题。

### v1.1.0

- 重做了纯原生多窗口引擎：修复了高分屏悬浮窗文字发虚与点击下层窗口置顶的问题，支持 Windows 风格大屏贴边吸附与自由缩放。
- 增加了更多配色，支持内外窗口配色实时联动。
- 支持右键或双击修改窗口名称，支持编辑自定义页面 URL。

---

<a id="english"></a>

After kicking [RimTalk](https://steamcommunity.com/sharedfiles/filedetails/?id=3551203752) off my main game screen and into a browser on my second monitor, I quickly realized the next problem: if I start moving minimaps, colonist status bars, or whatever else out one by one, my second monitor is going to end up with a dozen separate browser windows that are a pain to manage. So I put this thing together to pack all of those windows into one place and manage them together.

With this mod, you can freely arrange, resize, split, and dock multiple panels inside a single web page (or a minimal chromeless popout window) just like on a Windows desktop. What can you put inside it right now? Well, at the moment its only official resident is my own [OmniScreen - RimTalk](https://steamcommunity.com/sharedfiles/filedetails/?id=3834016812)—meaning you can open several RimTalk dialogue panels in different styles at once. Still, the framework, live theme sync, and adaptation toolkit for developers are all in place now, right?

## Main Features

- **Free Desktop & Window Docking**
  Clean frameless windows by default (drag via the subtle top-center bar, hover for buttons, or toggle persistent slim titlebars with one click). Supports 8-way resizing and Windows-style half- or quarter-screen edge snapping. Windows can also be dragged together to split, merge into tabs, collapse aside, detach, or snap back to where they belong with one click.

- **Multiple Color Palettes & Per-Window Themes**
  Includes 7 built-in dark and light palettes (RimWorld native by default), grouped by source mod. If a UI reskin mod is installed, OmniScreen automatically extracts your current in-game skin colors. Switching palettes updates supported child windows in real time, and you can also override a single window's palette or switch it back to Follow Global.

- **Layout Presets, Lock & Tablet Support**
  Includes a layout lock toggle to prevent accidental drags or resizes, 3 renameable workspace presets with import/export, a top-bar connection status dot (click to reconnect if disconnected), and automatic adaptation for touchscreens and tablets.

- **Custom Pages & Minimal Popout**
  Besides auto-loading supported mod panels, click "Custom Page" on the top bar to manually add any same-origin page. Also supports popping out a minimal address-bar-free window with one click, as well as opening on tablets or second monitors over LAN.

## How to Use

1. Click the **OmniScreen** button on the bottom main bar (left of Menu) ➔ **Open Local WebUI** (you can also open it via **Options ➔ Mod Settings ➔ OmniScreen**, or hide the bottom-bar button there).
2. To view on a phone, tablet, or another device over Wi-Fi, enable LAN listening (`0.0.0.0`) in RIMAPI (or OmniScreen - RimTalk) settings first, then open the LAN URL listed in OmniScreen's settings page.

## Q&A

**I want a window for xxx!**
You can try nudging that mod's author—or build a **standalone companion/bridge mod** (read its data and mount an OmniScreen panel without modifying or re-uploading the original mod's code or assets; if it's open-source, you can also open a PR). We bundled the adaptation guide and verification script into `DevKit/`; paired with an AI coding tool, creating a companion mod is far easier than it sounds (see "For Developers" below).

**Does it work on 1.6?**
I guess it should.

**Save compatibility?**
Adding or removing it mid-save is completely risk-free, as it is purely a frontend workspace and routing shell that writes nothing to your `.rws` save file. Of course, you should always back up your saves when changing your mod list.

*Note: Generative AI was extensively used in the creation of this mod.*

## For Developers

OmniScreen is 100% decoupled from downstream mods (packageId: `Longifolene.Omniscreen`). If you want to bring your own WebUI panel or theme into it, the easiest route is to hand it straight to AI:

- **Let AI handle the adaptation (recommended — feel free to skip the details below)**
  The mod ships a complete `DevKit/` folder. Hand [`DevKit/Docs/AI_ADAPTATION_PROMPT.md`](./DevKit/Docs/AI_ADAPTATION_PROMPT.md) to your AI coding tool; it will follow [`DevKit/Docs/INTEGRATION_GUIDE.md`](./DevKit/Docs/INTEGRATION_GUIDE.md) to wire up panels or themes and run `DevKit/Tools/verify-adaptation.mjs` for automated checks. When adapting third-party mods, always build a standalone companion/bridge mod rather than bundling the original mod's code or assets.

- **Zero-code declarative integration**
  Create an `OmniScreen/` folder at your mod root and drop in `panels.json` (optional `groupId` / `defaultDock` for multi-window default docking), `themes/*.json`, `themes/*.css`, or `adapters/*.css`. OmniScreen discovers them automatically and serves static assets via an allowlisted route. Users can also hot-configure entries manually in `Config/panels.json`.

- **Frontend SDK & shared event bus**
  Include `/api/v1/omniscreen/sdk/bridge.js` in your page to access `window.OmniScreen` for live theme sync, dynamic style injection, dock/visibility state notifications, and a unified multiplexed SSE bus (with SharedWorker connection sharing and binary frame pushes to stay under browser connection limits). When opened standalone outside OmniScreen, it degrades silently.

- **C# API & routes**
  For code-based registration, use `Omniscreen.PanelRegistry`, `Omniscreen.ThemeRegistry`, and `Omniscreen.EventBus` (workspace entry: `/api/v1/omniscreen/ui`; panel registry: `/api/v1/omniscreen/panels`).

## Languages

English / 简体中文 / 繁體中文 / 日本語 / 한국어 / Français / Русский

## Compatible Mods

- [OmniScreen - RimTalk](https://steamcommunity.com/sharedfiles/filedetails/?id=3834016812)

## Changelog

### v1.3.1

- Improved window dragging: drag any panel's header blank space or body whitespace to move windows (while preserving buttons, canvas controls, scrollbars, and text selection), double-click panel headers to maximize/restore, or `Alt + Left-Click` anywhere to drag unconditionally.
- Moved the frameless hover control bar above the window's top border so it no longer covers child panel headers (auto-flips inside when maximized or flush against the top edge).
- Added real-time `Shift`-to-float suppression with inline hints on dock and edge-snap preview badges, making it easy to stack floating windows on top of others without merging.
- Automatically reserves right-side header space and vertically centers the split-pane `≡` detach handle against the header's first row to prevent button overlap (cleanly restored when detached or tabbed).
- Added a translucent follow-cursor ghost window showing exact landing placement when tearing off tabs or detaching split panes, along with fast-swipe and cross-iframe keyboard focus fixes.

### v1.3.0

- Added window-to-window split and magnetic tab docking, with collapsing, detaching, one-click dock-back, and linked multi-window launching.
- Added per-window theme overrides with a Follow Global toggle.
- Added an OmniScreen quick-access button on the bottom main bar (left of Menu), toggleable in Mod Settings.
- Improved themed button styling and hover text readability, and retired all legacy RimTalk hardcodes ([OmniScreen - RimTalk](https://steamcommunity.com/sharedfiles/filedetails/?id=3834016812) v1.3.0 has migrated to the standard protocol).

### v1.2.0

- Added automatic discovery for third-party panel and theme packs, live in-game skin sampling, and child-window theme injection.
- Expanded built-in palettes to 7, grouped by source mod icon.
- Added layout lock, 3 exportable/importable workspace presets, top-bar connection status dot, and touch/tablet adaptation.
- Added the shared event bus, frontend SDK, and `DevKit/` adaptation toolkit; updated formal Preview/ModIcon assets and fixed caching and data display issues.

### v1.1.0

- Rebuilt the native zero-dependency window engine: fixed high-DPI text blurriness and click-to-focus z-ordering, with Windows-style edge snapping and free resizing.
- Added more color palettes, with real-time theme sync between the workspace and embedded panels.
- Added right-click / double-click window renaming and custom page URL editing.

---

## 开发者与贡献 / Contributing & Developer Docs

欢迎反馈 Bug、提出功能建议或分享你接入的新面板/主题！你可以随时前往 [GitHub Issues](https://github.com/longifolene06/OmniScreen/issues) 反馈问题，也欢迎 Fork 本仓库后提交 Pull Request（适配第三方 Mod 时请保持独立伴生/桥接 Mod 的形式，不要提交原 Mod 的源码或资源）。

Bug reports, feature ideas, and new panel/theme integrations are always welcome! Feel free to open an [Issue on GitHub](https://github.com/longifolene06/OmniScreen/issues), or Fork the repository and submit a Pull Request (when integrating third-party mods, please keep them as standalone companion/bridge mods without bundling original code or assets).

- [开发者接入指南 / Integration Guide](./DevKit/Docs/INTEGRATION_GUIDE.md)
- [跨 Mod 契约与路线图 / API Contract & Roadmap](./DevKit/Docs/API_CONTRACT_AND_ROADMAP.md)
- [AI 辅助适配提示词 / AI Adaptation Prompt](./DevKit/Docs/AI_ADAPTATION_PROMPT.md)
