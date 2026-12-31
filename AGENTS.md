# OmniScreen 开发规矩

> 通用 RimWorld Mod 规矩（作者名、in-place 布局、外置 Git、提交格式）见全局规则。

## 1. app.js 约束

- 新功能优先写成新的 `WebUI/omni-*.js`；不在 `app.js` 顶层新增 `let`。

## 2. 前端模块规范

- 沿用 `WebUI/dock-tree.js` 写法：普通 `<script>` + IIFE 挂到 `window.OmniXxx`，在 `index.html` 按依赖顺序引入且放在 `app.js` 之前。
- **暂不使用 ES Module**：导入的 `let` 是只读绑定，对共享变量的写回会静默失效。
- **文件必须平铺在 `WebUI/` 根目录（禁止子目录）**，统一加 `omni-` 前缀避开 API 路由名。原因：首页 `/api/v1/omniscreen/ui` 结尾无 `/`，`./xxx.js` 只能命中单层 `{file}` 路由，`./js/xxx.js` 会 404。
- 改了任何 WebUI 文件，`index.html` 里所有 `?v=` 一起 +1。

## 3. 代码习惯

- 每次拖拽、iframe 加载时动态绑定的监听，必须在对应清理路径成对 `removeEventListener`。
- 空 `catch (_) {}` 仅允许包 `localStorage` 与跨域 iframe 访问，其余至少 `console.warn('[OmniScreen] ...')`。

## 4. 需多处同步的位置

- **内置主题**（权威源 `OmniScreen/themes/<id>.json` + 可选 `<id>.css`）：

| 位置 | 内容 |
| --- | --- |
| `OmniScreen/themes/<id>.json` + `<id>.css` | 权威数据（tokens、swatch、名称、附加 CSS） |
| `WebUI/style.css` 前约 120 行 | 默认 `rimworld` 零闪烁基线与 `.ts-rimworld` |
| `WebUI/index.html` 首屏内联脚本 | `BUILTIN_SCHEMES` + `omniscreen_theme_css_cache` 防首屏闪烁 |
| `WebUI/sdk/bridge.js` `THEME_SCHEMES` | 子页面单独打开时的明暗兜底 |
| `WebUI/omni-i18n.js` `theme_rimworld` | 首屏 `rimworld` 兜底卡标题 |

- **WCAG 悬停对比度兜底**：C# `ThemeRegistry.EnsureHoverContrastTokens` 与 JS `WebUI/omni-theme.js` `ensureHoverContrastTokens` 保持一致。
- **版本号**（发版时全改）：`About/About.xml`、`Source/Omniscreen.csproj`、`Source/OmniscreenExtension.cs`（`Version`、挂载日志、health 三处）、`Source/EventBus.cs`、`WebUI/sdk/bridge.js`（头注释 + `SDK_VERSION`）、`CHANGELOG.md`。

## 5. 提交前检查

1. 改过的 JS 逐个跑 `node --check <文件>`。
2. `node --test DevKit/Tests/` 必须全绿。
3. 改过 C#：重新编译，`Assemblies/Omniscreen.dll` 一起提交。
4. 动过窗口、拖拽、抓手相关代码，用浏览器子代理按 `DevKit/Tools/gesture-checks.md` 跑一遍。
