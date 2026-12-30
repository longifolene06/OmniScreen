# OmniScreen 更新日志 / Changelog

[返回 README / Back to README](./README.md) · [Steam 创意工坊 / Steam Workshop](https://steamcommunity.com/sharedfiles/filedetails/?id=3863599075) · [中文](#中文) · [English](#english)

---

## 中文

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
