# OmniScreen 开发规矩（给 AI 和人看）

> 本文件只管 OmniScreen 自身。通用的 RimWorld Mod 规矩（作者名、in-place 布局、外置 Git、提交格式）见全局用户规则。

## 1. app.js 冻结

- `WebUI/app.js`（7,000+ 行单闭包）**不再接收新功能**。新功能一律写成新文件 `WebUI/omni-<名字>.js`。
- 改 app.js 只允许三类：修 bug、把代码**搬出去**、为搬出去而做的小改动。
- 不在 app.js 顶层新增 `let` 状态变量；新状态放在所属的新模块里。
- 碰到下面这几个巨型函数时，只许变小不许变大（顺手抽 helper 可以，往里加分支不行）：
  `bindUiEvents`、`createPaneRecord`、`renderTreeNode`、`startFrameMoveGesture`、`startPaneDetachDragGesture`、`createFrameRecord`。
- 改 app.js 前先 grep `/* ====` 看分区索引，确认要改的代码在哪个分区、会碰哪些共享状态，再动手。

## 2. 新前端文件怎么写

- **照抄 `WebUI/dock-tree.js` 的写法**：普通 `<script>` + 自执行函数，挂到 `window.OmniXxx` 上；app.js 里通过 `const Xxx = window.OmniXxx;` 取用。
- 在 `index.html` 里按依赖顺序加 `<script src="./omni-xxx.js?v=N">`，放在 `app.js` 之前。
- **暂不使用 ES Module**：从模块导入的 `let` 是只读绑定，拆出去后 `layoutLocked = true`、`frameSeq++` 这类写回会静默失效。要用 ES Module，必须先把共享状态收口成一个可写的 store 对象。
- **文件必须平铺在 `WebUI/` 根目录，不要建子目录。** 原因：首页地址是 `/api/v1/omniscreen/ui`（结尾无 `/`），`./xxx.js` 解析为 `/api/v1/omniscreen/xxx.js`，只能命中单层的 `{file}` 兜底路由；`./js/xxx.js` 会 404。要建子目录，得先在 `OmniscreenExtension.RegisterEndpoints` 里加多层路由并重新编译 DLL。
- 文件名统一加 `omni-` 前缀，避免和 API 路由名（`panels`、`themes`、`theme`、`health`、`stream`、`bus`、`frame` 等）混淆。
- 改了任何 WebUI 文件，`index.html` 里所有 `?v=` 一起 +1。
- 新模块的纯逻辑部分要配 `DevKit/Tests/` 下的测试。

## 3. 代码习惯

- 每次拖拽、每次 iframe 加载时动态绑定的监听，必须在对应的清理路径里成对 `removeEventListener`。常驻按钮上的监听不用移除。
- 空 `catch (_) {}` 只允许包 `localStorage` 和跨域 iframe 访问。其他地方至少 `console.warn('[OmniScreen] ...')`。
- 新函数尽量控制在 150 行以内。

## 4. 改一处要同步多处的地方

**内置主题**（增删主题、改配色名或明暗）：

- **权威数据源**：`OmniScreen/themes/<id>.json` + 可选 `<id>.css`（与附属 Mod 声明式主题完全同构，由 `Source/ThemeRegistry.cs` 启动与 `/rescan` 时自动扫描加载；仅 `rimworld` 在 `Source/ThemeRegistry.cs` 保留最小应急兜底）。
- 仅在增删需要首屏零闪烁明暗兜底或子页面独立打开兜底的内置主题时，才需同步更新：

| 位置 | 内容 | 能否删除 |
| --- | --- | --- |
| `OmniScreen/themes/<id>.json` + `<id>.css` | 权威数据（tokens、swatch、名称、附加 CSS） | 权威源 |
| `WebUI/style.css` 前约 120 行 | 仅保留默认 `rimworld` 零闪烁基线与 `.ts-rimworld` | 仅默认主题必需 |
| `WebUI/index.html` 首屏内联脚本 `BUILTIN_SCHEMES` + `omniscreen_theme_css_cache` | 防首屏闪烁（首次无缓存打开 `?theme=` 时查表，刷新走缓存） | 必需的轻量兜底 |
| `WebUI/sdk/bridge.js` `THEME_SCHEMES` | 子页面单独打开时的明暗兜底 | 必需的轻量兜底 |
| `WebUI/omni-i18n.js` `theme_rimworld` | 首屏 `rimworld` 兜底卡标题（其余卡片直接读取主题 JSON 的 `name` / `nameEn`） | 仅默认主题必需 |

**WCAG 悬停对比度兜底**：C# `ThemeRegistry.EnsureHoverContrastTokens` 与 JS `WebUI/omni-theme.js` `ensureHoverContrastTokens` 两份逻辑要保持一致。

**版本号**（发版时全部改）：`About/About.xml`、`Source/Omniscreen.csproj`、`Source/OmniscreenExtension.cs`（`Version` 属性、挂载日志、health 返回值三处）、`Source/EventBus.cs`、`WebUI/sdk/bridge.js`（文件头注释 + `SDK_VERSION`）、`CHANGELOG.md`。

## 5. 提交前检查

1. 改过的 JS 逐个跑 `node --check <文件>`。
2. `node --test DevKit/Tests/` 必须全绿。
3. 改过 C#：重新编译，`Assemblies/Omniscreen.dll` 一起提交。
4. 动过窗口管理相关代码，进游戏手动过一遍：
   - [ ] 打开面板、拖动、8 向缩放
   - [ ] 拖到屏幕边缘半屏/四分屏吸附；按住 Shift 取消吸附
   - [ ] 拖到另一窗口上合并为左右/上下分屏、合并为标签页
   - [ ] 从分屏拆出为独立窗口、归位
   - [ ] 子页面顶栏/空白区拖动、Alt+左键拖动
   - [ ] 切换全局主题、单窗独立配色
   - [ ] 刷新页面后布局完整还原
   - [ ] 切换工作区预设、导出/导入

## 6. 拆分路线（按顺序，做完一步打勾）

- [x] 给 `dock-tree.js` 写 Node 单元测试（零依赖，`node --test`）
- [x] 抽出 `omni-i18n.js`（词典 + `t()` + 静态 DOM 翻译）、`omni-icons.js`（SVG 常量）
- [x] 抽出 `omni-geometry.js`（物理像素对齐 + 吸附区域计算）
- [x] 内置主题独立文件化（`OmniScreen/themes/*.json` + `*.css`，复用声明式扫描链路）并抽出 `omni-theme.js`（WCAG 对比度、动态主题注入、色板、单窗配色弹窗）
- [x] 抽出 `omni-bus.js`（SSE / SharedWorker 实时总线、健康指示灯、子窗口消息转发）
- [x] 抽出 `omni-iframe-drag.js`（同源子页面顶栏与空白区智能拖曳、分屏右上角手柄自动避让）
- [x] 抽出 `omni-persistence.js`（URL 校验、Schema v1～v5 无损迁移与序列化、多工作区预设解析）
- [ ] 后续复盘：`app.js` 已由 7,370 行缩减至约 5,000 行，剩余核心为紧密耦合的 Frame/Pane 生命周期、递归树渲染与手势引擎；若继续拆分，建议先将核心状态（`framesMap`/`frameStack`/`panesMap`/`layoutLocked`/`showSlimTitlebar`）收口为显式 store 对象后再推进。
