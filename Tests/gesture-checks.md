# OmniScreen 浏览器手势与交互回归手册（供浏览器子代理照原样执行）

本手册用于在不手动启动游戏的前提下，通过 **RimArcho 1.7 无头常驻会话** + **浏览器子代理（Playwright Locator / Mouse / Keyboard API）** 对 OmniScreen 窗口管理、抓手交互、吸附拼合、子页面拖曳、主题与持久化执行可重复的实机回归检查。

> 所有脚本片段均仅使用标准 Playwright `page.locator` / `page.mouse` / `page.keyboard` API（不依赖 `page.evaluate`），可在隔离浏览器沙箱中直接执行。

---

## 0. 前置条件

1. **启动 RimWorld 1.7 无头常驻会话并进入测试地图**（通过 `rimarcho` MCP，窗口隐藏、离线运行，不影响玩家存档）：
   ```json
   // 1) 启动常驻会话（若修改过 C# / DLL 或主题文件，先 stop 再 start）
   run_change {"tool": "test_session", "args": {"action": "start"}}
   // 轮询返回的 job_id 直至 state=done
   run_read {"tool": "job", "args": {"action": "status", "job_id": "<job_id>"}}

   // 2) 进入快速测试地图（完成后游戏停留在 Playing 暂停状态，约 7~8 秒）
   run_change {"tool": "test_run", "args": {"resident": true, "map": true}}
   run_read {"tool": "job", "args": {"action": "status", "job_id": "<job_id>"}}

   // 3) 确认游戏处于 Playing 状态且 0 报错
   run_read {"tool": "test_session", "args": {"action": "state"}}
   run_read {"tool": "test_session", "args": {"action": "errors"}}
   ```
2. **工作台地址**：`http://localhost:8767/api/v1/omniscreen/ui`（RIMAPI 默认测试端口 `8767`；若通过命令行探测 `8767` 端口，网络访问需 `BypassSandbox: true`；浏览器子代理可直接访问 `http://localhost:8767`）。
3. **测试视口**：统一使用 `1440×900` 桌面视口，避免不同屏幕宽高导致坐标偏差。
4. **全局通过红线**：全程控制台错误（console error / uncaught pageerror）= `0`，HTTP >= 400 请求 = `0`，页面无 `[OmniScreen] ...未加载` 提示；回归结束后 `rimarcho` `test_session action=errors` 的 `clusters_total` = `0`。

---

## 1. 首屏加载、健康状态灯与中英文切换

### 操作步骤
1. 打开 `http://localhost:8767/api/v1/omniscreen/ui?lang=en`，检查 `<html lang>` 与工具栏英文文案。
2. 打开 `http://localhost:8767/api/v1/omniscreen/ui?lang=zh`，等待 `#btn-health-status` 变为已连接状态并确认已注册面板（如 `RimTalk`）出现在 `#panel-strip`。
3. 点击 `#btn-reset-layout` → `#btn-confirm-reset` 归零为干净基线。

### 执行脚本
```js
await page.setViewportSize({ width: 1440, height: 900 });

await page.goto('http://localhost:8767/api/v1/omniscreen/ui?lang=en', { waitUntil: 'networkidle' });
const enLang = await page.locator('html').getAttribute('lang');
const enSettings = (await page.locator('#btn-ui-settings').textContent()).trim();
const enCustom = (await page.locator('#btn-add-custom').textContent()).trim();

await page.goto('http://localhost:8767/api/v1/omniscreen/ui?lang=zh', { waitUntil: 'networkidle' });
await page.locator('#btn-health-status.is-connected').waitFor({ timeout: 10000 });
const zhLang = await page.locator('html').getAttribute('lang');
const healthTitle = await page.locator('#btn-health-status').getAttribute('title');

await page.locator('#btn-reset-layout').click();
await page.locator('#btn-confirm-reset').click();
await page.locator('.omni-window').first().waitFor({ state: 'visible' });
```

### 判定通过
- `?lang=en`：`enLang === 'en'`，`enSettings === 'Settings'`，`enCustom === 'Custom Page'`。
- `?lang=zh`：`zhLang === 'zh-CN'`，`#btn-health-status` 含 `is-connected` 类且 `title` 包含 `Playing`。
- 所有 JS/CSS 资源 HTTP 200，0 控制台错误。

---

## 2. 打开窗口、默认层叠、抓手悬停展开 / 拖动 / 双击最大化 & 8 向缩放

### 操作步骤
1. 在干净基线（已有 1 个 `RimTalk` 窗口）上，通过 `#btn-add-custom` 新增自定义窗口 `Health Monitor`（URL `/api/v1/omniscreen/health`），核对两窗层叠偏移与物理像素坐标。
2. 在无顶栏模式下，将鼠标悬停到第 2 个窗口的 `.omni-float-pill-zone` 上，验证 `.omni-pill-drawer` 展开可见。
3. 按住 `.omni-float-pill-zone` 拖动窗口移动，验证 `boundingBox()` 坐标变化且拖动期间 `.omni-pill-drawer` 隐藏。
4. 双击 `.omni-float-pill-zone` 空白区域最大化窗口，再双击还原，验证 `.omni-window.is-maximized` 和 `.omni-window.is-pill-inside` 切换。
5. 拖动 `se` 与 `e` 缩放手柄（`.omni-resize-handle.is-se` / `.is-e`），验证宽高更新。

### 执行脚本
```js
await page.setViewportSize({ width: 1440, height: 900 });

// 打开第二个自定义窗口
await page.locator('#btn-add-custom').click();
await page.locator('#input-custom-title').fill('Health Monitor');
await page.locator('#input-custom-url').fill('/api/v1/omniscreen/health');
await page.locator('#form-custom-page button[type="submit"]').click();
await page.locator('.omni-window').nth(1).waitFor({ state: 'visible' });

const win0 = page.locator('.omni-window').nth(0);
const win1 = page.locator('.omni-window').nth(1);
const box0 = await win0.boundingBox();
const box1Before = await win1.boundingBox();

// 悬停抓手展开抽屉
const pill1 = win1.locator('.omni-float-pill-zone');
const pillBox = await pill1.boundingBox();
await page.mouse.move(pillBox.x + pillBox.width / 2, pillBox.y + pillBox.height / 2);
await win1.locator('.omni-pill-drawer').waitFor({ state: 'visible', timeout: 2000 });
const drawerVisibleOnHover = await win1.locator('.omni-pill-drawer').isVisible();

// 按住抓手拖动窗口
const dragStart = await win1.locator('.omni-pill-title').boundingBox();
await page.mouse.move(dragStart.x + dragStart.width / 2, dragStart.y + dragStart.height / 2);
await page.mouse.down();
await page.mouse.move(dragStart.x + dragStart.width / 2 + 120, dragStart.y + dragStart.height / 2 - 40, { steps: 6 });
const isDraggingClass = await page.locator('body').getAttribute('class');
await page.mouse.up();
const box1AfterDrag = await win1.boundingBox();

// 双击抽屉标题区域最大化与还原（最大化后 is-pill-inside 会下移抓手位置，需重新悬停并测量）
const pillAfter = await pill1.boundingBox();
await page.mouse.move(pillAfter.x + pillAfter.width / 2, pillAfter.y + pillAfter.height / 2);
await win1.locator('.omni-pill-drawer').waitFor({ state: 'visible', timeout: 2000 });
await win1.locator('.omni-pill-title').dblclick();
const maxClass = await win1.getAttribute('class');
const pillMax = await pill1.boundingBox();
await page.mouse.move(pillMax.x + pillMax.width / 2, pillMax.y + pillMax.height / 2);
await win1.locator('.omni-pill-drawer').waitFor({ state: 'visible', timeout: 2000 });
await win1.locator('.omni-pill-title').dblclick();
const restoredClass = await win1.getAttribute('class');

// 8 向缩放（SE 角 + E 边）
const beforeResize = await win1.boundingBox();
const se = await win1.locator('.omni-resize-handle.is-se').boundingBox();
await page.mouse.move(se.x + se.width / 2, se.y + se.height / 2);
await page.mouse.down();
await page.mouse.move(se.x - 100, se.y - 80, { steps: 6 });
await page.mouse.up();
const afterSe = await win1.boundingBox();

const eHandle = await win1.locator('.omni-resize-handle.is-e').boundingBox();
await page.mouse.move(eHandle.x + eHandle.width / 2, eHandle.y + eHandle.height / 2);
await page.mouse.down();
await page.mouse.move(eHandle.x - 60, eHandle.y, { steps: 5 });
await page.mouse.up();
const afterE = await win1.boundingBox();
```

### 判定通过
- 两个浮动窗口位置存在层叠偏移（`box1Before.x > box0.x` 且 `box1Before.y > box0.y`）。
- 悬停抓手时 `drawerVisibleOnHover === true`。
- 拖动过程中 `body` 包含 `is-dragging`，松开后 `box1AfterDrag` 相对 `box1Before` 位移约 `(+120, -40)`。
- 首次双击后 `maxClass` 同时包含 `is-maximized` 与 `is-pill-inside`；再次双击后 `is-maximized` 被移除。
- `afterSe.width < beforeResize.width` 且 `afterSe.height < beforeResize.height`；`afterE.width < afterSe.width`。

---

## 3. 屏幕边缘半屏 / 四分屏吸附 & 任意键取消吸附

### 操作步骤
1. 切换常驻标题栏（`#btn-toggle-chrome`）便于稳定抓取，拖第 2 个窗口至工作区左边缘，验证 `#omni-snap-preview` 出现且松开后左半屏吸附。
2. 拖至工作区右上角，验证右上四分屏吸附。
3. 按住任意键（如 `Space` 或 `Shift`）拖至工作区右边缘，验证 `#omni-snap-preview` 保持隐藏且松开后不吸附。

### 执行脚本
```js
await page.setViewportSize({ width: 1440, height: 900 });
await page.locator('#btn-toggle-chrome').click();
const hostBox = await page.locator('#workspace-host').boundingBox();
const win1 = page.locator('.omni-window').nth(1);

// 1) 左半屏吸附
let bar = await win1.locator('.omni-slim-titlebar').boundingBox();
await page.mouse.move(bar.x + 80, bar.y + bar.height / 2);
await page.mouse.down();
await page.mouse.move(hostBox.x + 8, hostBox.y + hostBox.height / 2, { steps: 12 });
const snapLeftPreview = await page.locator('#omni-snap-preview').isVisible();
const snapLeftBadge = (await page.locator('#omni-snap-preview-badge').textContent()).trim();
await page.mouse.up();
const leftSnappedBox = await win1.boundingBox();

// 2) 右上四分屏吸附
bar = await win1.locator('.omni-slim-titlebar').boundingBox();
await page.mouse.move(bar.x + 80, bar.y + bar.height / 2);
await page.mouse.down();
await page.mouse.move(hostBox.x + hostBox.width - 8, hostBox.y + 8, { steps: 12 });
const snapTrPreview = await page.locator('#omni-snap-preview').isVisible();
const snapTrBadge = (await page.locator('#omni-snap-preview-badge').textContent()).trim();
await page.mouse.up();
const trSnappedBox = await win1.boundingBox();

// 3) 按住任意键（Space）取消吸附
bar = await win1.locator('.omni-slim-titlebar').boundingBox();
await page.mouse.move(bar.x + 80, bar.y + bar.height / 2);
await page.mouse.down();
await page.keyboard.down('Space');
await page.mouse.move(hostBox.x + hostBox.width - 8, hostBox.y + hostBox.height / 2, { steps: 12 });
const anyKeyPreviewVisible = await page.locator('#omni-snap-preview').isVisible();
await page.mouse.up();
await page.keyboard.up('Space');
const anyKeyFloatClass = await win1.getAttribute('class');
```

### 判定通过
- 左边缘：`snapLeftPreview === true`，`snapLeftBadge` 为 `左半屏`，`Math.abs(leftSnappedBox.x - hostBox.x) <= 2`，`Math.abs(leftSnappedBox.width - Math.floor(hostBox.width / 2)) <= 2`，`Math.abs(leftSnappedBox.height - hostBox.height) <= 2`。
- 右上角：`snapTrPreview === true`，`snapTrBadge` 为 `右上四分屏`，`Math.abs(trSnappedBox.height - Math.floor(hostBox.height / 2)) <= 2`。
- 按住任意键：`anyKeyPreviewVisible === false`，`anyKeyFloatClass` 不含 `is-snapped`。

---

## 4. 窗口合并分屏、合并标签页、拆出与一键归位

### 操作步骤
1. 将第 2 个窗口拖到第 1 个窗口右侧区域（85% 宽、50% 高），验证 `#omni-dock-preview` 出现（`右拼分屏`）并合并为 1 个 `.omni-window.is-composite`（含 2 个 `.omni-pane-leaf`）。
2. 点击分屏窗格右上角 `.omni-pane-drag-handle` 拆出窗口，验证恢复为 2 个独立窗口且拆出窗口出现 `.omni-win-btn.is-dock-back`。
3. 点击 `.is-dock-back`，验证重新合并为 1 个复合分屏窗口。
4. 再次拆出，将第 2 个窗口拖到第 1 个窗口正中央（50% 宽、50% 高），验证合并为双标签页（`.omni-tab-item` 数量为 2）并可点击切换激活标签。

### 执行脚本
```js
await page.setViewportSize({ width: 1440, height: 900 });
const win0 = page.locator('.omni-window').nth(0);
const win1 = page.locator('.omni-window').nth(1);
const w0Box = await win0.boundingBox();
const bar1 = await win1.locator('.omni-slim-titlebar').boundingBox();

// 1) 右拼分屏
await page.mouse.move(bar1.x + 60, bar1.y + bar1.height / 2);
await page.mouse.down();
await page.mouse.move(w0Box.x + w0Box.width * 0.85, w0Box.y + w0Box.height * 0.5, { steps: 10 });
const dockSplitVisible = await page.locator('#omni-dock-preview').isVisible();
const dockSplitBadge = (await page.locator('#omni-dock-preview-badge').textContent()).trim();
await page.mouse.up();
const afterSplitCount = await page.locator('.omni-window').count();
const splitLeafCount = await page.locator('.omni-window.is-composite .omni-pane-leaf').count();

// 2) 点击右上角 ≡ 拆出
const cornerTools = page.locator('.omni-pane-corner-tools').nth(1);
await cornerTools.hover();
await cornerTools.locator('.omni-pane-drag-handle').click();
const afterDetachCount = await page.locator('.omni-window').count();
const dockBackBtn = page.locator('.omni-slim-actions .omni-win-btn.is-dock-back:visible').first();
const dockBackVisible = await dockBackBtn.isVisible();

// 3) 一键归位
await dockBackBtn.click();
const afterDockBackCount = await page.locator('.omni-window.is-composite').count();

// 4) 再次拆出并合并为标签页
const cornerTools2 = page.locator('.omni-pane-corner-tools').nth(1);
await cornerTools2.hover();
await cornerTools2.locator('.omni-pane-drag-handle').click();
const targetBox = await page.locator('.omni-window').nth(0).boundingBox();
const srcBar = await page.locator('.omni-window').nth(1).locator('.omni-slim-titlebar').boundingBox();
await page.mouse.move(srcBar.x + 60, srcBar.y + srcBar.height / 2);
await page.mouse.down();
await page.mouse.move(targetBox.x + targetBox.width * 0.5, targetBox.y + targetBox.height * 0.5, { steps: 14 });
const dockTabBadge = (await page.locator('#omni-dock-preview-badge').textContent()).trim();
await page.mouse.up();
const tabCount = await page.locator('.omni-tab-item').count();
await page.locator('.omni-tab-item').nth(0).click();
const firstTabSelected = await page.locator('.omni-tab-item').nth(0).getAttribute('aria-selected');
```

### 判定通过
- 右拼分屏：`dockSplitVisible === true`，`dockSplitBadge === '右拼分屏'`，`afterSplitCount === 1`，`splitLeafCount === 2`。
- 拆出与归位：`afterDetachCount === 2`，`dockBackVisible === true`，归位后 `afterDockBackCount === 1`。
- 标签页合并：`dockTabBadge === '合并为标签页'`，`tabCount === 2`，切换后 `firstTabSelected === 'true'`。

---

## 5. Alt+左键拖动、同源子页面智能拖曳与布局锁定

### 操作步骤
1. 先切回无顶栏模式（`#btn-toggle-chrome`），拆出 `RimTalk` 或直接操作包含 `RimTalk` 的窗口。
2. 测试 `Alt + 左键` 拖动窗口，确认窗口位移。
3. 测试直接拖动 `RimTalk` iframe 顶栏空白与正文空白，确认窗口位移；测试在 `RimTalk` 内交互按钮（如 `Clear Screen`）上按下拖动，确认不移动窗口。
4. 点击 `#btn-lock-layout` 锁定布局，确认 `body.is-layout-locked` 生效、抓手隐藏且拖曳被阻止；再次点击解锁。

### 执行脚本
```js
await page.setViewportSize({ width: 1440, height: 900 });
await page.locator('#btn-toggle-chrome').click();
const win = page.locator('.omni-window').first();
const beforeAlt = await win.boundingBox();

// 1) Alt + 左键拖动
await page.keyboard.down('Alt');
await page.mouse.move(beforeAlt.x + beforeAlt.width * 0.5, beforeAlt.y + beforeAlt.height * 0.6);
await page.mouse.down();
await page.mouse.move(beforeAlt.x + beforeAlt.width * 0.5 + 80, beforeAlt.y + beforeAlt.height * 0.6 + 50, { steps: 8 });
await page.mouse.up();
await page.keyboard.up('Alt');
const afterAlt = await win.boundingBox();

// 2) 同源 iframe 正文留白拖动 & 交互按钮保护
const rtFrame = win.frameLocator('iframe[src*="/api/v1/rimtalk/ui"]').first();
const rtHeader = await rtFrame.locator('header, .header, .top-bar').first().boundingBox();
const beforeBodyDrag = await win.boundingBox();
await page.mouse.move(beforeBodyDrag.x + beforeBodyDrag.width * 0.5, beforeBodyDrag.y + beforeBodyDrag.height * 0.72);
await page.mouse.down();
await page.mouse.move(beforeBodyDrag.x + beforeBodyDrag.width * 0.5 - 50, beforeBodyDrag.y + beforeBodyDrag.height * 0.72 - 30, { steps: 8 });
await page.mouse.up();
const afterBodyDrag = await win.boundingBox();

const clearBtn = await rtFrame.locator('button', { hasText: 'Clear Screen' }).boundingBox();
const beforeBtnDrag = await win.boundingBox();
if (clearBtn) {
  await page.mouse.move(clearBtn.x + clearBtn.width / 2, clearBtn.y + clearBtn.height / 2);
  await page.mouse.down();
  await page.mouse.move(clearBtn.x + clearBtn.width / 2 + 60, clearBtn.y + clearBtn.height / 2 + 40, { steps: 6 });
  await page.mouse.up();
}
const afterBtnDrag = await win.boundingBox();

// 3) 布局锁定
await page.locator('#btn-lock-layout').click();
const lockedBodyClass = await page.locator('body').getAttribute('class');
const pillVisibleWhenLocked = await win.locator('.omni-float-pill-zone').isVisible();
await page.locator('#btn-lock-layout').click();
```

### 判定通过
- `Alt + 左键`：`afterAlt.x - beforeAlt.x ≈ +80`，`afterAlt.y - beforeAlt.y ≈ +50`。
- 正文空白拖曳：`afterBodyDrag.x !== beforeBodyDrag.x || afterBodyDrag.y !== beforeBodyDrag.y`。
- 按钮保护：`afterBtnDrag.x === beforeBtnDrag.x && afterBtnDrag.y === beforeBtnDrag.y`。
- 布局锁定：`lockedBodyClass` 包含 `is-layout-locked`，`pillVisibleWhenLocked === false`。

---

## 6. 主题切换、单窗独立配色、刷新还原与工作区预设

### 操作步骤
1. 打开 `#btn-ui-settings`，确认 `#theme-grid` 渲染 7 套内置主题（`rimworld` / `discord` / `monolyn` / `cyberpunk` / `ratkin` / `milira` / `kurin`），切换 `ratkin`（浅色）再切回 `rimworld`（深色）。
2. 打开窗口设置弹窗，将窗口独立配色设为 `cyberpunk`，确认 `#chk-pane-follow-global` 自动取消勾选且子 iframe 切换为 `data-theme="cyberpunk"`。
3. 整页刷新（`page.reload()`），确认窗口结构、坐标尺寸、全局主题与单窗独立配色完整还原。
4. 切换工作区预设槽位 `0 → 1 → 0`，测试 `#btn-export-profile` 与 `#input-import-profile`，最后执行重置布局。

### 执行脚本
```js
await page.setViewportSize({ width: 1440, height: 900 });

// 1) 全局主题色板检查与切换（限定在主工作台 #ui-settings-popover.open 内，避免与子 iframe 内同名选择器冲突）
await page.locator('#btn-ui-settings').click();
const themeCards = page.locator('#ui-settings-popover.open #theme-grid .theme-card[data-theme-option]:visible');
const themeCount = await themeCards.count();
await page.locator('#ui-settings-popover.open #theme-grid .theme-card[data-theme-option="ratkin"]:visible').click();
const ratkinScheme = await page.locator('html').getAttribute('data-color-scheme');
await page.locator('#ui-settings-popover.open #theme-grid .theme-card[data-theme-option="rimworld"]:visible').click();
await page.locator('#btn-ui-settings').click();

// 2) 单窗独立配色覆盖（设为 cyberpunk）
const win = page.locator('.omni-window').first();
const pill = win.locator('.omni-float-pill-zone');
const pillBox = await pill.boundingBox();
await page.mouse.move(pillBox.x + pillBox.width / 2, pillBox.y + pillBox.height / 2);
await win.locator('.omni-pill-drawer .omni-win-btn.is-pane-settings').click();
await page.locator('#pane-settings-popover.open .theme-card[data-theme-option="cyberpunk"]').click();
const followGlobalChecked = await page.locator('#chk-pane-follow-global').isChecked();
await page.keyboard.press('Escape');

// 3) 整页刷新还原检查
const preReloadWinCount = await page.locator('.omni-window').count();
const preReloadBox = await page.locator('.omni-window').first().boundingBox();
await page.reload({ waitUntil: 'networkidle' });
await page.locator('#btn-health-status.is-connected').waitFor({ timeout: 10000 });
const postReloadWinCount = await page.locator('.omni-window').count();
const postReloadBox = await page.locator('.omni-window').first().boundingBox();

// 4) 预设槽位切换与导出入口检查
await page.locator('#btn-ui-settings').click();
await page.locator('[data-profile-slot="1"]').click();
await page.locator('[data-profile-slot="0"]').click();
const exportBtnVisible = await page.locator('#btn-export-profile').isVisible();
const importInputCount = await page.locator('#input-import-profile').count();
await page.locator('#btn-ui-settings').click();

// 5) 归位干净默认态
await page.locator('#btn-reset-layout').click();
await page.locator('#btn-confirm-reset').click();
```

### 判定通过
- `themeCount === 7`，`ratkinScheme === 'light'`，`followGlobalChecked === false`。
- 刷新前后 `postReloadWinCount === preReloadWinCount` 且 `Math.abs(postReloadBox.x - preReloadBox.x) <= 2`、`Math.abs(postReloadBox.width - preReloadBox.width) <= 2`，0 控制台错误、0 失败网络请求。
- `exportBtnVisible === true`、`importInputCount === 1`，预设槽位切换与重置布局均无报错。
