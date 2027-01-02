# OmniScreen 更新日志 / Changelog

[返回 README / Back to README](./README.md) · [Steam 创意工坊 / Steam Workshop](https://steamcommunity.com/sharedfiles/filedetails/?id=3863599075) · [中文](#中文) · [English](#english)

---

## 中文

### v1.5.0

- 重做顶栏为严格单行任务栏（`39px` 不再折行）：仅展示当前已打开/最小化窗口，超宽时支持滚轮横向滚动与两端淡出遮罩；同一 Mod 的多个窗口自动合并为紧凑分段胶囊（如 `RimTuber | 弹幕窗 | 动态墙`），并改用底部 2px 状态细线替代左侧圆点指示灯。
- 支持拖拽重排顶栏任务栏按钮顺序（涵盖单窗胶囊、整组分段胶囊及组内分段），顺序自动持久化并在重置布局时一并清空。
- 在窗口标签右侧新增「`+ 面板`」启动器抽屉：所有面板与分组行统一 `30px` 等高对齐单列状态圆点、超宽支持滚轮横滚，收纳全部注册面板、自定义页面入口与刷新按钮；低频的「重置布局」移至「设置」弹窗底部，右侧 5 个布局图标按钮完整保留。
- 拖窗或拆出窗格时支持**按住任意键**实时取消合并与边缘吸附（兼容 `Alt + 左键` 任意处拖窗），并同步更新 7 语种文案。
- 修复贴顶复合窗口展开四向圆盘菜单时顶部扇区被顶栏遮挡的层级问题。
- 升级 `DevKit` 协议与校验脚本：新增独立首页路由与双态 Mod 设置页连接指南规范，以及按钮单色图标配色约定。

### v1.4.0

- 接入 RimWorld 原生 `Keyed` 本地化协议：新增 `GET /api/v1/omniscreen/i18n?prefix=...&lang=...` 端点、首页 `<head>` 零闪烁 `window.__OMNI_I18N__` 注入及 `bridge.js` `OmniScreen.getTranslations()` / `OmniScreen.formatString()` SDK（完全向后兼容未适配的旧面板）。
- 将工作台 WebUI 全部 143 条界面文案迁入 RimWorld 原生 `Languages/*/Keyed/Omniscreen_WebUI.xml`，完整支持英文、简体中文、繁体中文、日语、韩语、俄语与法语 7 种语言并自动跟随游戏语言设置。
- 支持将 URL 手动 `?lang=` 语言覆盖自动透传给同源子面板 `iframe` 与「在新标签页打开」入口（不干扰跨域外链与已自带 `lang` 参数的自定义页面）。

### v1.3.2

- 将分屏窗格右上角 `≡` 操作区改为自适应四向扇形轮盘菜单（静息 `24×24px` 圆钮四向间距匀称，悬停展开 `88×88px` 圆盘，`≡` 居中，四周环布自定义 / 刷新 / 新标签页打开 / 关闭 4 个扇形按钮并带 300ms 悬停容差）；按住 `≡` 拖出圆盘外圈后才进入移窗 / 合并 / 拆出流程，轮盘配色自动跟随所属窗格的独立主题。
- 为无顶栏窗口顶部细横条的悬停按钮栏增加约 300ms 移出延迟与透明悬停容差区，并修复双击抽屉标题栏最大化偶发闪烁失效的问题。
- 将窗口按钮栏上的「重命名」与「独立配色」合并为单一「自定义」入口：弹窗顶部支持直接编辑窗口名称（回车或失焦保存），自定义页面同时提供「编辑 URL…」快捷入口；右键菜单保持不变。
- 为窗口与轮盘关闭按钮增加常态主题主色高亮（与主按钮同源，全部 7 套内置配色均满足 WCAG 4.5:1 对比度；悬停切换为危险红 `--red`），一眼可与常规操作按钮区分又不喧宾夺主。
- 精简中英文工具提示、弹窗占位符与吐司文案，去除冗长描述与底层实现术语。
- 前端架构模块化整理与内置主题外置为声明式 JSON/CSS，并补充自动化单元与手势回归测试套件。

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

## English

### v1.5.0

- Redesigned the top bar into a strict single-row taskbar (`39px`, zero wrapping): shows only open/minimized windows with mouse-wheel horizontal scrolling and edge fade masks; multi-panel mods automatically merge into compact segmented pills (e.g. `RimTuber | Chat | Feed`) with clean 2px bottom status indicators instead of status dots.
- Added pointer drag-to-reorder for taskbar buttons (standalone chips, entire segmented groups, and intra-group segments) with automatic `localStorage` persistence.
- Added a "+ Panels" launcher drawer right next to the window tabs with uniform `30px` rows, aligned left status dots, horizontal scrolling for wide groups, custom page creation, and panel refresh; moved "Reset Layout" to the Settings footer while preserving all 5 right-side layout buttons.
- Changed hold-to-float during window/pane drags from `Shift`-only to **any key** (preserving `Alt+drag` compatibility) across all 7 languages.
- Fixed radial wheel stacking order so top-snapped composite windows always render the wheel above the top toolbar.
- Updated `DevKit` docs and `verify-adaptation.mjs` with standalone UI route + dual-state ModSettings connection guide rules and monochrome button icon coloring guidelines.

### v1.4.0

- Added RimWorld native `Keyed` localization protocol: new `GET /api/v1/omniscreen/i18n?prefix=...&lang=...` endpoint, zero-flicker `window.__OMNI_I18N__` `<head>` inline injection, and `OmniScreen.getTranslations()` / `OmniScreen.formatString()` helpers in `bridge.js` (100% backward compatible with unadapted panels).
- Migrated all 143 WebUI strings into RimWorld native `Languages/*/Keyed/Omniscreen_WebUI.xml` across 7 languages (English, Simplified Chinese, Traditional Chinese, Japanese, Korean, Russian, and French), automatically following the active game language.
- Propagated explicit `?lang=` URL overrides to same-origin child panel iframes and "Open in new tab" links without modifying cross-origin URLs or child URLs that specify their own `lang` parameter.

### v1.3.2

- Replaced the split-pane top-right `≡` corner strip with an adaptive 4-sector radial wheel menu (symmetric 24×24px resting button expanding to an 88×88px disc with `≡` in the center hub surrounded by Customize, Reload, Open in New Tab, and Close wedges with ~300ms hover tolerance); dragging from `≡` only enters the window move / merge / detach flow after leaving the disc rim, and each wheel automatically follows its own pane's theme override.
- Added a ~300ms hover-leave tolerance and gapless hover cushion to the frameless top bar's drawer, and fixed double-clicking the drawer title to maximize/restore cleanly without flashing.
- Merged the window Rename and Theme buttons into a single Customize entry with inline title editing (saves on Enter/blur) and an "Edit URL..." shortcut for custom pages; the right-click context menu remains unchanged.
- Styled window and radial close buttons with each theme's primary accent at rest (meeting WCAG 4.5:1 across all 7 built-in themes) and danger `--red` on hover, standing out cleanly without clashing with the palette.
- Shortened verbose tooltips, placeholders, and toast messages across Chinese and English locales, removing implementation jargon.
- Modularized the WebUI codebase, moved built-in themes to declarative JSON/CSS files, and added automated unit and browser gesture regression tests.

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
