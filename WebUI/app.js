/**
 * OmniScreen — 纯原生零依赖多窗口工作台引擎 (v4 Zero-Dependency Native Window Manager)
 *
 * 架构特点：
 * 1. 零第三方库依赖、零构建打包：单层纯净 <section class="omni-window"> 承载 <iframe>，无任何 3D transform / will-change / 圆角遮罩合成层污染，4K 高分屏下 100% 保持原生 RGB ClearType 亚像素文字锐度。
 * 2. 物理像素网格对齐：所有窗口坐标与宽高按 window.devicePixelRatio 自动对齐整数物理像素，彻底消除高 DPI 半像素发虚。
 * 3. 真 Windows 桌面交互：
 *    - 默认无顶栏纯净窗口 + 顶部居中 58x4px 灵动悬浮抓手（按住直接拖动，悬停展开 ↻ / ↗ / — / □ / ×，双击最大化/还原；亦可在顶栏一键切换 26px 经典窄标题栏）；
 *    - 8 向外置宽热区缩放（四边 9px、四角 18px，绝不遮挡子页面内部滚动条）；
 *    - 拖到大屏幕四边/四角浮现磨砂半透明预览框吸附为大屏半屏/四分屏，拖离边缘按鼠标横向比例自动缩回原浮动尺寸；
 *    - 同源 iframe 捕获期一键零延迟穿透置顶 + 跨域非焦点窗口点击捕手；
 *    - 扁平可读 JSON 持久化到 localStorage（自动平滑迁移旧版存档，损坏数据自动容错回退空工作台）。
 */
(function () {
  'use strict';

  const STORAGE_KEY = 'omniscreen.workspace.v1';
  const PROFILES_KEY = 'omniscreen.profiles.v1';
  const OMNI_THEME_KEY = 'omniscreen_theme';
  const OMNI_THEME_SCHEME_KEY = 'omniscreen_theme_scheme';
  const OMNI_SYNC_CHILD_KEY = 'omniscreen_sync_child_theme';
  const DEFAULT_THEME_ID = 'rimworld';
  const BUILTIN_THEME_META = {
    rimworld: 'dark',
    discord: 'dark',
    monolyn: 'dark',
    cyberpunk: 'dark',
    ratkin: 'light',
    milira: 'light',
    kurin: 'dark'
  };
  const THEME_META = Object.assign({}, BUILTIN_THEME_META);
  const PROFILE_SLOT_COUNT = 3;

  const SCHEMA_VERSION = 5;
  const DockTree = window.OmniDockTree;
  const SAVE_DEBOUNCE_MS = 120;
  const MIN_WINDOW_WIDTH = 160;
  const MIN_WINDOW_HEIGHT = 100;
  const BASE_WINDOW_Z = 100;

  const EDGE_TRIGGER_PX = 24;
  const CORNER_TRIGGER_PX = 72;
  const PREVIEW_INSET_PX = 6;

  const RESIZE_DIRECTIONS = ['n', 's', 'e', 'w', 'nw', 'ne', 'sw', 'se'];

  /* ==========================================================================
     中 / 英自适应国际化词典 (根据浏览器语言或 ?lang=en|zh 自动匹配)
     ========================================================================== */
  const I18N = {
    zh: {
      brandTip: 'OmniScreen 多窗口拼接工作台',
      loadingPanels: '正在加载面板...',
      refreshRegistryTip: '重新拉取已注册面板列表 (/api/v1/omniscreen/panels)',
      arrangeCascadeTip: '自由层叠窗口',
      arrangeVerticalTip: '上下半屏平铺',
      arrangeHorizontalTip: '左右半屏平铺',
      chromeOnTip: '当前：常驻极简窗口顶栏（点击切换回无顶栏纯净窗口）',
      chromeOffTip: '当前：无顶栏纯净窗口 + 顶部悬浮抓手（点击可开启常驻窗口顶栏）',
      chromeOnToast: '已开启常驻极简窗口顶栏',
      chromeOffToast: '已切换为无顶栏纯净窗口（顶部居中细条可按住拖动或悬停操作）',
      addCustomBtn: '自定义页面',
      addCustomTip: '手动输入标题和 URL 添加自定义窗口',
      resetLayoutBtn: '重置布局',
      resetLayoutTip: '清除本地布局缓存并恢复默认窗口',
      settingsBtn: '设置',
      settingsBtnTip: '切换窗口形态、配色风格与联动设置',
      uiSettingsTitle: '界面显示调节',
      resetUiPrefsBtn: '恢复游戏默认',
      chromeCardFramelessTip: '无顶栏纯净窗口（顶部悬浮抓手）',
      chromeCardTitlebarTip: '常驻极简窗口顶栏',
      theme_rimworld: 'RimWorld 配色',
      theme_discord: 'Discord 配色',
      theme_monolyn: '莫诺林',
      theme_cyberpunk: '赛博朋克',
      theme_ratkin: '鼠族暖焙',
      theme_milira: '米莉拉圣殿',
      theme_kurin: '魅狐朱漆',
      syncChildThemeLabel: '联动内嵌子页面配色',
      syncChildThemeTip: '切换配色时自动同步给所有支持 OmniScreen 协议的同源子窗口',
      resetUiPrefsDoneToast: '已恢复默认 RimWorld 界面外观',
      healthConnectingTip: '正在连接 RIMAPI 事件总线...',
      healthConnectedTip: 'RIMAPI 已连接 · 游戏状态: {0}（点击同步面板与主题）',
      healthDisconnectedTip: 'RIMAPI 连接断开 — 点击重连并同步',
      lockLayoutOffTip: '锁定窗口布局（防止误拖或缩放）',
      lockLayoutOnTip: '窗口布局已锁定（点击解锁）',
      lockLayoutOnToast: '已锁定窗口布局',
      lockLayoutOffToast: '已解锁窗口布局',
      ctxStyleInjectOn: '注入主题样式 ✓',
      ctxStyleInjectOff: '注入主题样式',
      ctxStyleInjectHint: '关闭后保护小地图/图表等自定义画布不被换肤',
      profileDefault0: '日常',
      profileDefault1: '战斗',
      profileDefault2: '副屏',
      profileSwitchedToast: '已切换到预设：{0}',
      profileRenamePrompt: '重命名工作区预设：',
      exportProfileBtn: '导出',
      exportProfileTip: '导出当前工作区预设为 JSON',
      importProfileBtn: '导入',
      importProfileTip: '从 JSON 文件导入工作区预设',
      importProfileOkToast: '已导入工作区预设',
      importProfileErrToast: '导入失败：无效的预设 JSON 文件',
      popoutBtn: '独立小窗 ↗',
      popoutBtnTip: '弹出无地址栏/无书签栏的极简悬浮工作台小窗',
      customModalTitle: '添加自定义窗口',
      editCustomModalTitle: '编辑自定义窗口',
      customNameLabel: '窗口名称',
      customNamePlaceholder: '例如：殖民地监控 / 交易面板（留空则按 URL 生成）',
      customUrlLabel: '页面 URL',
      customUrlPlaceholder: '支持相对路径（如 /api/v1/mymod/ui）或完整 http(s):// 地址',
      cancelBtn: '取消',
      addAndOpenBtn: '添加并打开',
      saveChangesBtn: '保存修改',
      resetModalTitle: '重置工作台布局',
      resetModalDesc: '此操作将清除浏览器缓存的窗口位置、尺寸与手动添加的自定义页面，并恢复为默认窗口布局。',
      confirmResetBtn: '确认重置',
      errInvalidUrl: '请输入有效的页面 URL。',
      errEmptyUrl: '页面 URL 不能为空。',
      errBlockedScheme: '出于安全限制，不支持 javascript: 或 data: 协议。',
      defaultCustomTitle: '自定义窗口',
      noWindowsToArrange: '当前没有打开的窗口可排布',
      pillDragTip: '按住拖动窗口（也可拖面板顶栏/空白区，Alt+左键任意处可拖，按住 Shift 仅叠放不合并；双击最大化）',
      winReloadTip: '刷新此窗口',
      winSettingsTip: '独立配色与外观设置',
      paneFollowGlobalLabel: '跟随全局',
      paneFollowGlobalTip: '开启时跟随 OmniScreen 全局配色；取消勾选或点击上方色板可为当前窗口单独配色',
      paneThemeAppliedToast: '已为「{0}」应用独立配色',
      paneThemeResetToast: '「{0}」已恢复跟随全局配色',
      ctxPaneSettings: '独立配色与外观...',
      winExternalTip: '在独立浏览器标签页打开',
      winMinimizeTip: '最小化到顶部工具栏',
      winMaximizeTip: '最大化窗口',
      winRestoreTip: '还原窗口尺寸',
      winCloseTip: '关闭窗口',
      wmTitle: 'OmniScreen 多窗口工作台',
      wmSubtitle:
        '点击顶部或下方按钮打开纯净窗口。拖动窗口顶栏空白、正文留白或顶上悬浮条即可移动（Alt + 左键任意处可拖，按住 Shift 仅叠放不合并），拖到大屏四边可半屏吸附，拖拽四边与四角可自由缩放。',
      wmSubtitleTouch:
        '点击顶部或下方按钮打开窗口。拖动窗口顶部标题栏移动，拖到屏幕四边半屏吸附，拖到其他窗口上拼合分屏或标签页（触发合并/吸附时原地停住即可画圈取消并自由叠放），拖拽四角热区可自由缩放。',
      wmOpenPrefix: '打开 ',
      emptyPanelsHint: '暂无已注册面板（可点击右侧“自定义页面”手动添加）',
      customBadge: '自定义',
      removeCustomTip: '移除此自定义页面',
      chipRestoreMinimized: '窗口已最小化，点击恢复: ',
      chipFocusOpen: '点击置顶窗口（右键可重命名）: ',
      chipOpenNew: '点击打开窗口（右键可重命名）: ',
      ctxRename: '重命名窗口',
      ctxEditCustom: '编辑名称与 URL...',
      ctxResetName: '恢复默认名称',
      ctxRestoreWin: '恢复显示窗口',
      ctxRemoveCustom: '删除此自定义页面',
      dockLeft: '左拼分屏',
      dockRight: '右拼分屏',
      dockTop: '上拼分屏',
      dockBottom: '下拼分屏',
      dockTab: '合并为标签页',
      dockShiftHint: '按住 Shift 取消合并',
      snapShiftHint: '按住 Shift 取消吸附',
      dockTouchHoldHint: '原地停住取消合并',
      snapTouchHoldHint: '原地停住取消吸附',
      touchHoldDockLabel: '取消合并',
      touchHoldSnapLabel: '取消吸附',
      touchHoldCanceledDockLabel: '已取消合并 · 自由叠放',
      touchHoldCanceledSnapLabel: '已取消吸附 · 自由叠放',
      snapLeft: '左半屏',
      snapRight: '右半屏',
      snapTop: '上半屏',
      snapBottom: '下半屏',
      snapTopLeft: '左上四分屏',
      snapTopRight: '右上四分屏',
      snapBottomLeft: '左下四分屏',
      snapBottomRight: '右下四分屏',
      paneDetachTip: '按住拖出为独立窗口，或点击直接拆出',
      detachGhostHint: '松开拆出为独立窗口',
      paneDockBackTip: '归位：重新拼回 {0}',
      paneCollapseTip: '折叠此窗格',
      paneExpandTip: '展开此窗格',
      ctxDetachPane: '拆出为独立窗口',
      ctxDockBack: '归位到 {0}',
      ctxDockRightWith: '右拼到 {0}',
      ctxMergeTabWith: '合并为标签页到 {0}',
      paneDockedToast: '已拼合窗口',
      paneDetachedToast: '已拆出为独立窗口',
      paneDockedBackToast: '已归位',
      renamedToast: '窗口名称已更新',
      syncedPanelsToast: '已同步注册面板列表（共 {0} 项）',
      fetchPanelsFailedToast: '拉取面板列表失败，请确认 RIMAPI 服务正在运行',
      corruptedFallbackToast: '本地布局缓存损坏或版本不兼容，已安全回退至默认空工作台',
      resetDoneToast: '已重置并恢复默认纯净窗口布局',
      popupBlockedToast: '浏览器拦截了弹窗，请在地址栏允许此站点的弹出式窗口',
      dormantTitle: '已在独立极简小窗中打开',
      dormantSubtitle: '为避免重复建立 SSE / 实时数据流连接，当前浏览器标签页已自动休眠（可直接关闭此标签页）。',
      dormantResumeBtn: '在此标签页恢复工作台'
    },
    en: {
      brandTip: 'OmniScreen Multi-Window Workspace',
      loadingPanels: 'Loading panels...',
      refreshRegistryTip: 'Refresh registered panels (/api/v1/omniscreen/panels)',
      arrangeCascadeTip: 'Cascade floating windows',
      arrangeVerticalTip: 'Tile top & bottom halves',
      arrangeHorizontalTip: 'Tile left & right halves',
      chromeOnTip: 'Current: Slim titlebar visible (Click to switch to frameless mode)',
      chromeOffTip: 'Current: Frameless window + top hover pill (Click to show persistent titlebar)',
      chromeOnToast: 'Persistent slim window titlebar enabled',
      chromeOffToast: 'Switched to frameless windows (drag or hover the top-center bar)',
      addCustomBtn: 'Custom Page',
      addCustomTip: 'Add a custom window by title and URL',
      resetLayoutBtn: 'Reset Layout',
      resetLayoutTip: 'Clear cached layout and restore default workspace',
      settingsBtn: 'Settings',
      settingsBtnTip: 'Switch window style, color palette & sync settings',
      uiSettingsTitle: 'Display Settings',
      resetUiPrefsBtn: 'Reset to Default',
      chromeCardFramelessTip: 'Frameless Window (Top Hover Bar)',
      chromeCardTitlebarTip: 'Persistent Slim Window Titlebar',
      theme_rimworld: 'RimWorld Palette',
      theme_discord: 'Discord Palette',
      theme_monolyn: 'Monolyn',
      theme_cyberpunk: 'Cyberpunk HUD',
      theme_ratkin: 'Ratkin Hearth',
      theme_milira: 'Milira Sanctuary',
      theme_kurin: 'Kurin Lacquer',
      syncChildThemeLabel: 'Sync Embedded Panel Theme',
      syncChildThemeTip: 'Automatically sync color palette with embedded same-origin panels',
      resetUiPrefsDoneToast: 'Restored default RimWorld appearance',
      healthConnectingTip: 'Connecting to RIMAPI event bus...',
      healthConnectedTip: 'RIMAPI connected · State: {0} (click to sync)',
      healthDisconnectedTip: 'RIMAPI disconnected — click to reconnect',
      lockLayoutOffTip: 'Lock window layout (prevent accidental drag/resize)',
      lockLayoutOnTip: 'Window layout locked (click to unlock)',
      lockLayoutOnToast: 'Window layout locked',
      lockLayoutOffToast: 'Window layout unlocked',
      ctxStyleInjectOn: 'Inject Theme CSS ✓',
      ctxStyleInjectOff: 'Inject Theme CSS',
      ctxStyleInjectHint: 'Disable to preserve custom canvas/minimap visuals',
      profileDefault0: 'Daily',
      profileDefault1: 'Combat',
      profileDefault2: 'Side',
      profileSwitchedToast: 'Switched to preset: {0}',
      profileRenamePrompt: 'Rename workspace preset:',
      exportProfileBtn: 'Export',
      exportProfileTip: 'Export current workspace preset as JSON',
      importProfileBtn: 'Import',
      importProfileTip: 'Import workspace preset from JSON file',
      importProfileOkToast: 'Workspace preset imported',
      importProfileErrToast: 'Import failed: invalid preset JSON file',
      popoutBtn: 'Popout ↗',
      popoutBtnTip: 'Open workspace in a minimal chromeless popup window',
      customModalTitle: 'Add Custom Window',
      editCustomModalTitle: 'Edit Custom Window',
      customNameLabel: 'Window Title',
      customNamePlaceholder: 'e.g. Colony Monitor / Trade Panel (optional)',
      customUrlLabel: 'Page URL',
      customUrlPlaceholder: 'Relative path (e.g. /api/v1/mymod/ui) or full http(s):// URL',
      cancelBtn: 'Cancel',
      addAndOpenBtn: 'Add & Open',
      saveChangesBtn: 'Save Changes',
      resetModalTitle: 'Reset Workspace Layout',
      resetModalDesc: 'This will clear cached window positions, sizes, and custom pages, restoring the default layout.',
      confirmResetBtn: 'Confirm Reset',
      errInvalidUrl: 'Please enter a valid page URL.',
      errEmptyUrl: 'Page URL cannot be empty.',
      errBlockedScheme: 'javascript: and data: URLs are blocked for security.',
      defaultCustomTitle: 'Custom Window',
      noWindowsToArrange: 'No open windows to arrange',
      pillDragTip: 'Drag to move window (or drag panel header/blank area; Alt+drag anywhere; hold Shift to float without docking; double-click to maximize)',
      winReloadTip: 'Reload this window',
      winSettingsTip: 'Window theme & appearance',
      paneFollowGlobalLabel: 'Follow Global',
      paneFollowGlobalTip: 'Follow OmniScreen global palette; uncheck or pick a swatch above for an independent window theme',
      paneThemeAppliedToast: 'Applied custom theme to "{0}"',
      paneThemeResetToast: '"{0}" now follows global theme',
      ctxPaneSettings: 'Window Theme & Appearance...',
      winExternalTip: 'Open in a standalone browser tab',
      winMinimizeTip: 'Minimize to top toolbar',
      winMaximizeTip: 'Maximize window',
      winRestoreTip: 'Restore window size',
      winCloseTip: 'Close window',
      wmTitle: 'OmniScreen Workspace',
      wmSubtitle:
        'Click a panel button above or below to open a frameless window. Drag any panel header, blank area, or the top bar to move (Alt+drag anywhere, hold Shift to float without docking); drag screen edges to snap or borders to resize.',
      wmSubtitleTouch:
        'Tap a panel button above or below to open a window. Drag the window titlebar to move, drag to screen edges to snap or onto another window to dock (hold still while dragging to cancel docking and float freely), and drag corners to resize.',
      wmOpenPrefix: 'Open ',
      emptyPanelsHint: 'No registered panels found (use "Custom Page" on the right to add one)',
      customBadge: 'Custom',
      removeCustomTip: 'Remove custom page',
      chipRestoreMinimized: 'Minimized — click to restore: ',
      chipFocusOpen: 'Click to bring to front (Right-click to rename): ',
      chipOpenNew: 'Click to open window (Right-click to rename): ',
      ctxRename: 'Rename Window',
      ctxEditCustom: 'Edit Title & URL...',
      ctxResetName: 'Restore Default Name',
      ctxRestoreWin: 'Restore Window',
      ctxRemoveCustom: 'Delete Custom Page',
      dockLeft: 'Dock Left',
      dockRight: 'Dock Right',
      dockTop: 'Dock Top',
      dockBottom: 'Dock Bottom',
      dockTab: 'Merge as Tab',
      dockShiftHint: 'Hold Shift to float',
      snapShiftHint: 'Hold Shift to float',
      dockTouchHoldHint: 'Hold still to float',
      snapTouchHoldHint: 'Hold still to float',
      touchHoldDockLabel: 'Cancel dock',
      touchHoldSnapLabel: 'Cancel snap',
      touchHoldCanceledDockLabel: 'Dock canceled · Floating',
      touchHoldCanceledSnapLabel: 'Snap canceled · Floating',
      snapLeft: 'Left Half',
      snapRight: 'Right Half',
      snapTop: 'Top Half',
      snapBottom: 'Bottom Half',
      snapTopLeft: 'Top-Left Quarter',
      snapTopRight: 'Top-Right Quarter',
      snapBottomLeft: 'Bottom-Left Quarter',
      snapBottomRight: 'Bottom-Right Quarter',
      paneDetachTip: 'Drag out as separate window, or click to detach',
      detachGhostHint: 'Drop to detach window',
      paneDockBackTip: 'Dock back into {0}',
      paneCollapseTip: 'Collapse pane',
      paneExpandTip: 'Expand pane',
      ctxDetachPane: 'Detach as Separate Window',
      ctxDockBack: 'Dock Back into {0}',
      ctxDockRightWith: 'Dock Right of {0}',
      ctxMergeTabWith: 'Merge as Tab into {0}',
      paneDockedToast: 'Windows docked',
      paneDetachedToast: 'Detached into separate window',
      paneDockedBackToast: 'Docked back',
      renamedToast: 'Window renamed',
      syncedPanelsToast: 'Synced panel registry ({0} panels)',
      fetchPanelsFailedToast: 'Failed to fetch panel list — verify RIMAPI server is running',
      corruptedFallbackToast: 'Cached layout was corrupted or incompatible; safely reset to empty workspace',
      resetDoneToast: 'Workspace reset to default layout',
      popupBlockedToast: 'Popup blocked by browser — please allow popups for this site',
      dormantTitle: 'Opened in Standalone Popout Window',
      dormantSubtitle: 'This browser tab is now suspended to prevent duplicate SSE / live stream connections. You may safely close this tab.',
      dormantResumeBtn: 'Resume Workspace in This Tab'
    }
  };

  function detectActiveLocale() {
    try {
      const q = new URLSearchParams(window.location.search).get('lang');
      if (q) {
        return q.toLowerCase().startsWith('zh') ? 'zh' : 'en';
      }
    } catch (_) {}
    const navLang =
      (navigator.languages && navigator.languages[0]) ||
      navigator.language ||
      'en';
    return String(navLang).toLowerCase().startsWith('zh') ? 'zh' : 'en';
  }

  const ACTIVE_LOCALE = detectActiveLocale();

  function t(key, arg0) {
    const dict = I18N[ACTIVE_LOCALE] || I18N.en;
    let str = dict[key] != null ? dict[key] : I18N.en[key] || key;
    if (arg0 !== undefined) {
      str = str.replace('{0}', String(arg0));
    }
    return str;
  }

  function isCoarsePointerDevice() {
    try {
      return Boolean(
        window.matchMedia &&
          window.matchMedia('(hover: none), (pointer: coarse)').matches
      );
    } catch (_) {
      return false;
    }
  }

  function applyStaticDomTranslations() {
    document.documentElement.lang = ACTIVE_LOCALE === 'zh' ? 'zh-CN' : 'en';
    const isCoarse = isCoarsePointerDevice();
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      const key = el.getAttribute('data-i18n');
      if (key === 'wmSubtitle' && isCoarse) {
        el.textContent = t('wmSubtitleTouch');
      } else {
        el.textContent = t(key);
      }
    });
    document.querySelectorAll('[data-i18n-title]').forEach(function (el) {
      const translated = t(el.getAttribute('data-i18n-title'));
      el.title = translated;
      if (el.matches && el.matches('.layout-card, .theme-card')) {
        el.setAttribute('aria-label', translated);
      }
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(function (el) {
      el.placeholder = t(el.getAttribute('data-i18n-placeholder'));
    });
  }

  const SVG_REFRESH =
    '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
    '<path d="M13.3 8a5.3 5.3 0 1 1-1.36-3.56" stroke="currentColor" stroke-width="1.45" stroke-linecap="round"/>' +
    '<path d="M13.3 2.6v2.5h-2.5" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';

  const SVG_CLOSE =
    '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
    '<path d="M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>' +
    '</svg>';

  const SVG_MINIMIZE =
    '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
    '<path d="M3.5 8.5h9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>' +
    '</svg>';

  const SVG_EXTERNAL =
    '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
    '<path d="M9.5 2.8h3.7v3.7M13 3L7.4 8.6M12.2 9.2v3.3a.9.9 0 0 1-.9.9H3.5a.9.9 0 0 1-.9-.9V4.7a.9.9 0 0 1 .9-.9h3.3" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';

  const SVG_MAXIMIZE =
    '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
    '<rect x="3" y="3" width="10" height="10" rx="1.2" stroke="currentColor" stroke-width="1.35"/>' +
    '</svg>';

  const SVG_RESTORE =
    '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
    '<rect x="2.8" y="5" width="8.2" height="8.2" rx="1" stroke="currentColor" stroke-width="1.3"/>' +
    '<path d="M5.4 5V3.6c0-.45.35-.8.8-.8h6c.45 0 .8.35.8.8v6c0 .45-.35.8-.8.8H11" stroke="currentColor" stroke-width="1.3"/>' +
    '</svg>';

  const SVG_PLUS =
    '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
    '<path d="M8 3.2v9.6M3.2 8h9.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' +
    '</svg>';

  const SVG_EDIT =
    '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
    '<path d="M11.4 2.6a1.4 1.4 0 0 1 2 2L5.6 12.4l-2.8.7.7-2.8 7.9-7.7Z" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';

  const SVG_SETTINGS =
    '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
    '<circle cx="8" cy="8" r="2.2" stroke="currentColor" stroke-width="1.35"/>' +
    '<path d="M8 2v1.5M8 12.5V14M2 8h1.5M12.5 8H14M3.75 3.75l1.06 1.06M11.19 11.19l1.06 1.06M12.25 3.75l-1.06 1.06M4.81 11.19l-1.06 1.06" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/>' +
    '</svg>';

  const SVG_DETACH =
    '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
    '<path d="M3 4.5h10M3 8h10M3 11.5h10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>' +
    '</svg>';

  const SVG_DOCK_BACK =
    '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
    '<rect x="2.2" y="2.8" width="11.6" height="10.4" rx="1.2" stroke="currentColor" stroke-width="1.3"/>' +
    '<path d="M7.5 3v10" stroke="currentColor" stroke-width="1.2" opacity="0.65"/>' +
    '<path d="M11.8 8H8.8M10.4 6.3 8.6 8l1.8 1.7" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';

  const SVG_CHEVRON_LEFT =
    '<svg viewBox="0 0 12 12" fill="none" aria-hidden="true">' +
    '<path d="M7.5 2.5 4 6l3.5 3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';

  const SVG_CHEVRON_RIGHT =
    '<svg viewBox="0 0 12 12" fill="none" aria-hidden="true">' +
    '<path d="M4.5 2.5 8 6l-3.5 3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';

  const SVG_CHEVRON_UP =
    '<svg viewBox="0 0 12 12" fill="none" aria-hidden="true">' +
    '<path d="M2.5 7.5 6 4l3.5 3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';

  const SVG_CHEVRON_DOWN =
    '<svg viewBox="0 0 12 12" fill="none" aria-hidden="true">' +
    '<path d="M2.5 4.5 6 8l3.5-3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';

  /* ==========================================================================
     核心运行时状态
     ========================================================================== */
  let registeredPanels = [];
  let hasFetchedPanelCatalog = false;
  let customPanels = [];
  let titleOverrides = {};
  let editingPanelItem = null;
  let lastChipClickId = null;
  let lastChipClickTime = 0;
  let showSlimTitlebar = false;
  let layoutLocked = false;
  let currentThemeId =
    document.documentElement.getAttribute('data-theme') || DEFAULT_THEME_ID;
  if (!THEME_META[currentThemeId] && !/^[a-z0-9_-]{1,64}$/.test(currentThemeId)) {
    currentThemeId = DEFAULT_THEME_ID;
  }
  let syncChildTheme = true;
  try {
    syncChildTheme = window.localStorage.getItem(OMNI_SYNC_CHILD_KEY) !== '0';
  } catch (_) {}
  const externalThemesMap = new Map(); // themeId -> ThemeManifest
  let adaptersMap = {}; // panelId -> css string
  let activeProfileSlot = 0;
  let profileSlots = null;
  let lastProgramState = 'unknown';
  let lastSaveKey = '';
  let busStatus = 'connecting';
  let busWorker = null;
  let busPort = null;
  let busEventSource = null;
  let busReconnectTimer = null;
  const childBusSubs = new Map(); // winId -> Set<topic>
  let isBootstrapping = true;
  let isDormantAfterPopout = false;
  let saveTimerId = null;
  let pendingSave = false;
  let toastTimerId = null;
  let floatCascadeIndex = 0;

  // frameId -> FrameRecord（桌面顶级浮动/吸附窗口容器，内部可承载单窗格、分屏或标签页树）
  const framesMap = new Map();
  // 从底到顶排列的 Frame Z 轴栈（栈尾即最顶层焦点窗口）
  const frameStack = [];
  // panelId -> PaneRecord（所有当前打开的面板实体，含独立、分屏、标签页）
  const panesMap = new Map();
  let frameSeq = 1;

  // 全局防 iframe 吞鼠标事件护盾
  const dragShieldReasons = new Set();
  function beginGlobalDragShield(reason, cursorName) {
    dragShieldReasons.add(reason || 'drag');
    document.body.classList.add('is-dragging');
    if (cursorName) {
      document.body.style.cursor = cursorName;
    }
  }
  function endGlobalDragShield(reason) {
    if (reason) {
      dragShieldReasons.delete(reason);
    } else {
      dragShieldReasons.clear();
    }
    if (dragShieldReasons.size === 0) {
      document.body.classList.remove('is-dragging');
      document.body.style.cursor = '';
    }
  }

  // DOM 引用
  const headerEl = document.getElementById('omni-header');
  const hostEl = document.getElementById('workspace-host');
  const stageEl = document.getElementById('omni-window-stage');
  const emptyDesktopEl = document.getElementById('omni-desktop-empty');
  const wmActionsEl = document.getElementById('omni-wm-actions');
  const snapPreviewEl = document.getElementById('omni-snap-preview');
  const snapPreviewBadgeEl = document.getElementById('omni-snap-preview-badge');
  const snapPreviewHintEl = document.getElementById('omni-snap-preview-hint');
  const dockPreviewEl = document.getElementById('omni-dock-preview');
  const dockPreviewBadgeEl = document.getElementById('omni-dock-preview-badge');
  const dockPreviewHintEl = document.getElementById('omni-dock-preview-hint');
  const detachGhostEl = document.getElementById('omni-detach-ghost');
  const detachGhostTitleEl = document.getElementById('omni-detach-ghost-title');
  const detachGhostBadgeEl = document.getElementById('omni-detach-ghost-badge');
  const touchHoldRingEl = document.getElementById('omni-touch-hold-ring');
  const touchHoldProgressEl = document.getElementById('omni-touch-hold-progress');
  const touchHoldLabelEl = document.getElementById('omni-touch-hold-label');

  const panelStripEl = document.getElementById('panel-strip');
  const btnHealthStatus = document.getElementById('btn-health-status');
  const btnRefreshRegistry = document.getElementById('btn-refresh-registry');
  const btnArrangeCascade = document.getElementById('btn-arrange-cascade');
  const btnArrangeVertical = document.getElementById('btn-arrange-vertical');
  const btnArrangeHorizontal = document.getElementById('btn-arrange-horizontal');
  const btnToggleChrome = document.getElementById('btn-toggle-chrome');
  const btnLockLayout = document.getElementById('btn-lock-layout');
  const btnAddCustom = document.getElementById('btn-add-custom');
  const btnResetLayout = document.getElementById('btn-reset-layout');
  const btnUiSettings = document.getElementById('btn-ui-settings');
  const btnPopoutWindow = document.getElementById('btn-popout-window');

  const uiSettingsPopover = document.getElementById('ui-settings-popover');
  const paneSettingsPopover = document.getElementById('pane-settings-popover');
  const paneSettingsTitleEl = document.getElementById('pane-settings-title');
  const paneThemeGroupsEl = document.getElementById('pane-theme-groups');
  const chkPaneFollowGlobal = document.getElementById('chk-pane-follow-global');
  let activePaneSettingsTarget = null; // { kind: 'pane'|'frame', id: string, anchorEl: HTMLElement|null, hostZoneEl: HTMLElement|null }
  const themeGroupsEl = document.getElementById('theme-groups');
  const themeGridEl = document.getElementById('theme-grid');
  const themeExtDividerEl = document.getElementById('theme-ext-divider');
  const themeExtGroupsEl = document.getElementById('theme-ext-groups');
  const omniBuiltinModIconEl = document.getElementById('omni-builtin-mod-icon');
  const btnResetUiPrefs = document.getElementById('btn-reset-ui-prefs');
  const chkSyncChildTheme = document.getElementById('chk-sync-child-theme');
  const profileSlotsEl = document.getElementById('omni-profile-slots');
  const btnExportProfile = document.getElementById('btn-export-profile');
  const btnImportProfile = document.getElementById('btn-import-profile');
  const inputImportProfile = document.getElementById('input-import-profile');

  const modalCustom = document.getElementById('modal-custom-page');
  const modalCustomTitleEl = document.getElementById('modal-custom-title');
  const btnCloseCustomModal = document.getElementById('btn-close-custom-modal');
  const btnCancelCustom = document.getElementById('btn-cancel-custom');
  const formCustomPage = document.getElementById('form-custom-page');
  const btnSubmitCustom = formCustomPage
    ? formCustomPage.querySelector('button[type="submit"]')
    : null;
  const inputCustomTitle = document.getElementById('input-custom-title');
  const inputCustomUrl = document.getElementById('input-custom-url');
  const customUrlErrorEl = document.getElementById('custom-url-error');

  const modalReset = document.getElementById('modal-reset-confirm');
  const btnCancelReset = document.getElementById('btn-cancel-reset');
  const btnConfirmReset = document.getElementById('btn-confirm-reset');
  const contextMenuEl = document.getElementById('omni-context-menu');
  const toastEl = document.getElementById('omni-toast');

  function resolveApiBaseUrl() {
    const pathname = window.location.pathname || '';
    const marker = '/api/v1/omniscreen';
    const idx = pathname.toLowerCase().indexOf(marker);
    if (idx >= 0) {
      return pathname.slice(0, idx + marker.length);
    }
    return '/api/v1/omniscreen';
  }

  function resolvePanelsApiUrl() {
    return resolveApiBaseUrl() + '/panels';
  }

  function normalizeAndValidateUrl(rawUrl) {
    if (typeof rawUrl !== 'string') {
      return { ok: false, error: t('errInvalidUrl') };
    }
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      return { ok: false, error: t('errEmptyUrl') };
    }

    const lower = trimmed.toLowerCase();
    if (
      lower.startsWith('javascript:') ||
      lower.startsWith('vbscript:') ||
      lower.startsWith('data:')
    ) {
      return { ok: false, error: t('errBlockedScheme') };
    }

    if (
      lower.startsWith('http://') ||
      lower.startsWith('https://') ||
      trimmed.startsWith('/') ||
      trimmed.startsWith('./') ||
      trimmed.startsWith('../')
    ) {
      return { ok: true, url: trimmed };
    }

    if (/^[a-z0-9.-]+:\d+(\/|$)/i.test(trimmed)) {
      return { ok: true, url: 'http://' + trimmed };
    }

    return { ok: true, url: '/' + trimmed };
  }

  function inferTitleFromUrl(url) {
    try {
      const cleaned = url.split('?')[0].split('#')[0].replace(/\/+$/, '');
      const parts = cleaned.split('/').filter(Boolean);
      if (parts.length >= 2 && parts[parts.length - 1].toLowerCase() === 'ui') {
        return parts[parts.length - 2];
      }
      if (parts.length > 0) {
        return parts[parts.length - 1];
      }
    } catch (_) {}
    return t('defaultCustomTitle');
  }

  function showToast(message, durationMs) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.hidden = false;
    if (toastTimerId) {
      clearTimeout(toastTimerId);
    }
    toastTimerId = setTimeout(function () {
      toastEl.hidden = true;
    }, durationMs || 2600);
  }

  function triggerSpinFeedback(btn) {
    if (!btn) return;
    btn.classList.remove('is-spinning');
    void btn.offsetWidth;
    btn.classList.add('is-spinning');
    setTimeout(function () {
      btn.classList.remove('is-spinning');
    }, 520);
  }

  function applyChromeModeUI() {
    document.body.classList.toggle('show-window-titlebar', showSlimTitlebar);
    if (btnToggleChrome) {
      btnToggleChrome.classList.toggle('is-active', showSlimTitlebar);
      btnToggleChrome.title = showSlimTitlebar ? t('chromeOnTip') : t('chromeOffTip');
    }
    const activeOpt = showSlimTitlebar ? 'titlebar' : 'frameless';
    document.querySelectorAll('.layout-card[data-chrome-option]').forEach(function (card) {
      const isMatch = card.getAttribute('data-chrome-option') === activeOpt;
      card.classList.toggle('active', isMatch);
      card.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
    });
  }

  function applyLayoutLockUI() {
    document.body.classList.toggle('is-layout-locked', Boolean(layoutLocked));
    if (btnLockLayout) {
      btnLockLayout.classList.toggle('is-active', Boolean(layoutLocked));
      btnLockLayout.setAttribute('aria-pressed', layoutLocked ? 'true' : 'false');
      btnLockLayout.title = layoutLocked ? t('lockLayoutOnTip') : t('lockLayoutOffTip');
    }
    panesMap.forEach(function (pane) {
      try {
        const cw = pane && pane.iframe && pane.iframe.contentWindow;
        if (cw && cw.document && cw.document.documentElement) {
          if (layoutLocked) {
            cw.document.documentElement.setAttribute('data-omni-layout-locked', 'true');
          } else {
            cw.document.documentElement.removeAttribute('data-omni-layout-locked');
          }
        }
      } catch (_) {}
    });
  }

  function updateHealthIndicator(state, detail) {
    busStatus = state;
    if (!btnHealthStatus) return;
    btnHealthStatus.classList.remove('is-connected', 'is-connecting', 'is-disconnected');
    if (state === 'connected') {
      btnHealthStatus.classList.add('is-connected');
      btnHealthStatus.title = t('healthConnectedTip', detail || lastProgramState || 'Ready');
    } else if (state === 'connecting') {
      btnHealthStatus.classList.add('is-connecting');
      btnHealthStatus.title = t('healthConnectingTip');
    } else {
      btnHealthStatus.classList.add('is-disconnected');
      btnHealthStatus.title = t('healthDisconnectedTip');
    }
  }

  function syncThemeCardsUI() {
    if (!themeGroupsEl) return;
    themeGroupsEl.querySelectorAll('.theme-card[data-theme-option]').forEach(function (card) {
      const isMatch = card.getAttribute('data-theme-option') === currentThemeId;
      card.classList.toggle('active', isMatch);
      card.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
    });
    themeGroupsEl.querySelectorAll('.theme-mod-group').forEach(function (grp) {
      grp.classList.toggle('has-active', Boolean(grp.querySelector('.theme-card.active')));
    });
  }

  function hydrateBuiltinModIcon() {
    if (!omniBuiltinModIconEl || omniBuiltinModIconEl.dataset.modIconHydrated === '1') return;
    omniBuiltinModIconEl.dataset.modIconHydrated = '1';
    const iconUrl = resolveApiBaseUrl() + '/mod-icon?packageId=Longifolene.Omniscreen';
    const probe = new Image();
    probe.onload = function () {
      if (omniBuiltinModIconEl) {
        omniBuiltinModIconEl.src = iconUrl;
      }
    };
    probe.src = iconUrl;
  }

  function createThemeSwatchCard(manifest) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'theme-card';
    btn.setAttribute('data-theme-option', manifest.id);
    btn.setAttribute('data-theme-external', '1');
    const label =
      ACTIVE_LOCALE === 'zh'
        ? manifest.name || manifest.nameEn || manifest.id
        : manifest.nameEn || manifest.name || manifest.id;
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.setAttribute('aria-pressed', manifest.id === currentThemeId ? 'true' : 'false');

    const bar = document.createElement('div');
    bar.className = 'theme-swatch-bar';
    const sw = manifest.swatch || {};
    if (sw.bg) bar.style.background = sw.bg;
    if (sw.border) bar.style.borderColor = sw.border;
    bar.style.borderRadius = sw.btnRadius || '2px';

    const dotsWrap = document.createElement('span');
    dotsWrap.className = 'ts-dots';
    const dotColors = Array.isArray(sw.dots) && sw.dots.length > 0
      ? sw.dots
      : ['#e6e6e6', '#7b6036'];
    dotColors.slice(0, 4).forEach(function (colorVal) {
      const d = document.createElement('span');
      d.className = 'ts-dot';
      d.style.background = String(colorVal);
      dotsWrap.appendChild(d);
    });

    const miniBtn = document.createElement('span');
    miniBtn.className = 'ts-btn';
    if (sw.btnImageUrl) {
      miniBtn.classList.add('has-image');
      if (sw.btnBg) miniBtn.style.backgroundColor = String(sw.btnBg);
      miniBtn.style.backgroundImage = 'url("' + String(sw.btnImageUrl).replace(/"/g, '%22') + '")';
    } else {
      if (sw.btnBg) miniBtn.style.background = String(sw.btnBg);
      if (sw.btnBorder) miniBtn.style.borderColor = String(sw.btnBorder);
    }
    if (sw.btnRadius) miniBtn.style.borderRadius = String(sw.btnRadius);
    if (sw.btnClipPath) miniBtn.style.clipPath = String(sw.btnClipPath);

    bar.appendChild(dotsWrap);
    bar.appendChild(miniBtn);
    btn.appendChild(bar);

    const check = document.createElement('span');
    check.className = 'theme-card-check';
    check.setAttribute('aria-hidden', 'true');
    check.innerHTML =
      '<svg width="9" height="9" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="2 6 5 9 10 3"/></svg>';
    btn.appendChild(check);

    btn.addEventListener('click', function () {
      applyTheme(manifest.id, true, false);
    });

    return btn;
  }

  function createModGroupHeader(label, iconUrl) {
    const header = document.createElement('div');
    header.className = 'theme-mod-header';
    header.title = label;

    if (iconUrl) {
      const iconBox = document.createElement('span');
      iconBox.className = 'theme-mod-icon';
      iconBox.setAttribute('aria-hidden', 'true');

      const img = document.createElement('img');
      img.src = iconUrl;
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.addEventListener(
        'error',
        function () {
          iconBox.remove();
        },
        { once: true }
      );
      iconBox.appendChild(img);
      header.appendChild(iconBox);
    }

    const nameEl = document.createElement('span');
    nameEl.className = 'theme-mod-name';
    nameEl.textContent = label;
    header.appendChild(nameEl);

    return header;
  }

  function buildTokensCssDeclarations(tokens) {
    if (!tokens || typeof tokens !== 'object') return '';
    const lines = [];
    Object.keys(tokens).forEach(function (k) {
      const key = String(k).trim();
      const val = String(tokens[k]).trim();
      if (/^--[a-zA-Z0-9_-]+$/.test(key) && val && val.indexOf(';') < 0 && val.indexOf('}') < 0) {
        lines.push('  ' + key + ': ' + val + ';');
      }
    });
    return lines.join('\n');
  }

  function rebuildDynamicThemeDefsStyle() {
    const id = 'omni-dynamic-theme-defs';
    let styleEl = document.getElementById(id);
    const chunks = [];
    externalThemesMap.forEach(function (manifest) {
      if (!manifest || !manifest.id || BUILTIN_THEME_META[manifest.id]) return;
      const safeId = String(manifest.id).replace(/[^a-zA-Z0-9_-]/g, '');
      if (!safeId) return;
      const decls = buildTokensCssDeclarations(manifest.tokens);
      if (decls) {
        chunks.push('[data-theme="' + safeId + '"] {\n' + decls + '\n}');
      }
      if (manifest.extraCss && typeof manifest.extraCss === 'string') {
        chunks.push(manifest.extraCss);
      }
    });
    if (chunks.length === 0) {
      if (styleEl) styleEl.remove();
      return;
    }
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = id;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = chunks.join('\n\n');
  }

  function syncExtThemesScrollState() {
    if (!themeExtGroupsEl || themeExtGroupsEl.hidden) return;
    const isScrollable = themeExtGroupsEl.scrollHeight > themeExtGroupsEl.clientHeight + 1;
    themeExtGroupsEl.classList.toggle('is-scrollable', isScrollable);
  }

  function renderExternalThemeCards() {
    hydrateBuiltinModIcon();
    if (!themeExtGroupsEl) return;
    themeExtGroupsEl.textContent = '';

    const grouped = new Map(); // groupKey -> { key, label, iconUrl, themes: [] }
    externalThemesMap.forEach(function (manifest) {
      if (!manifest || !manifest.id || BUILTIN_THEME_META[manifest.id]) return;

      const isLive = manifest.id === 'ingame-live';
      const rawSource = String(manifest.sourceMod || '').trim();
      const groupKey = isLive
        ? '__ingame_live__'
        : (rawSource ? rawSource.toLowerCase() : '__external_' + manifest.id);

      let entry = grouped.get(groupKey);
      if (!entry) {
        const label = isLive
          ? (ACTIVE_LOCALE === 'zh' ? '实机 UI 皮肤' : 'In-Game UI Skin')
          : (manifest.sourceModName || rawSource || manifest.name || manifest.id);
        const iconUrl =
          typeof manifest.sourceModIconUrl === 'string'
            ? manifest.sourceModIconUrl.trim()
            : '';
        entry = {
          key: isLive ? 'ingame-live' : (rawSource || manifest.id),
          label: label,
          iconUrl: iconUrl,
          themes: []
        };
        grouped.set(groupKey, entry);
      }
      entry.themes.push(manifest);
    });

    const hasExternal = grouped.size > 0;
    if (themeExtDividerEl) themeExtDividerEl.hidden = !hasExternal;
    themeExtGroupsEl.hidden = !hasExternal;

    if (hasExternal) {
      const frag = document.createDocumentFragment();
      grouped.forEach(function (group) {
        const groupEl = document.createElement('div');
        groupEl.className = 'theme-mod-group';
        groupEl.setAttribute('data-mod-group', group.key);

        groupEl.appendChild(createModGroupHeader(group.label, group.iconUrl));

        const gridEl = document.createElement('div');
        gridEl.className = 'theme-grid';
        gridEl.setAttribute('role', 'group');
        gridEl.setAttribute('aria-label', group.label);

        group.themes.forEach(function (manifest) {
          gridEl.appendChild(createThemeSwatchCard(manifest));
        });

        groupEl.appendChild(gridEl);
        frag.appendChild(groupEl);
      });
      themeExtGroupsEl.appendChild(frag);
    }

    syncThemeCardsUI();
    window.requestAnimationFrame(syncExtThemesScrollState);
    if (paneSettingsPopover && paneSettingsPopover.classList.contains('open') && activePaneSettingsTarget) {
      rebuildPaneSettingsPaletteClone();
      syncPaneSettingsPopoverUI();
    }
  }

  function getActiveThemeManifest() {
    if (externalThemesMap.has(currentThemeId)) {
      return externalThemesMap.get(currentThemeId);
    }
    return null;
  }

  const BUILTIN_EXTRA_CSS_FALLBACK = {
    rimworld:
      '[data-theme="rimworld"] :is([data-omni-btn="normal"], [data-omni-btn-auto="normal"]) {\n' +
      '  background: #6a512e !important;\n' +
      '  border-style: solid !important;\n' +
      '  border-width: 2px !important;\n' +
      '  border-top-color: #7d6133 !important;\n' +
      '  border-right-color: #7d6133 !important;\n' +
      '  border-bottom-color: #4f3d21 !important;\n' +
      '  border-left-color: #4e3c21 !important;\n' +
      '  border-radius: 0 !important;\n' +
      '  box-shadow: 0 0 0 1px #010101 !important;\n' +
      '  color: #f2eee6 !important;\n' +
      '  font-weight: 400;\n' +
      '}\n' +
      '[data-theme="rimworld"] :is([data-omni-btn="normal"], [data-omni-btn-auto="normal"]):hover:not(:disabled) {\n' +
      '  background: #7a5e36 !important;\n' +
      '  border-top-color: #92723e !important;\n' +
      '  border-right-color: #92723e !important;\n' +
      '  border-bottom-color: #5c4625 !important;\n' +
      '  border-left-color: #5b4525 !important;\n' +
      '  color: #fff8e6 !important;\n' +
      '}\n' +
      '[data-theme="rimworld"] :is([data-omni-btn="normal"], [data-omni-btn-auto="normal"]):active:not(:disabled) {\n' +
      '  background: #5f4828 !important;\n' +
      '  border-top-color: #4f3d21 !important;\n' +
      '  border-right-color: #4f3d21 !important;\n' +
      '  border-bottom-color: #7d6133 !important;\n' +
      '  border-left-color: #7d6133 !important;\n' +
      '  transform: none !important;\n' +
      '}\n' +
      '[data-theme="rimworld"] :is([data-omni-btn="primary"], [data-omni-btn-auto="primary"]) {\n' +
      '  background: #846537 !important;\n' +
      '  border-style: solid !important;\n' +
      '  border-width: 2px !important;\n' +
      '  border-top-color: #a17d45 !important;\n' +
      '  border-right-color: #a17d45 !important;\n' +
      '  border-bottom-color: #594322 !important;\n' +
      '  border-left-color: #584221 !important;\n' +
      '  border-radius: 0 !important;\n' +
      '  box-shadow: 0 0 0 1px #010101 !important;\n' +
      '  color: #fff8e6 !important;\n' +
      '}\n' +
      '[data-theme="rimworld"] :is([data-omni-btn="primary"], [data-omni-btn-auto="primary"]):hover:not(:disabled) {\n' +
      '  background: #967340 !important;\n' +
      '  border-top-color: #b38c4e !important;\n' +
      '  border-right-color: #b38c4e !important;\n' +
      '  border-bottom-color: #664d27 !important;\n' +
      '  border-left-color: #654c26 !important;\n' +
      '  color: #ffffff !important;\n' +
      '}\n' +
      '[data-theme="rimworld"] :is([data-omni-btn="primary"], [data-omni-btn-auto="primary"]):active:not(:disabled) {\n' +
      '  background: #6e542e !important;\n' +
      '  border-top-color: #594322 !important;\n' +
      '  border-right-color: #594322 !important;\n' +
      '  border-bottom-color: #a17d45 !important;\n' +
      '  border-left-color: #a17d45 !important;\n' +
      '  transform: none !important;\n' +
      '}',
    monolyn:
      '[data-theme="monolyn"] :is([data-omni-btn="normal"], [data-omni-btn-auto="normal"]):hover:not(:disabled) {\n' +
      '  background-color: var(--btn-bg-hover, #ffffff) !important;\n' +
      '  border-color: var(--btn-border-hover, #ffffff) !important;\n' +
      '  color: var(--btn-text-hover, #050507) !important;\n' +
      '}\n' +
      '[data-theme="monolyn"] :is([data-omni-btn="primary"], [data-omni-btn-auto="primary"]) {\n' +
      '  background-color: var(--btn-primary-bg, #ffffff) !important;\n' +
      '  border-color: var(--btn-primary-border, #ffffff) !important;\n' +
      '  color: var(--btn-primary-text, #050507) !important;\n' +
      '}\n' +
      '[data-theme="monolyn"] :is([data-omni-btn="primary"], [data-omni-btn-auto="primary"]):hover:not(:disabled) {\n' +
      '  background-color: var(--btn-primary-bg-hover, #dfe3ea) !important;\n' +
      '  border-color: var(--btn-primary-border, #ffffff) !important;\n' +
      '  color: var(--btn-primary-text-hover, #050507) !important;\n' +
      '}',
    cyberpunk:
      '[data-theme="cyberpunk"] :is([data-omni-btn="primary"], [data-omni-btn-auto="primary"]) {\n' +
      '  border-radius: 0 !important;\n' +
      '  clip-path: polygon(0 0, calc(100% - 6px) 0, 100% 6px, 100% 100%, 6px 100%, 0 calc(100% - 6px));\n' +
      '}'
  };

  function parseSimpleColorRgb(raw) {
    if (typeof raw !== 'string') return null;
    const s = raw.trim().toLowerCase();
    let m = s.match(/^#([0-9a-f]{3})$/);
    if (m) {
      const h = m[1];
      return { r: parseInt(h[0] + h[0], 16), g: parseInt(h[1] + h[1], 16), b: parseInt(h[2] + h[2], 16) };
    }
    m = s.match(/^#([0-9a-f]{6})$/);
    if (m) {
      const h = m[1];
      return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
    }
    m = s.match(/^rgb\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*\)$/);
    if (m) {
      return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]) };
    }
    return null;
  }

  function relLum(rgb) {
    const lin = [rgb.r, rgb.g, rgb.b].map(function (v) {
      const c = Math.max(0, Math.min(255, v)) / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  }

  function ensureHoverContrastTokensJs(rawTokens) {
    if (!rawTokens || typeof rawTokens !== 'object') return rawTokens;
    const tokens = Object.assign({}, rawTokens);
    function fixPair(bgKey, baseTextKey, hoverTextKey) {
      const bgRgb = parseSimpleColorRgb(tokens[bgKey]);
      if (!bgRgb) return;
      const bgLum = relLum(bgRgb);
      const candidate = tokens[hoverTextKey] || tokens[baseTextKey] || '';
      const fgRgb = parseSimpleColorRgb(candidate);
      if (fgRgb) {
        const fgLum = relLum(fgRgb);
        const ratio = (Math.max(bgLum, fgLum) + 0.05) / (Math.min(bgLum, fgLum) + 0.05);
        if (ratio >= 4.5) {
          tokens[hoverTextKey] = candidate;
          return;
        }
      }
      tokens[hoverTextKey] = bgLum > 0.36 ? '#050507' : '#f5f5f5';
    }
    fixPair('--btn-bg-hover', '--btn-text', '--btn-text-hover');
    fixPair('--btn-primary-bg-hover', '--btn-primary-text', '--btn-primary-text-hover');
    return tokens;
  }

  function buildInjectedThemeCss(themeId, manifest, adapterCss) {
    const parts = [];
    const safeId = String(themeId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const tokens = manifest && manifest.tokens ? ensureHoverContrastTokensJs(manifest.tokens) : null;
    if (tokens) {
      const decls = buildTokensCssDeclarations(tokens);
      if (decls) {
        parts.push(':root, [data-theme="' + safeId + '"] {\n' + decls + '\n}');
      }
    }

    const extraCss =
      (manifest && typeof manifest.extraCss === 'string' && manifest.extraCss.trim())
        ? manifest.extraCss
        : BUILTIN_EXTRA_CSS_FALLBACK[safeId] || '';
    if (extraCss) {
      parts.push(extraCss);
    }

    // 通用悬停极性对比度守卫：任何主题（含第三方 Mod 主题）只要悬停文字色与常态不同，自动成对注入背景+文字反色
    if (tokens) {
      const normText = String(tokens['--btn-text'] || '').trim().toLowerCase();
      const normHoverText = String(tokens['--btn-text-hover'] || '').trim().toLowerCase();
      if (normHoverText && normHoverText !== normText) {
        parts.push(
          '[data-theme="' + safeId + '"] :is([data-omni-btn="normal"], [data-omni-btn-auto="normal"]):hover:not(:disabled) {\n' +
          '  background-color: var(--btn-bg-hover) !important;\n' +
          '  color: var(--btn-text-hover) !important;\n' +
          '  border-color: var(--btn-border-hover, var(--btn-border)) !important;\n' +
          '}'
        );
      }
      const priText = String(tokens['--btn-primary-text'] || '').trim().toLowerCase();
      const priHoverText = String(tokens['--btn-primary-text-hover'] || '').trim().toLowerCase();
      if (priHoverText && priHoverText !== priText) {
        parts.push(
          '[data-theme="' + safeId + '"] :is([data-omni-btn="primary"], [data-omni-btn-auto="primary"]):hover:not(:disabled) {\n' +
          '  background-color: var(--btn-primary-bg-hover) !important;\n' +
          '  color: var(--btn-primary-text-hover) !important;\n' +
          '  border-color: var(--btn-primary-border, var(--btn-border-hover)) !important;\n' +
          '}'
        );
      }
    }

    // 对非内置主题补充通用语义表面覆写规则（不再粗暴覆盖透明/语义图标按钮或特定 Mod DOM ID）
    if (tokens && !BUILTIN_THEME_META[themeId]) {
      const bgPri = tokens['--bg-primary'] || '';
      const textNorm = tokens['--text-normal'] || '';
      if (bgPri && textNorm) {
        parts.push('body { background-color: ' + bgPri + '; color: ' + textNorm + '; }\n');
      }
    }
    if (adapterCss && typeof adapterCss === 'string' && adapterCss.trim()) {
      parts.push(adapterCss);
    }
    return parts.join('\n\n');
  }

  function positionUiSettingsPopover() {
    if (!uiSettingsPopover) return;
    const bottom = headerEl
      ? Math.ceil(headerEl.getBoundingClientRect().bottom)
      : 40;
    const topPx = bottom + 6;
    uiSettingsPopover.style.top = topPx + 'px';
    uiSettingsPopover.style.bottom = 'auto';
    uiSettingsPopover.style.maxHeight = 'calc(100vh - ' + (topPx + 14) + 'px)';
  }

  function closeUiSettingsPopover() {
    if (uiSettingsPopover && uiSettingsPopover.classList.contains('open')) {
      uiSettingsPopover.classList.remove('open');
      if (btnUiSettings) {
        btnUiSettings.setAttribute('aria-expanded', 'false');
      }
    }
  }

  function closePaneSettingsPopover() {
    if (activePaneSettingsTarget && activePaneSettingsTarget.hostZoneEl) {
      activePaneSettingsTarget.hostZoneEl.classList.remove('is-popover-open');
    }
    activePaneSettingsTarget = null;
    if (paneSettingsPopover && paneSettingsPopover.classList.contains('open')) {
      paneSettingsPopover.classList.remove('open');
    }
  }

  function resolvePaneSettingsTargetPanes(target) {
    if (!target) return [];
    if (target.kind === 'pane') {
      const p = panesMap.get(target.id);
      return p ? [p] : [];
    }
    if (target.kind === 'frame') {
      const f = framesMap.get(target.id);
      if (!f || !DockTree) return [];
      const out = [];
      DockTree.collectPanelIds(f.tree).forEach(function (pid) {
        const p = panesMap.get(pid);
        if (p) out.push(p);
      });
      return out;
    }
    return [];
  }

  function resolvePaneSettingsTargetTitle(target) {
    if (!target) return '';
    if (target.kind === 'pane') {
      const p = panesMap.get(target.id);
      return (p && p.title) || target.id;
    }
    if (target.kind === 'frame') {
      const f = framesMap.get(target.id);
      return f ? computeFrameDisplayTitle(f) : target.id;
    }
    return '';
  }

  function syncAllPaneSettingsButtons() {
    document.querySelectorAll('.omni-win-btn.is-pane-settings').forEach(function (btn) {
      const pid = btn.dataset.settingsPaneId || '';
      const fid = btn.dataset.settingsFrameId || '';
      let hasCustom = false;
      if (pid) {
        const p = panesMap.get(pid);
        hasCustom = Boolean(p && (p.themeOverride || p.styleInject === false));
      } else if (fid) {
        const f = framesMap.get(fid);
        if (f && DockTree) {
          hasCustom = DockTree.collectPanelIds(f.tree).some(function (id) {
            const p = panesMap.get(id);
            return Boolean(p && (p.themeOverride || p.styleInject === false));
          });
        }
      }
      btn.classList.toggle('has-override', hasCustom);
    });
  }

  function applyThemeOverrideToTarget(target, nextThemeId, silent) {
    const panes = resolvePaneSettingsTargetPanes(target);
    if (panes.length === 0) return;

    const cleanId =
      typeof nextThemeId === 'string' && nextThemeId.trim()
        ? nextThemeId.trim().toLowerCase()
        : null;

    panes.forEach(function (p) {
      p.themeOverride = cleanId;
      p.styleInject = true;
      syncSingleIframeTheme(p);
    });

    syncAllPaneSettingsButtons();
    syncPaneSettingsPopoverUI();
    scheduleSaveWorkspace();

    if (!silent) {
      const label = resolvePaneSettingsTargetTitle(target);
      showToast(cleanId ? t('paneThemeAppliedToast', label) : t('paneThemeResetToast', label));
    }
  }

  function rebuildPaneSettingsPaletteClone() {
    if (!paneThemeGroupsEl || !themeGroupsEl) return;
    paneThemeGroupsEl.innerHTML = '';
    const clone = themeGroupsEl.cloneNode(true);
    clone.removeAttribute('id');
    clone.querySelectorAll('[id]').forEach(function (el) {
      el.removeAttribute('id');
    });
    while (clone.firstChild) {
      paneThemeGroupsEl.appendChild(clone.firstChild);
    }

    paneThemeGroupsEl.querySelectorAll('.theme-card[data-theme-option]').forEach(function (card) {
      card.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        if (!activePaneSettingsTarget) return;
        const themeId = card.getAttribute('data-theme-option');
        applyThemeOverrideToTarget(activePaneSettingsTarget, themeId, false);
      });
    });

    window.requestAnimationFrame(function () {
      const extBox = paneThemeGroupsEl.querySelector('.theme-ext-groups');
      if (extBox && !extBox.hidden) {
        extBox.classList.toggle('is-scrollable', extBox.scrollHeight > extBox.clientHeight + 1);
      }
    });
  }

  function syncPaneSettingsPopoverUI() {
    if (!paneSettingsPopover || !activePaneSettingsTarget) return;
    const panes = resolvePaneSettingsTargetPanes(activePaneSettingsTarget);
    if (panes.length === 0) {
      closePaneSettingsPopover();
      return;
    }

    if (paneSettingsTitleEl) {
      paneSettingsTitleEl.textContent = resolvePaneSettingsTargetTitle(activePaneSettingsTarget);
    }

    const effectiveIds = new Set(
      panes.map(function (p) {
        return getEffectiveThemeIdForPane(p);
      })
    );
    const singleEffective = effectiveIds.size === 1 ? Array.from(effectiveIds)[0] : '';
    const hasAnyOverride = panes.some(function (p) {
      return Boolean(p.themeOverride);
    });

    if (paneThemeGroupsEl) {
      paneThemeGroupsEl.querySelectorAll('.theme-card[data-theme-option]').forEach(function (card) {
        const isMatch = Boolean(singleEffective && card.getAttribute('data-theme-option') === singleEffective);
        card.classList.toggle('active', isMatch);
        card.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
      });
      paneThemeGroupsEl.querySelectorAll('.theme-mod-group').forEach(function (grp) {
        grp.classList.toggle('has-active', Boolean(grp.querySelector('.theme-card.active')));
      });
    }

    if (chkPaneFollowGlobal) {
      chkPaneFollowGlobal.checked = !hasAnyOverride;
    }
  }

  function positionPaneSettingsPopover(anchorEl, fallbackPoint) {
    if (!paneSettingsPopover) return;
    const popW = Math.min(332, Math.max(240, window.innerWidth - 16));
    paneSettingsPopover.style.left = '8px';
    paneSettingsPopover.style.top = '48px';
    paneSettingsPopover.style.bottom = 'auto';
    paneSettingsPopover.style.maxHeight = Math.max(220, window.innerHeight - 24) + 'px';

    let leftPx = 12;
    let topPx = 48;
    if (anchorEl && typeof anchorEl.getBoundingClientRect === 'function') {
      const rect = anchorEl.getBoundingClientRect();
      const popH = paneSettingsPopover.offsetHeight || 320;
      leftPx = Math.max(8, Math.min(rect.right - popW, window.innerWidth - popW - 8));
      const belowTop = Math.ceil(rect.bottom) + 6;
      if (belowTop + popH <= window.innerHeight - 8 || belowTop <= window.innerHeight * 0.5) {
        topPx = Math.max(8, belowTop);
      } else {
        topPx = Math.max(8, Math.floor(rect.top) - popH - 6);
      }
    } else if (fallbackPoint) {
      leftPx = Math.max(8, Math.min(fallbackPoint.x, window.innerWidth - popW - 8));
      topPx = Math.max(8, Math.min(fallbackPoint.y, window.innerHeight - 280));
    }

    paneSettingsPopover.style.left = Math.round(leftPx) + 'px';
    paneSettingsPopover.style.top = Math.round(topPx) + 'px';
    paneSettingsPopover.style.maxHeight = 'calc(100vh - ' + (Math.round(topPx) + 12) + 'px)';
  }

  function togglePaneSettingsPopover(target, anchorEl, fallbackPoint) {
    if (!paneSettingsPopover || !target || !target.id) return;
    closeContextMenu();
    closeUiSettingsPopover();

    const isSameOpen =
      paneSettingsPopover.classList.contains('open') &&
      activePaneSettingsTarget &&
      activePaneSettingsTarget.kind === target.kind &&
      activePaneSettingsTarget.id === target.id;
    if (isSameOpen) {
      closePaneSettingsPopover();
      return;
    }

    closePaneSettingsPopover();
    const hostZoneEl =
      anchorEl && typeof anchorEl.closest === 'function'
        ? anchorEl.closest('.omni-float-pill-zone, .omni-pane-corner-tools')
        : null;
    if (hostZoneEl) {
      hostZoneEl.classList.add('is-popover-open');
    }

    activePaneSettingsTarget = {
      kind: target.kind,
      id: target.id,
      anchorEl: anchorEl || null,
      hostZoneEl: hostZoneEl || null
    };

    rebuildPaneSettingsPaletteClone();
    syncPaneSettingsPopoverUI();
    paneSettingsPopover.classList.add('open');
    positionPaneSettingsPopover(anchorEl, fallbackPoint);
  }

  function toggleUiSettingsPopover(ev) {
    if (ev) {
      ev.preventDefault();
      ev.stopPropagation();
    }
    if (!uiSettingsPopover) return;
    closeContextMenu();
    closePaneSettingsPopover();
    const nextOpen = !uiSettingsPopover.classList.contains('open');
    uiSettingsPopover.classList.toggle('open', nextOpen);
    if (btnUiSettings) {
      btnUiSettings.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
    }
    if (nextOpen) {
      positionUiSettingsPopover();
      syncExtThemesScrollState();
    }
  }

  const STANDARD_32_TOKEN_NAMES = [
    '--bg-primary', '--bg-header', '--bg-secondary', '--bg-card', '--bg-canvas', '--bg-log', '--bg-tertiary',
    '--border-subtle', '--border-strong', '--border-divider',
    '--text-normal', '--text-header', '--text-muted',
    '--brand', '--brand-hover', '--brand-text',
    '--green', '--yellow', '--red',
    '--btn-bg', '--btn-bg-hover', '--btn-border', '--btn-border-hover', '--btn-text', '--btn-text-hover',
    '--btn-primary-bg', '--btn-primary-bg-hover', '--btn-primary-border', '--btn-primary-text', '--btn-primary-text-hover',
    '--radius-btn', '--radius-panel', '--radius-badge', '--radius-card'
  ];

  let themeProbeEl = null;

  function getEffectiveThemeIdForPane(pane) {
    const rawOverride = pane && typeof pane.themeOverride === 'string' ? pane.themeOverride.trim().toLowerCase() : '';
    if (rawOverride && (THEME_META[rawOverride] || externalThemesMap.has(rawOverride))) {
      return rawOverride;
    }
    return currentThemeId;
  }

  function collectStandardTokensForTheme(themeId, manifest) {
    if (manifest && manifest.tokens && typeof manifest.tokens === 'object') {
      return manifest.tokens;
    }
    let sourceEl = document.documentElement;
    if (themeId && themeId !== currentThemeId && document.body) {
      if (!themeProbeEl) {
        themeProbeEl = document.createElement('div');
        themeProbeEl.style.display = 'none';
        themeProbeEl.setAttribute('aria-hidden', 'true');
        document.body.appendChild(themeProbeEl);
      }
      themeProbeEl.setAttribute('data-theme', themeId);
      sourceEl = themeProbeEl;
    }
    const cs = window.getComputedStyle(sourceEl);
    const out = {};
    for (let i = 0; i < STANDARD_32_TOKEN_NAMES.length; i++) {
      const k = STANDARD_32_TOKEN_NAMES[i];
      const v = cs.getPropertyValue(k).trim();
      if (v) out[k] = v;
    }
    return out;
  }

  function syncSingleIframeTheme(winOrIframe) {
    if (!winOrIframe) return;
    const winRecord = winOrIframe && winOrIframe.iframe ? winOrIframe : null;
    const iframe = winRecord ? winRecord.iframe : winOrIframe;
    if (!iframe) return;

    const winId = winRecord ? winRecord.id : '';
    const hasOverride = Boolean(winRecord && winRecord.themeOverride);
    const allowInject = winRecord
      ? winRecord.styleInject !== false && (hasOverride || syncChildTheme)
      : syncChildTheme;
    const targetThemeId = winRecord ? getEffectiveThemeIdForPane(winRecord) : currentThemeId;
    const scheme = THEME_META[targetThemeId] || 'dark';
    const manifest = externalThemesMap.has(targetThemeId) ? externalThemesMap.get(targetThemeId) : null;
    const effectiveTokens = ensureHoverContrastTokensJs(collectStandardTokensForTheme(targetThemeId, manifest));
    const effectiveExtraCss =
      (manifest && typeof manifest.extraCss === 'string' && manifest.extraCss.trim())
        ? manifest.extraCss
        : BUILTIN_EXTRA_CSS_FALLBACK[targetThemeId] || '';
    const effectiveManifest = manifest
      ? Object.assign({}, manifest, { tokens: effectiveTokens, extraCss: effectiveExtraCss })
      : { id: targetThemeId, tokens: effectiveTokens, extraCss: effectiveExtraCss };
    const adapterCss = winId && adaptersMap[winId] ? adaptersMap[winId] : '';

    try {
      const cw = iframe.contentWindow;
      if (!cw) return;

      if (allowInject) {
        try {
          if (cw.document && cw.document.body) {
            cw.document.body.classList.add('embedded-mode');
          }
          if (cw.document && cw.document.documentElement) {
            cw.document.documentElement.setAttribute('data-theme', targetThemeId);
            cw.document.documentElement.setAttribute('data-color-scheme', scheme);
          }

          if (cw.document && cw.document.head) {
            const styleId = 'omniscreen-injected-theme';
            const existingStyle = cw.document.getElementById(styleId);
            const cssText = buildInjectedThemeCss(targetThemeId, effectiveManifest, adapterCss);
            if (cssText.trim()) {
              const st = existingStyle || cw.document.createElement('style');
              st.id = styleId;
              st.textContent = cssText;
              if (!existingStyle) {
                cw.document.head.appendChild(st);
              }
            } else if (existingStyle) {
              existingStyle.remove();
            }
          }
        } catch (_) {}

        cw.postMessage(
          {
            type: 'omniscreen:theme-change',
            theme: targetThemeId,
            colorScheme: scheme,
            tokens: effectiveTokens,
            extraCss: effectiveExtraCss,
            adapterCss: adapterCss || ''
          },
          '*'
        );
        try {
          if (cw.OmniScreen && typeof cw.OmniScreen._syncAutoButtons === 'function') {
            cw.OmniScreen._syncAutoButtons();
          }
        } catch (_) {}
        if (winRecord && typeof syncPaneCornerToolsLayout === 'function') {
          window.requestAnimationFrame(function () {
            syncPaneCornerToolsLayout(winRecord);
          });
        }
      } else {
        try {
          if (cw.document) {
            const injected = cw.document.getElementById('omniscreen-injected-theme');
            if (injected) injected.remove();
            const sdkStyle = cw.document.getElementById('omniscreen-sdk-theme');
            if (sdkStyle) sdkStyle.remove();
          }
        } catch (_) {}
      }
    } catch (_) {}
  }

  function broadcastThemeToAllIframes() {
    panesMap.forEach(function (pane) {
      if (pane && pane.iframe) {
        syncSingleIframeTheme(pane);
      }
    });
  }

  function computePaneVisibilityState(pane) {
    if (document.hidden) return 'hidden';
    if (!pane) return 'hidden';
    const frame = pane.frameId ? framesMap.get(pane.frameId) : null;
    if (!frame || frame.minimized) return 'minimized';
    if (DockTree && !DockTree.isPanelVisibleInTree(frame.tree, pane.id)) {
      return 'minimized';
    }
    return 'visible';
  }

  function notifyPaneVisibility(pane) {
    if (!pane || !pane.iframe) return;
    const state = computePaneVisibilityState(pane);
    const hidden = state !== 'visible';
    try {
      const cw = pane.iframe.contentWindow;
      if (!cw) return;
      cw.postMessage(
        {
          type: 'omniscreen:visibility',
          panelId: pane.id,
          state: state,
          hidden: hidden
        },
        '*'
      );
      try {
        if (cw.document && cw.document.documentElement) {
          cw.document.documentElement.setAttribute('data-omni-visibility', state);
          cw.document.dispatchEvent(
            new CustomEvent('omniscreen:visibility', {
              detail: { panelId: pane.id, state: state, hidden: hidden }
            })
          );
        }
      } catch (_) {}
    } catch (_) {}
  }

  function syncPaneDockState(pane) {
    if (!pane || !pane.iframe) return;
    const frame = pane.frameId ? framesMap.get(pane.frameId) : null;
    const mode =
      frame && DockTree ? DockTree.getPanelDockModeInTree(frame.tree, pane.id) : 'standalone';
    const docked = mode !== 'standalone';
    try {
      const cw = pane.iframe.contentWindow;
      if (!cw) return;
      cw.postMessage(
        {
          type: 'omniscreen:dock-change',
          panelId: pane.id,
          docked: docked,
          mode: mode,
          frameId: pane.frameId || ''
        },
        '*'
      );
      try {
        if (cw.document && cw.document.documentElement) {
          cw.document.documentElement.setAttribute('data-omni-docked', docked ? 'true' : 'false');
          cw.document.documentElement.setAttribute('data-omni-dock-mode', mode);
          cw.document.dispatchEvent(
            new CustomEvent('omniscreen:dock-change', {
              detail: { panelId: pane.id, docked: docked, mode: mode, frameId: pane.frameId || '' }
            })
          );
        }
      } catch (_) {}
    } catch (_) {}
  }

  function notifyFrameVisibility(frame) {
    if (!frame || !DockTree) return;
    DockTree.collectPanelIds(frame.tree).forEach(function (pid) {
      const p = panesMap.get(pid);
      if (p) notifyPaneVisibility(p);
    });
  }

  function syncFrameDockStates(frame) {
    if (!frame || !DockTree) return;
    DockTree.collectPanelIds(frame.tree).forEach(function (pid) {
      const p = panesMap.get(pid);
      if (p) syncPaneDockState(p);
    });
  }

  function notifyAllWindowsVisibility() {
    panesMap.forEach(function (pane) {
      notifyPaneVisibility(pane);
    });
  }

  function applyTheme(themeId, persist, fromRemoteOrStorage) {
    const normalized = typeof themeId === 'string' ? themeId.trim().toLowerCase() : '';
    const target =
      THEME_META[normalized] || externalThemesMap.has(normalized)
        ? normalized
        : DEFAULT_THEME_ID;
    const scheme = THEME_META[target] || 'dark';
    currentThemeId = target;

    document.documentElement.setAttribute('data-theme', target);
    document.documentElement.setAttribute('data-color-scheme', scheme);
    syncThemeCardsUI();

    if (uiSettingsPopover && uiSettingsPopover.classList.contains('open')) {
      positionUiSettingsPopover();
    }

    if (persist && !fromRemoteOrStorage) {
      try {
        window.localStorage.setItem(OMNI_THEME_KEY, target);
        window.localStorage.setItem(OMNI_THEME_SCHEME_KEY, scheme);
      } catch (_) {}
      try {
        const url = new URL(window.location.href);
        if (url.searchParams.has('theme')) {
          url.searchParams.set('theme', target);
          window.history.replaceState(null, '', url.toString());
        }
      } catch (_) {}
      try {
        fetch(resolveApiBaseUrl() + '/theme', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: target })
        }).catch(function () {});
      } catch (_) {}
    }

    broadcastThemeToAllIframes();
    if (paneSettingsPopover && paneSettingsPopover.classList.contains('open') && activePaneSettingsTarget) {
      syncPaneSettingsPopoverUI();
    }
  }

  /* ==========================================================================
     物理像素网格几何计算 & Windows Aero Snap 大屏幕区域解析
     ========================================================================== */
  function getHostBounds() {
    const rect = hostEl.getBoundingClientRect();
    return {
      left: rect.left,
      top: rect.top,
      width: Math.max(180, rect.width || window.innerWidth),
      height: Math.max(140, rect.height || window.innerHeight - 40)
    };
  }

  /**
   * 将相对于 #workspace-host 的窗口坐标与尺寸对齐到显示器整数物理像素 (devicePixelRatio)：
   * 杜绝 4K 125%/150%/175% 系统缩放下半像素采样引起的文字模糊。
   */
  function snapBoxToDevicePixels(box) {
    const dpr = window.devicePixelRatio || 1;
    const hostRect = hostEl.getBoundingClientRect();
    const rawLeft = Number.isFinite(box.left) ? box.left : Number.isFinite(box.x) ? box.x : 24;
    const rawTop = Number.isFinite(box.top) ? box.top : Number.isFinite(box.y) ? box.y : 20;
    const rawW = Number.isFinite(box.width) ? box.width : 760;
    const rawH = Number.isFinite(box.height) ? box.height : 540;

    const absLeft = Math.round((hostRect.left + rawLeft) * dpr) / dpr;
    const absTop = Math.round((hostRect.top + rawTop) * dpr) / dpr;
    return {
      left: absLeft - hostRect.left,
      top: absTop - hostRect.top,
      width: Math.max(MIN_WINDOW_WIDTH, Math.round(rawW * dpr) / dpr),
      height: Math.max(MIN_WINDOW_HEIGHT, Math.round(rawH * dpr) / dpr)
    };
  }

  function computeDefaultFloatingBox(stepOverride) {
    const host = getHostBounds();
    const maxFitW = Math.max(MIN_WINDOW_WIDTH, host.width - 16);
    const maxFitH = Math.max(MIN_WINDOW_HEIGHT, host.height - 16);
    const width = Math.min(maxFitW, Math.round(Math.max(280, Math.min(960, host.width * 0.74))));
    const height = Math.min(maxFitH, Math.round(Math.max(220, Math.min(680, host.height * 0.76))));
    const step = typeof stepOverride === 'number' ? stepOverride : floatCascadeIndex++;
    const offset = (step % 6) * 26;
    const minTop = host.height - height >= 40 ? 32 : 8;
    const baseLeft = Math.max(8, Math.round((host.width - width) * 0.5) - 24);
    const baseTop = Math.max(minTop, Math.round((host.height - height) * 0.46) - 20);
    const left = Math.min(Math.max(8, baseLeft + offset), Math.max(8, host.width - width - 8));
    const top = Math.min(Math.max(minTop, baseTop + offset), Math.max(minTop, host.height - height - 8));
    return snapBoxToDevicePixels({ left: left, top: top, width: width, height: height });
  }

  function computeZoneRectByName(zoneName) {
    const host = getHostBounds();
    const W = host.width;
    const H = host.height;
    const halfW = Math.floor(W / 2);
    const halfH = Math.floor(H / 2);
    switch (zoneName) {
      case 'maximized':
        return { name: zoneName, left: 0, top: 0, width: W, height: H };
      case 'left':
        return { name: zoneName, left: 0, top: 0, width: halfW, height: H };
      case 'right':
        return { name: zoneName, left: halfW, top: 0, width: W - halfW, height: H };
      case 'top':
        return { name: zoneName, left: 0, top: 0, width: W, height: halfH };
      case 'bottom':
        return { name: zoneName, left: 0, top: halfH, width: W, height: H - halfH };
      case 'top-left':
        return { name: zoneName, left: 0, top: 0, width: halfW, height: halfH };
      case 'top-right':
        return { name: zoneName, left: halfW, top: 0, width: W - halfW, height: halfH };
      case 'bottom-left':
        return { name: zoneName, left: 0, top: halfH, width: halfW, height: H - halfH };
      case 'bottom-right':
        return { name: zoneName, left: halfW, top: halfH, width: W - halfW, height: H - halfH };
      default:
        return null;
    }
  }

  function resolveBigScreenSnapZone(clientX, clientY) {
    const host = getHostBounds();
    const relX = clientX - host.left;
    const relY = clientY - host.top;
    const W = host.width;
    const H = host.height;

    if (relX < -32 || relX > W + 32 || relY < -40 || relY > H + 32) {
      return null;
    }

    const nearLeft = relX <= EDGE_TRIGGER_PX;
    const nearRight = relX >= W - EDGE_TRIGGER_PX;
    const nearTop = relY <= EDGE_TRIGGER_PX;
    const nearBottom = relY >= H - EDGE_TRIGGER_PX;

    const inLeftCornerBand = relX <= CORNER_TRIGGER_PX;
    const inRightCornerBand = relX >= W - CORNER_TRIGGER_PX;
    const inTopCornerBand = relY <= CORNER_TRIGGER_PX;
    const inBottomCornerBand = relY >= H - CORNER_TRIGGER_PX;

    if ((nearLeft && inTopCornerBand) || (nearTop && inLeftCornerBand)) {
      return computeZoneRectByName('top-left');
    }
    if ((nearRight && inTopCornerBand) || (nearTop && inRightCornerBand)) {
      return computeZoneRectByName('top-right');
    }
    if ((nearLeft && inBottomCornerBand) || (nearBottom && inLeftCornerBand)) {
      return computeZoneRectByName('bottom-left');
    }
    if ((nearRight && inBottomCornerBand) || (nearBottom && inRightCornerBand)) {
      return computeZoneRectByName('bottom-right');
    }

    if (nearLeft) return computeZoneRectByName('left');
    if (nearRight) return computeZoneRectByName('right');
    if (nearTop) return computeZoneRectByName('top');
    if (nearBottom) return computeZoneRectByName('bottom');

    return null;
  }

  function showSnapPreview(zone, isTouchInput) {
    if (!snapPreviewEl) return;
    if (!zone) {
      snapPreviewEl.hidden = true;
      return;
    }
    const inset = PREVIEW_INSET_PX;
    const aligned = snapBoxToDevicePixels({
      left: zone.left + inset,
      top: zone.top + inset,
      width: Math.max(40, zone.width - inset * 2),
      height: Math.max(40, zone.height - inset * 2)
    });
    snapPreviewEl.style.left = aligned.left + 'px';
    snapPreviewEl.style.top = aligned.top + 'px';
    snapPreviewEl.style.width = aligned.width + 'px';
    snapPreviewEl.style.height = aligned.height + 'px';
    if (snapPreviewBadgeEl) {
      const snapKeyMap = {
        left: 'snapLeft',
        right: 'snapRight',
        top: 'snapTop',
        bottom: 'snapBottom',
        'top-left': 'snapTopLeft',
        'top-right': 'snapTopRight',
        'bottom-left': 'snapBottomLeft',
        'bottom-right': 'snapBottomRight'
      };
      snapPreviewBadgeEl.textContent = t(snapKeyMap[zone.name] || 'snapLeft');
    }
    if (snapPreviewHintEl) {
      snapPreviewHintEl.textContent = t(isTouchInput ? 'snapTouchHoldHint' : 'snapShiftHint');
    }
    snapPreviewEl.hidden = false;
  }

  function showDockPreview(dropInfo, isTouchInput) {
    if (!dockPreviewEl) return;
    if (!dropInfo || !dropInfo.previewRect) {
      dockPreviewEl.hidden = true;
      return;
    }
    const host = getHostBounds();
    const r = dropInfo.previewRect;
    const aligned = snapBoxToDevicePixels({
      left: r.left - host.left,
      top: r.top - host.top,
      width: Math.max(40, r.width),
      height: Math.max(40, r.height)
    });
    dockPreviewEl.style.left = aligned.left + 'px';
    dockPreviewEl.style.top = aligned.top + 'px';
    dockPreviewEl.style.width = aligned.width + 'px';
    dockPreviewEl.style.height = aligned.height + 'px';
    if (dockPreviewBadgeEl) {
      const keyMap = {
        left: 'dockLeft',
        right: 'dockRight',
        top: 'dockTop',
        bottom: 'dockBottom',
        tab: 'dockTab'
      };
      dockPreviewBadgeEl.textContent = t(keyMap[dropInfo.side] || 'dockTab');
    }
    if (dockPreviewHintEl) {
      dockPreviewHintEl.textContent = t(isTouchInput ? 'dockTouchHoldHint' : 'dockShiftHint');
    }
    dockPreviewEl.hidden = false;
  }

  /* 触屏拖拽原地停驻画圈计时控制器（仅非鼠标 PointerEvent 启用，替代 Shift 取消合并/吸附） */
  const TOUCH_HOLD_GRACE_MS = 160;
  const TOUCH_HOLD_DURATION_MS = 580;
  const TOUCH_HOLD_JITTER_SQ = 14 * 14;
  const TOUCH_HOLD_CONFIRM_MS = 700;
  const TOUCH_HOLD_RING_CIRCUMFERENCE = 2 * Math.PI * 18;

  function hideTouchHoldRing() {
    if (!touchHoldRingEl) return;
    touchHoldRingEl.hidden = true;
    touchHoldRingEl.classList.remove('is-confirmed');
    if (touchHoldProgressEl) {
      touchHoldProgressEl.style.strokeDasharray = TOUCH_HOLD_RING_CIRCUMFERENCE.toFixed(2);
      touchHoldProgressEl.style.strokeDashoffset = TOUCH_HOLD_RING_CIRCUMFERENCE.toFixed(2);
    }
    if (touchHoldLabelEl) {
      touchHoldLabelEl.textContent = '';
    }
  }

  function positionTouchHoldRing(clientX, clientY) {
    if (!touchHoldRingEl) return;
    const host = getHostBounds();
    const relX = clientX - host.left;
    const relY = clientY - host.top;
    const marginX = 64;
    const clampedX = Math.max(marginX, Math.min(Math.max(marginX, host.width - marginX), relX));
    // 默认悬浮于触点正上方 58px 避开手指遮挡；贴近顶边时自动翻转至触点下方
    const aboveY = relY - 58;
    const finalY =
      aboveY >= 44
        ? aboveY
        : Math.min(Math.max(44, host.height - 44), relY + 62);
    touchHoldRingEl.style.left = Math.round(clampedX) + 'px';
    touchHoldRingEl.style.top = Math.round(finalY) + 'px';
  }

  function createTouchHoldCancelController(opts) {
    if (!opts || !opts.enabled || !touchHoldRingEl) {
      return {
        update: function () {},
        cancel: function () {},
        isTriggered: function () {
          return false;
        }
      };
    }

    let triggered = false;
    let destroyed = false;
    let activeKind = null;
    let activeTargetKey = '';
    let anchorX = 0;
    let anchorY = 0;
    let holdStartAt = 0;
    let rafId = 0;
    let confirmHideTimer = 0;

    function stopRaf() {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    function resetPending() {
      stopRaf();
      activeKind = null;
      activeTargetKey = '';
      holdStartAt = 0;
      if (!triggered) {
        hideTouchHoldRing();
      }
    }

    function tick() {
      rafId = 0;
      if (destroyed || triggered || !activeKind) return;

      const elapsed = performance.now() - holdStartAt;
      if (elapsed < TOUCH_HOLD_GRACE_MS) {
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      const progress = Math.min(1, (elapsed - TOUCH_HOLD_GRACE_MS) / TOUCH_HOLD_DURATION_MS);
      positionTouchHoldRing(anchorX, anchorY);
      touchHoldRingEl.classList.remove('is-confirmed');
      if (touchHoldProgressEl) {
        touchHoldProgressEl.style.strokeDasharray = TOUCH_HOLD_RING_CIRCUMFERENCE.toFixed(2);
        touchHoldProgressEl.style.strokeDashoffset = (
          TOUCH_HOLD_RING_CIRCUMFERENCE *
          (1 - progress)
        ).toFixed(2);
      }
      if (touchHoldLabelEl) {
        touchHoldLabelEl.textContent = t(
          activeKind === 'snap' ? 'touchHoldSnapLabel' : 'touchHoldDockLabel'
        );
      }
      touchHoldRingEl.hidden = false;

      if (progress >= 1) {
        triggered = true;
        const confirmedKind = activeKind;
        activeKind = null;
        activeTargetKey = '';
        touchHoldRingEl.classList.add('is-confirmed');
        if (touchHoldProgressEl) {
          touchHoldProgressEl.style.strokeDashoffset = '0';
        }
        if (touchHoldLabelEl) {
          touchHoldLabelEl.textContent = t(
            confirmedKind === 'snap'
              ? 'touchHoldCanceledSnapLabel'
              : 'touchHoldCanceledDockLabel'
          );
        }
        try {
          if (navigator && typeof navigator.vibrate === 'function') {
            navigator.vibrate(18);
          }
        } catch (_) {}
        if (confirmHideTimer) {
          clearTimeout(confirmHideTimer);
        }
        confirmHideTimer = setTimeout(function () {
          confirmHideTimer = 0;
          hideTouchHoldRing();
        }, TOUCH_HOLD_CONFIRM_MS);
        if (typeof opts.onTriggered === 'function') {
          opts.onTriggered(confirmedKind);
        }
        return;
      }

      rafId = window.requestAnimationFrame(tick);
    }

    return {
      update: function (kind, targetKey, clientX, clientY) {
        if (destroyed || triggered) return;
        if (!kind) {
          resetPending();
          return;
        }
        const nextKey = String(targetKey || kind);
        const dx = clientX - anchorX;
        const dy = clientY - anchorY;
        const needReset =
          !activeKind ||
          activeKind !== kind ||
          activeTargetKey !== nextKey ||
          dx * dx + dy * dy > TOUCH_HOLD_JITTER_SQ;

        if (needReset) {
          activeKind = kind;
          activeTargetKey = nextKey;
          anchorX = clientX;
          anchorY = clientY;
          holdStartAt = performance.now();
          hideTouchHoldRing();
          stopRaf();
          rafId = window.requestAnimationFrame(tick);
        } else if (!rafId) {
          rafId = window.requestAnimationFrame(tick);
        }
      },
      cancel: function () {
        destroyed = true;
        stopRaf();
        if (confirmHideTimer) {
          clearTimeout(confirmHideTimer);
          confirmHideTimer = 0;
        }
        hideTouchHoldRing();
      },
      isTriggered: function () {
        return triggered;
      }
    };
  }

  function showDetachGhost(state) {
    if (!detachGhostEl) return;
    if (!state) {
      detachGhostEl.hidden = true;
      detachGhostEl.classList.remove('is-compact');
      return;
    }
    if (detachGhostTitleEl) {
      detachGhostTitleEl.textContent = state.title || '';
    }
    if (detachGhostBadgeEl) {
      detachGhostBadgeEl.textContent = state.badge || '';
    }
    if (state.compact) {
      detachGhostEl.classList.add('is-compact');
      detachGhostEl.style.left = Math.round(state.left) + 'px';
      detachGhostEl.style.top = Math.round(state.top) + 'px';
      detachGhostEl.style.width = 'auto';
      detachGhostEl.style.height = 'auto';
    } else {
      detachGhostEl.classList.remove('is-compact');
      const aligned = snapBoxToDevicePixels({
        left: state.left,
        top: state.top,
        width: state.width,
        height: state.height
      });
      detachGhostEl.style.left = aligned.left + 'px';
      detachGhostEl.style.top = aligned.top + 'px';
      detachGhostEl.style.width = aligned.width + 'px';
      detachGhostEl.style.height = aligned.height + 'px';
    }
    detachGhostEl.hidden = false;
  }

  function findDockTargetAtPoint(clientX, clientY, excludedFrameId, excludedPanelId) {
    if (!DockTree) return null;
    for (let i = frameStack.length - 1; i >= 0; i--) {
      const frame = frameStack[i];
      if (!frame || frame.minimized) continue;
      if (excludedFrameId && frame.id === excludedFrameId) continue;

      const fRect = frame.el.getBoundingClientRect();
      if (
        clientX < fRect.left ||
        clientX > fRect.right ||
        clientY < fRect.top ||
        clientY > fRect.bottom
      ) {
        continue;
      }

      const leafEls = frame.bodyEl ? frame.bodyEl.querySelectorAll('.omni-pane-leaf') : [];
      for (let j = 0; j < leafEls.length; j++) {
        const leafEl = leafEls[j];
        const parentSlot = leafEl.closest ? leafEl.closest('.omni-split-slot.is-collapsed') : null;
        if (parentSlot) continue;
        const activePid = leafEl.dataset.activePanelId || '';
        if (!activePid || (excludedPanelId && activePid === excludedPanelId)) continue;
        const lRect = leafEl.getBoundingClientRect();
        const zone = DockTree.resolveDockDropZone(clientX, clientY, lRect);
        if (zone) {
          return {
            targetFrame: frame,
            targetPanelId: activePid,
            side: zone.side,
            previewRect: zone.previewRect
          };
        }
      }
      // 命中顶层可见窗口但不在可拼合区域内，不再穿透到底层遮挡窗口
      return null;
    }
    return null;
  }

  function appendPreservingIframe(parent, child) {
    if (!parent || !child) return;
    if (child.parentNode === parent) return;
    if (child.isConnected && parent.isConnected && typeof parent.moveBefore === 'function') {
      try {
        parent.moveBefore(child, null);
        return;
      } catch (_) {}
    }
    parent.appendChild(child);
  }

  function computeCompositeFloatingBox(direction) {
    const host = getHostBounds();
    const maxFitW = Math.max(MIN_WINDOW_WIDTH, host.width - 16);
    const maxFitH = Math.max(MIN_WINDOW_HEIGHT, host.height - 16);
    const isVert = direction === 'vertical';
    const width = Math.min(
      maxFitW,
      Math.round(Math.max(420, Math.min(isVert ? 920 : 1120, host.width * (isVert ? 0.72 : 0.86))))
    );
    const height = Math.min(
      maxFitH,
      Math.round(Math.max(300, Math.min(isVert ? 740 : 680, host.height * (isVert ? 0.84 : 0.80))))
    );
    const step = floatCascadeIndex++;
    const offset = (step % 5) * 24;
    const minTop = host.height - height >= 40 ? 32 : 8;
    const baseLeft = Math.max(8, Math.round((host.width - width) * 0.5) - 12);
    const baseTop = Math.max(minTop, Math.round((host.height - height) * 0.45) - 12);
    const left = Math.min(Math.max(8, baseLeft + offset), Math.max(8, host.width - width - 8));
    const top = Math.min(Math.max(minTop, baseTop + offset), Math.max(minTop, host.height - height - 8));
    return snapBoxToDevicePixels({ left: left, top: top, width: width, height: height });
  }

  /* ==========================================================================
     原生复合窗口管理器核心：Frame 容器栈 / 递归分屏与标签树 / 8 向缩放 / 拖拽吸附与磁吸拼合
     ========================================================================== */
  function getTopmostVisibleFrame() {
    for (let i = frameStack.length - 1; i >= 0; i--) {
      if (!frameStack[i].minimized) {
        return frameStack[i];
      }
    }
    return null;
  }

  function syncFramePillPlacement(frame) {
    if (!frame || !frame.el) return;
    const needsInside =
      Boolean(frame.maximized) ||
      Boolean(frame.box && frame.box.top < 32);
    frame.el.classList.toggle('is-pill-inside', needsInside);
  }

  function applyFrameGeometry(frame, rawBox) {
    const aligned = snapBoxToDevicePixels(rawBox);
    frame.box = aligned;
    frame.el.style.left = aligned.left + 'px';
    frame.el.style.top = aligned.top + 'px';
    frame.el.style.width = aligned.width + 'px';
    frame.el.style.height = aligned.height + 'px';
    syncFramePillPlacement(frame);
  }

  function syncFrameStateClasses(frame) {
    frame.el.classList.toggle('is-minimized', Boolean(frame.minimized));
    frame.el.classList.toggle('is-maximized', Boolean(frame.maximized));
    frame.el.classList.toggle('is-snapped', Boolean(frame.snapZone && !frame.maximized));
    if (frame.snapZone && !frame.maximized) {
      frame.el.dataset.snapZone = frame.snapZone;
    } else {
      delete frame.el.dataset.snapZone;
    }
    syncFramePillPlacement(frame);
    if (typeof frame.syncMaxButtons === 'function') {
      frame.syncMaxButtons();
    }
  }

  function syncStackOrderAndFocus() {
    const topVisible = getTopmostVisibleFrame();
    for (let i = 0; i < frameStack.length; i++) {
      const f = frameStack[i];
      const isTop = f === topVisible;
      f.el.style.zIndex = String(BASE_WINDOW_Z + i);
      f.el.classList.toggle('is-focused', isTop);
      if (typeof f.syncFocusShields === 'function') {
        f.syncFocusShields(isTop);
      }
    }
  }

  function focusFrame(frameId) {
    closeContextMenu();
    closeUiSettingsPopover();
    const frame = framesMap.get(frameId);
    if (!frame || frame.minimized) return;

    const currentTop = getTopmostVisibleFrame();
    if (currentTop === frame && frameStack[frameStack.length - 1] === frame) {
      return;
    }

    closePaneSettingsPopover();

    const idx = frameStack.indexOf(frame);
    if (idx >= 0) {
      frameStack.splice(idx, 1);
    }
    frameStack.push(frame);

    syncStackOrderAndFocus();
    renderToolbarStrip();
    scheduleSaveWorkspace();
  }

  function setFrameMinimized(frameId, minimized) {
    const frame = framesMap.get(frameId);
    if (!frame) return;
    frame.minimized = Boolean(minimized);
    syncFrameStateClasses(frame);

    if (!frame.minimized) {
      const idx = frameStack.indexOf(frame);
      if (idx >= 0) frameStack.splice(idx, 1);
      frameStack.push(frame);
    }

    syncStackOrderAndFocus();
    renderToolbarStrip();
    syncEmptyDesktopWatermark();
    notifyFrameVisibility(frame);
    scheduleSaveWorkspace();
  }

  function toggleFrameMaximize(frameId) {
    const frame = framesMap.get(frameId);
    if (!frame) return;

    focusFrame(frameId);

    if (frame.maximized) {
      frame.maximized = false;
      frame.snapZone = null;
      const restoreBox = frame.freeBox || computeDefaultFloatingBox(0);
      applyFrameGeometry(frame, restoreBox);
    } else {
      if (!frame.snapZone) {
        frame.freeBox = { ...frame.box };
      }
      frame.maximized = true;
      frame.snapZone = 'maximized';
      const fullRect = computeZoneRectByName('maximized');
      applyFrameGeometry(frame, fullRect);
    }

    syncFrameStateClasses(frame);
    scheduleSaveWorkspace();
  }

  function destroyFrameShellOnly(frame) {
    if (!frame) return;
    if (typeof frame.cleanup === 'function') {
      frame.cleanup();
    }
    const idx = frameStack.indexOf(frame);
    if (idx >= 0) {
      frameStack.splice(idx, 1);
    }
    framesMap.delete(frame.id);
    frame.el.remove();
  }

  function destroyPaneRecord(pane) {
    if (!pane) return;
    if (typeof pane.cleanup === 'function') {
      pane.cleanup();
    }
    panesMap.delete(pane.id);
    childBusSubs.delete(pane.id);
    try {
      pane.iframe.src = 'about:blank';
    } catch (_) {}
    pane.contentEl.remove();
  }

  function closeFrame(frameId) {
    const frame = framesMap.get(frameId);
    if (!frame) return;
    if (activePaneSettingsTarget) {
      const idsInFrame = DockTree ? DockTree.collectPanelIds(frame.tree) : [];
      if (
        (activePaneSettingsTarget.kind === 'frame' && activePaneSettingsTarget.id === frameId) ||
        (activePaneSettingsTarget.kind === 'pane' && idsInFrame.indexOf(activePaneSettingsTarget.id) >= 0)
      ) {
        closePaneSettingsPopover();
      }
    }

    const panelIds = DockTree ? DockTree.collectPanelIds(frame.tree) : [];
    panelIds.forEach(function (pid) {
      const p = panesMap.get(pid);
      if (p) destroyPaneRecord(p);
    });

    destroyFrameShellOnly(frame);
    syncDockBackButtonsAllFrames();
    syncStackOrderAndFocus();
    renderToolbarStrip();
    syncEmptyDesktopWatermark();
    scheduleSaveWorkspace();
  }

  function closePane(panelId) {
    const pane = panesMap.get(panelId);
    if (!pane) return;
    if (activePaneSettingsTarget && activePaneSettingsTarget.kind === 'pane' && activePaneSettingsTarget.id === panelId) {
      closePaneSettingsPopover();
    }
    const frame = pane.frameId ? framesMap.get(pane.frameId) : null;

    destroyPaneRecord(pane);

    if (frame && DockTree) {
      const nextTree = DockTree.removePanelFromTree(frame.tree, panelId);
      if (!nextTree) {
        destroyFrameShellOnly(frame);
      } else {
        frame.tree = nextTree;
        rebuildFrameDom(frame);
      }
    }

    syncDockBackButtonsAllFrames();
    syncStackOrderAndFocus();
    renderToolbarStrip();
    syncEmptyDesktopWatermark();
    scheduleSaveWorkspace();
  }

  function reloadPaneIframe(panelId) {
    const pane = panesMap.get(panelId);
    if (!pane || !pane.iframe) return false;
    pane.reload();
    return true;
  }

  function reloadFrameAllPanes(frameId) {
    const frame = framesMap.get(frameId);
    if (!frame || !DockTree) return;
    DockTree.collectPanelIds(frame.tree).forEach(function (pid) {
      reloadPaneIframe(pid);
    });
  }

  function resolveEffectiveHomeDock(pane) {
    if (!pane) return null;
    if (pane.homeDock && pane.homeDock.targetId && pane.homeDock.targetId !== pane.id) {
      return pane.homeDock;
    }
    const reg = getRegisteredPanelById(pane.id);
    if (reg && reg.defaultDock && reg.defaultDock.target) {
      const targetReg = getRegisteredPanelById(reg.defaultDock.target);
      const targetId = targetReg ? targetReg.id : reg.defaultDock.target;
      if (targetId && targetId !== pane.id) {
        return {
          targetId: targetId,
          side: DockTree ? DockTree.normalizeSide(reg.defaultDock.side) : 'right',
          ratio: DockTree ? DockTree.clampRatio(reg.defaultDock.ratio, 0.45) : 0.45
        };
      }
    }
    return null;
  }

  function canPaneDockBack(pane) {
    if (!pane || !pane.frameId) return false;
    const frame = framesMap.get(pane.frameId);
    if (!frame || !DockTree || DockTree.isCompositeTree(frame.tree)) return false;
    const hint = resolveEffectiveHomeDock(pane);
    if (!hint || !hint.targetId) return false;
    const targetPane = panesMap.get(hint.targetId);
    if (!targetPane || !targetPane.frameId || targetPane.frameId === pane.frameId) return false;
    return framesMap.has(targetPane.frameId);
  }

  function syncDockBackButtonsAllFrames() {
    framesMap.forEach(function (frame) {
      if (typeof frame.syncDockBackButtons === 'function') {
        frame.syncDockBackButtons();
      }
    });
  }

  function dockPaneIntoTarget(sourcePanelId, targetPanelId, rawSide, rawRatio, opts) {
    if (!DockTree || !sourcePanelId || !targetPanelId || sourcePanelId === targetPanelId) {
      return false;
    }
    const sourcePane = panesMap.get(sourcePanelId);
    const targetPane = panesMap.get(targetPanelId);
    if (!sourcePane || !targetPane) return false;

    const sourceFrame = sourcePane.frameId ? framesMap.get(sourcePane.frameId) : null;
    const targetFrame = targetPane.frameId ? framesMap.get(targetPane.frameId) : null;
    if (!targetFrame) return false;

    const side = DockTree.normalizeSide(rawSide);
    const ratio = DockTree.clampRatio(rawRatio, 0.5);
    const wasTargetSingle = !DockTree.isCompositeTree(targetFrame.tree);

    if (sourceFrame && sourceFrame !== targetFrame) {
      const nextSourceTree = DockTree.removePanelFromTree(sourceFrame.tree, sourcePanelId);
      if (!nextSourceTree) {
        // 先将 sourcePane 从 sourceFrame 移除前不销毁 pane.contentEl，待 targetFrame 接管后再移除空外壳
        sourceFrame.tree = null;
      } else {
        sourceFrame.tree = nextSourceTree;
      }
    }

    targetFrame.tree = DockTree.dockPanelIntoTree(
      targetFrame.tree,
      targetPanelId,
      sourcePanelId,
      side,
      ratio,
      opts
    );
    sourcePane.frameId = targetFrame.id;
    sourcePane.homeDock = { targetId: targetPanelId, side: side, ratio: ratio };

    // 如果目标窗口原本是独立小窗且做左右/上下分屏，适当放宽一次尺寸以免两侧被挤得过窄
    if (
      wasTargetSingle &&
      side !== 'tab' &&
      !targetFrame.maximized &&
      !targetFrame.snapZone &&
      !(opts && opts.keepTargetSize)
    ) {
      const host = getHostBounds();
      const nextBox = { ...targetFrame.box };
      if (side === 'left' || side === 'right') {
        const wantedW = Math.min(
          Math.max(MIN_WINDOW_WIDTH, host.width - 16),
          Math.max(nextBox.width, Math.min(1080, Math.round(host.width * 0.82)))
        );
        if (wantedW > nextBox.width) {
          nextBox.width = wantedW;
          nextBox.left = Math.max(8, Math.min(nextBox.left, host.width - wantedW - 8));
        }
      } else {
        const wantedH = Math.min(
          Math.max(MIN_WINDOW_HEIGHT, host.height - 16),
          Math.max(nextBox.height, Math.min(720, Math.round(host.height * 0.80)))
        );
        if (wantedH > nextBox.height) {
          nextBox.height = wantedH;
          nextBox.top = Math.max(8, Math.min(nextBox.top, host.height - wantedH - 8));
        }
      }
      applyFrameGeometry(targetFrame, nextBox);
      targetFrame.freeBox = { ...targetFrame.box };
    }

    if (targetFrame.minimized) {
      targetFrame.minimized = false;
      syncFrameStateClasses(targetFrame);
    }

    rebuildFrameDom(targetFrame);

    if (sourceFrame && sourceFrame !== targetFrame) {
      if (!sourceFrame.tree) {
        destroyFrameShellOnly(sourceFrame);
      } else {
        rebuildFrameDom(sourceFrame);
      }
    }

    syncDockBackButtonsAllFrames();
    syncStackOrderAndFocus();
    focusFrame(targetFrame.id);
    renderToolbarStrip();
    syncEmptyDesktopWatermark();
    scheduleSaveWorkspace();

    if (!(opts && opts.silent)) {
      showToast(opts && opts.toastText ? opts.toastText : t('paneDockedToast'));
    }
    return true;
  }

  function detachPaneToNewFrame(panelId, dropBox, opts) {
    if (!DockTree || !panelId) return null;
    const pane = panesMap.get(panelId);
    if (!pane) return null;
    const sourceFrame = pane.frameId ? framesMap.get(pane.frameId) : null;
    if (!sourceFrame || !DockTree.isCompositeTree(sourceFrame.tree)) {
      return sourceFrame;
    }

    const hint = DockTree.findDetachDockHint(sourceFrame.tree, panelId);
    if (hint) {
      pane.homeDock = hint;
    }

    const nextSourceTree = DockTree.removePanelFromTree(sourceFrame.tree, panelId);
    if (!nextSourceTree) return sourceFrame;

    sourceFrame.tree = nextSourceTree;

    const host = getHostBounds();
    let finalBox = dropBox;
    if (!finalBox) {
      const defW = Math.min(Math.max(320, Math.round(sourceFrame.box.width * 0.56)), Math.max(MIN_WINDOW_WIDTH, host.width - 24));
      const defH = Math.min(Math.max(260, Math.round(sourceFrame.box.height * 0.88)), Math.max(MIN_WINDOW_HEIGHT, host.height - 24));
      const candidateLeft = sourceFrame.box.left + Math.min(sourceFrame.box.width - 60, Math.round(sourceFrame.box.width * 0.52));
      const candidateTop = sourceFrame.box.top + 26;
      finalBox = {
        left: Math.max(8, Math.min(candidateLeft, host.width - defW - 8)),
        top: Math.max(8, Math.min(candidateTop, host.height - defH - 8)),
        width: defW,
        height: defH
      };
    }

    const newFrame = createFrameRecord({
      tree: DockTree.makeLeaf([panelId], panelId),
      box: finalBox,
      snapZone: opts && opts.snapZone ? opts.snapZone : null,
      maximized: false,
      minimized: false
    });

    rebuildFrameDom(newFrame);
    rebuildFrameDom(sourceFrame);
    syncDockBackButtonsAllFrames();
    syncStackOrderAndFocus();
    renderToolbarStrip();
    syncEmptyDesktopWatermark();
    scheduleSaveWorkspace();

    if (!(opts && opts.silent)) {
      showToast(t('paneDetachedToast'));
    }
    return newFrame;
  }

  function dockBackPane(panelId) {
    const pane = panesMap.get(panelId);
    if (!pane || !canPaneDockBack(pane)) return false;
    const hint = resolveEffectiveHomeDock(pane);
    if (!hint) return false;
    return dockPaneIntoTarget(panelId, hint.targetId, hint.side, hint.ratio, {
      toastText: t('paneDockedBackToast')
    });
  }

  /**
   * 8 向边框与角落自由缩放引擎（PointerEvent + 物理像素取整，对边严格锚定不漂移）
   */
  function startFrameResizeGesture(ev, frame, dir, handleEl) {
    if (layoutLocked) return;
    if (ev.button !== 0) return;
    ev.preventDefault();
    ev.stopPropagation();

    focusFrame(frame.id);

    if (frame.maximized || frame.snapZone) {
      frame.maximized = false;
      frame.snapZone = null;
      syncFrameStateClasses(frame);
    }

    const startClientX = ev.clientX;
    const startClientY = ev.clientY;
    const startLeft = frame.box.left;
    const startTop = frame.box.top;
    const startWidth = frame.box.width;
    const startHeight = frame.box.height;
    const startRight = startLeft + startWidth;
    const startBottom = startTop + startHeight;

    const cursorStyle = window.getComputedStyle(handleEl).cursor || 'nwse-resize';
    beginGlobalDragShield('window-resize', cursorStyle);

    const pointerId = ev.pointerId;
    if (handleEl && typeof handleEl.setPointerCapture === 'function') {
      try {
        handleEl.setPointerCapture(pointerId);
      } catch (_) {}
    }

    const onMove = function (moveEv) {
      if (typeof pointerId === 'number' && typeof moveEv.pointerId === 'number' && moveEv.pointerId !== pointerId) {
        return;
      }
      const dx = moveEv.clientX - startClientX;
      const dy = moveEv.clientY - startClientY;
      const host = getHostBounds();

      let nextLeft = startLeft;
      let nextTop = startTop;
      let nextWidth = startWidth;
      let nextHeight = startHeight;

      if (dir.indexOf('e') >= 0) {
        const maxW = Math.max(MIN_WINDOW_WIDTH, host.width - startLeft + 240);
        nextWidth = Math.max(MIN_WINDOW_WIDTH, Math.min(maxW, startWidth + dx));
      } else if (dir.indexOf('w') >= 0) {
        const maxLeft = startRight - MIN_WINDOW_WIDTH;
        nextLeft = Math.max(-240, Math.min(maxLeft, startLeft + dx));
        nextWidth = startRight - nextLeft;
      }

      if (dir.indexOf('s') >= 0) {
        const maxH = Math.max(MIN_WINDOW_HEIGHT, host.height - startTop + 240);
        nextHeight = Math.max(MIN_WINDOW_HEIGHT, Math.min(maxH, startHeight + dy));
      } else if (dir.indexOf('n') >= 0) {
        const maxTop = startBottom - MIN_WINDOW_HEIGHT;
        nextTop = Math.max(0, Math.min(maxTop, startTop + dy));
        nextHeight = startBottom - nextTop;
      }

      applyFrameGeometry(frame, {
        left: nextLeft,
        top: nextTop,
        width: nextWidth,
        height: nextHeight
      });
    };

    const onUp = function (upEv) {
      if (upEv && typeof pointerId === 'number' && typeof upEv.pointerId === 'number' && upEv.pointerId !== pointerId) {
        return;
      }
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onUp, true);
      if (handleEl && typeof handleEl.releasePointerCapture === 'function') {
        try {
          handleEl.releasePointerCapture(pointerId);
        } catch (_) {}
      }
      frame.freeBox = { ...frame.box };
      endGlobalDragShield('window-resize');
      scheduleSaveWorkspace();
    };

    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
  }

  function attachDragKeyListeners(handler) {
    const targets = [window];
    panesMap.forEach(function (p) {
      try {
        const cw = p && p.iframe && p.iframe.contentWindow;
        if (cw && cw !== window && targets.indexOf(cw) < 0) {
          targets.push(cw);
        }
      } catch (_) {}
    });
    targets.forEach(function (win) {
      try {
        win.addEventListener('keydown', handler, true);
        win.addEventListener('keyup', handler, true);
      } catch (_) {}
    });
    try {
      window.focus();
    } catch (_) {}
    return function detachDragKeyListeners() {
      targets.forEach(function (win) {
        try {
          win.removeEventListener('keydown', handler, true);
          win.removeEventListener('keyup', handler, true);
        } catch (_) {}
      });
    };
  }

  /**
   * Windows 11 风格窗口移动 + 大屏幕边缘半屏/四分屏 Aero Snap + 单窗格磁吸拼合到其他窗口
   * 支持：
   * - 窗顶悬浮条 / 窄标题栏直接起拖
   * - 同源 iframe 顶栏空白 / 正文留白 / Alt+左键任意处无缝移交起拖
   * - 拖拽中实时按住/松开 Shift 立即取消/恢复合并与边缘吸附（方便自由叠放窗口）
   */
  function startFrameMoveGesture(ev, frame, gestureOpts) {
    if (layoutLocked) return;
    const isHandoff = Boolean(gestureOpts && gestureOpts.fromIframe);
    if (!isHandoff) {
      if (ev.button !== 0) return;
      if (ev.target && typeof ev.target.closest === 'function' && ev.target.closest('button')) {
        return;
      }
      ev.preventDefault();
      ev.stopPropagation();
    }

    focusFrame(frame.id);

    const sourceWindow =
      gestureOpts && gestureOpts.sourceWindow && gestureOpts.sourceWindow !== window
        ? gestureOpts.sourceWindow
        : null;
    const sourceIframe = gestureOpts && gestureOpts.sourceIframe ? gestureOpts.sourceIframe : null;

    const startClientX =
      gestureOpts && Number.isFinite(gestureOpts.startClientX)
        ? gestureOpts.startClientX
        : ev.clientX;
    const startClientY =
      gestureOpts && Number.isFinite(gestureOpts.startClientY)
        ? gestureOpts.startClientY
        : ev.clientY;
    let lastClientX =
      gestureOpts && Number.isFinite(gestureOpts.currentClientX)
        ? gestureOpts.currentClientX
        : startClientX;
    let lastClientY =
      gestureOpts && Number.isFinite(gestureOpts.currentClientY)
        ? gestureOpts.currentClientY
        : startClientY;

    let baseBox = { ...frame.box };
    const wasSnappedOrMax = Boolean(frame.snapZone || frame.maximized);
    let hasUnsnapped = !wasSnappedOrMax;
    let hasMovedEnough = Boolean(gestureOpts && gestureOpts.alreadyMoved);
    const activePointerId = typeof ev.pointerId === 'number' ? ev.pointerId : null;
    const isTouchDrag = Boolean(ev && ev.pointerType && ev.pointerType !== 'mouse');
    let shiftHeld = Boolean(ev && ev.shiftKey);
    let touchSuppressLocked = false;
    let activeSnapZone = null;
    let activeDockDrop = null;
    let finished = false;

    const singlePaneIds = DockTree ? DockTree.collectPanelIds(frame.tree) : [];
    const canDockWholeFrame = singlePaneIds.length === 1;

    function isDockSnapSuppressed() {
      return Boolean(shiftHeld || touchSuppressLocked);
    }

    const touchHoldCtrl = createTouchHoldCancelController({
      enabled: isTouchDrag,
      onTriggered: function () {
        touchSuppressLocked = true;
        refreshPreviews(lastClientX, lastClientY);
      }
    });

    beginGlobalDragShield('window-move', 'move');

    function resolveParentCoords(pointerEv) {
      if (sourceWindow && sourceIframe && pointerEv.view === sourceWindow) {
        const ir = sourceIframe.getBoundingClientRect();
        return {
          x: ir.left + pointerEv.clientX,
          y: ir.top + pointerEv.clientY
        };
      }
      return {
        x: pointerEv.clientX,
        y: pointerEv.clientY
      };
    }

    function refreshPreviews(parentX, parentY) {
      if (isDockSnapSuppressed() || !hasMovedEnough) {
        activeSnapZone = null;
        activeDockDrop = null;
        showSnapPreview(null);
        showDockPreview(null);
        touchHoldCtrl.update(null, '', parentX, parentY);
        return;
      }

      activeSnapZone = resolveBigScreenSnapZone(parentX, parentY);
      if (activeSnapZone) {
        activeDockDrop = null;
        showDockPreview(null);
        showSnapPreview(activeSnapZone, isTouchDrag);
        touchHoldCtrl.update('snap', 'snap:' + activeSnapZone.name, parentX, parentY);
      } else if (canDockWholeFrame) {
        showSnapPreview(null);
        activeDockDrop = findDockTargetAtPoint(
          parentX,
          parentY,
          frame.id,
          singlePaneIds[0]
        );
        showDockPreview(activeDockDrop, isTouchDrag);
        if (activeDockDrop) {
          touchHoldCtrl.update(
            'dock',
            'dock:' + activeDockDrop.targetPanelId + ':' + activeDockDrop.side,
            parentX,
            parentY
          );
        } else {
          touchHoldCtrl.update(null, '', parentX, parentY);
        }
      } else {
        activeDockDrop = null;
        showDockPreview(null);
        showSnapPreview(null);
        touchHoldCtrl.update(null, '', parentX, parentY);
      }
    }

    function applyMoveAt(parentX, parentY, nextShiftHeld) {
      lastClientX = parentX;
      lastClientY = parentY;
      shiftHeld = Boolean(nextShiftHeld);

      const dx = parentX - startClientX;
      const dy = parentY - startClientY;
      if (!hasMovedEnough && dx * dx + dy * dy > 25) {
        hasMovedEnough = true;
      }

      if (!hasUnsnapped) {
        if (!hasMovedEnough) return;
        hasUnsnapped = true;
        const host = getHostBounds();
        const saved = frame.freeBox || computeDefaultFloatingBox(0);
        const restoredW = Math.min(saved.width, Math.round(host.width * 0.92));
        const restoredH = Math.min(saved.height, Math.round(host.height * 0.92));
        const ratioX = Math.max(
          0.15,
          Math.min(0.85, (startClientX - host.left - baseBox.left) / Math.max(1, baseBox.width))
        );
        const anchorLeft = startClientX - host.left - restoredW * ratioX;
        const anchorTop = Math.max(0, startClientY - host.top - 10);

        frame.maximized = false;
        frame.snapZone = null;
        syncFrameStateClasses(frame);

        baseBox = {
          left: anchorLeft,
          top: anchorTop,
          width: restoredW,
          height: restoredH
        };
      }

      const host = getHostBounds();
      const minVisW = 90;
      const minVisH = 28;
      const nextLeft = Math.max(
        -baseBox.width + minVisW,
        Math.min(host.width - minVisW, baseBox.left + dx)
      );
      const nextTop = Math.max(0, Math.min(host.height - minVisH, baseBox.top + dy));

      applyFrameGeometry(frame, {
        left: nextLeft,
        top: nextTop,
        width: baseBox.width,
        height: baseBox.height
      });

      refreshPreviews(parentX, parentY);
    }

    const onMove = function (moveEv) {
      if (finished) return;
      if (activePointerId !== null && typeof moveEv.pointerId === 'number' && moveEv.pointerId !== activePointerId) {
        return;
      }
      if (!isTouchDrag && typeof moveEv.buttons === 'number' && (moveEv.buttons & 1) === 0) {
        onUp();
        return;
      }
      const pt = resolveParentCoords(moveEv);
      applyMoveAt(pt.x, pt.y, moveEv.shiftKey);
    };

    const onKeyChange = function (keyEv) {
      if (finished) return;
      const nextShift = Boolean(keyEv.shiftKey);
      if (nextShift !== shiftHeld) {
        shiftHeld = nextShift;
        refreshPreviews(lastClientX, lastClientY);
      }
    };

    const onUp = function (upEv) {
      if (finished) return;
      if (upEv && activePointerId !== null && typeof upEv.pointerId === 'number' && upEv.pointerId !== activePointerId) {
        return;
      }
      finished = true;

      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onUp, true);
      detachMoveKeys();
      if (sourceWindow) {
        try {
          sourceWindow.removeEventListener('pointermove', onMove, true);
          sourceWindow.removeEventListener('pointerup', onUp, true);
          sourceWindow.removeEventListener('pointercancel', onUp, true);
        } catch (_) {}
      }

      touchHoldCtrl.cancel();
      showSnapPreview(null);
      showDockPreview(null);
      endGlobalDragShield('window-move');

      const suppressed = isDockSnapSuppressed();
      if (!suppressed && activeDockDrop && canDockWholeFrame) {
        dockPaneIntoTarget(
          singlePaneIds[0],
          activeDockDrop.targetPanelId,
          activeDockDrop.side,
          0.5
        );
        return;
      }

      if (!suppressed && activeSnapZone) {
        frame.freeBox = {
          left: baseBox.left,
          top: baseBox.top,
          width: baseBox.width,
          height: baseBox.height
        };
        frame.maximized = false;
        frame.snapZone = activeSnapZone.name;
        applyFrameGeometry(frame, activeSnapZone);
        syncFrameStateClasses(frame);
      } else if (hasUnsnapped) {
        frame.freeBox = { ...frame.box };
      }

      scheduleSaveWorkspace();
    };

    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
    const detachMoveKeys = attachDragKeyListeners(onKeyChange);
    if (sourceWindow) {
      try {
        sourceWindow.addEventListener('pointermove', onMove, true);
        sourceWindow.addEventListener('pointerup', onUp, true);
        sourceWindow.addEventListener('pointercancel', onUp, true);
      } catch (_) {}
    }

    if (isHandoff && hasMovedEnough) {
      applyMoveAt(lastClientX, lastClientY, shiftHeld);
    }
  }

  /**
   * 复合窗口内窗格拖出（≡ 手柄 / 标签页撕离）：
   * - 拖动超过 6px 立即展示半透明窗口虚影（实时跟随光标并精确预示独立窗口落点与尺寸）；
   * - 拖到其他窗格的 5 区磁吸热区 -> 重新分屏或合并为标签页（虚影收拢为光标随行标题标签，按住 Shift 取消合并并恢复整窗虚影）；
   * - 拖到大屏四边 -> 拆出并直接半屏吸附（按住 Shift 取消吸附）；
   * - 拖到空白桌面 -> 按虚影完全一致的像素位置拆出为独立浮动窗口；
   * - 点击 ≡（位移 <= 6px）-> 一键拆出为并排独立窗口。
   */
  function startPaneDetachDragGesture(ev, pane, sourceFrame, opts) {
    if (layoutLocked) return;
    if (ev.button !== 0) return;
    ev.preventDefault();
    ev.stopPropagation();

    focusFrame(sourceFrame.id);

    const startClientX = ev.clientX;
    const startClientY = ev.clientY;
    let lastClientX = startClientX;
    let lastClientY = startClientY;
    let dragged = false;
    let finished = false;
    const activePointerId = typeof ev.pointerId === 'number' ? ev.pointerId : null;
    const isTouchDrag = Boolean(ev && ev.pointerType && ev.pointerType !== 'mouse');
    let shiftHeld = Boolean(ev.shiftKey);
    let touchSuppressLocked = false;
    let activeDockDrop = null;
    let activeSnapZone = null;

    function isDockSnapSuppressed() {
      return Boolean(shiftHeld || touchSuppressLocked);
    }

    const touchHoldCtrl = createTouchHoldCancelController({
      enabled: isTouchDrag,
      onTriggered: function () {
        touchSuppressLocked = true;
        refreshDetachPreviews(lastClientX, lastClientY);
      }
    });

    const initialPaneRect = pane.contentEl.getBoundingClientRect();
    const initialHost = getHostBounds();
    const ghostW = Math.max(
      MIN_WINDOW_WIDTH,
      Math.min(Math.round(initialPaneRect.width || 520), Math.max(MIN_WINDOW_WIDTH, initialHost.width - 24))
    );
    const ghostH = Math.max(
      MIN_WINDOW_HEIGHT,
      Math.min(Math.round(initialPaneRect.height || 480), Math.max(MIN_WINDOW_HEIGHT, initialHost.height - 24))
    );
    const grabOffsetX = Math.max(
      48,
      Math.min(ghostW - 48, Math.round(startClientX - initialPaneRect.left))
    );
    const ghostTitle = pane.title || pane.id;
    const ghostHint = t('detachGhostHint');
    let sourceTabEl = null;

    function computeDetachDropBox(clientX, clientY) {
      const host = getHostBounds();
      const w = Math.min(ghostW, Math.max(MIN_WINDOW_WIDTH, host.width - 16));
      const h = Math.min(ghostH, Math.max(MIN_WINDOW_HEIGHT, host.height - 16));
      const maxLeft = Math.max(8, host.width - w - 8);
      const maxTop = Math.max(8, host.height - h - 8);
      const left = Math.max(
        8,
        Math.min(maxLeft, Math.round(clientX - host.left - grabOffsetX))
      );
      const top = Math.max(
        8,
        Math.min(maxTop, Math.round(clientY - host.top - 14))
      );
      return { left: left, top: top, width: w, height: h };
    }

    function setDetachingSourceVisual(active) {
      if (pane && pane.contentEl) {
        pane.contentEl.classList.toggle('is-detaching', active);
      }
      if (active) {
        sourceTabEl =
          sourceFrame && sourceFrame.bodyEl
            ? sourceFrame.bodyEl.querySelector('.omni-tab-item[data-tab-panel-id="' + pane.id + '"]')
            : null;
        if (sourceTabEl) sourceTabEl.classList.add('is-detaching');
      } else if (sourceTabEl) {
        sourceTabEl.classList.remove('is-detaching');
        sourceTabEl = null;
      }
    }

    function refreshDetachPreviews(clientX, clientY) {
      if (!dragged) return;
      const host = getHostBounds();

      if (isDockSnapSuppressed()) {
        activeDockDrop = null;
        activeSnapZone = null;
        showDockPreview(null);
        showSnapPreview(null);
        touchHoldCtrl.update(null, '', clientX, clientY);
        const dropBox = computeDetachDropBox(clientX, clientY);
        showDetachGhost({
          compact: false,
          title: ghostTitle,
          badge: ghostHint,
          left: dropBox.left,
          top: dropBox.top,
          width: dropBox.width,
          height: dropBox.height
        });
        return;
      }

      activeSnapZone = resolveBigScreenSnapZone(clientX, clientY);
      if (activeSnapZone) {
        activeDockDrop = null;
        showDockPreview(null);
        showSnapPreview(activeSnapZone, isTouchDrag);
        touchHoldCtrl.update('snap', 'snap:' + activeSnapZone.name, clientX, clientY);
        showDetachGhost({
          compact: true,
          title: ghostTitle,
          left: Math.max(8, Math.min(host.width - 140, clientX - host.left + 14)),
          top: Math.max(8, Math.min(host.height - 34, clientY - host.top + 14))
        });
        return;
      }

      showSnapPreview(null);
      activeDockDrop = findDockTargetAtPoint(clientX, clientY, null, pane.id);
      showDockPreview(activeDockDrop, isTouchDrag);
      if (activeDockDrop) {
        touchHoldCtrl.update(
          'dock',
          'dock:' + activeDockDrop.targetPanelId + ':' + activeDockDrop.side,
          clientX,
          clientY
        );
        showDetachGhost({
          compact: true,
          title: ghostTitle,
          left: Math.max(8, Math.min(host.width - 140, clientX - host.left + 14)),
          top: Math.max(8, Math.min(host.height - 34, clientY - host.top + 14))
        });
      } else {
        touchHoldCtrl.update(null, '', clientX, clientY);
        const dropBox = computeDetachDropBox(clientX, clientY);
        showDetachGhost({
          compact: false,
          title: ghostTitle,
          badge: ghostHint,
          left: dropBox.left,
          top: dropBox.top,
          width: dropBox.width,
          height: dropBox.height
        });
      }
    }

    const onMove = function (moveEv) {
      if (finished) return;
      if (activePointerId !== null && typeof moveEv.pointerId === 'number' && moveEv.pointerId !== activePointerId) {
        return;
      }
      if (!isTouchDrag && typeof moveEv.buttons === 'number' && (moveEv.buttons & 1) === 0) {
        onUp(moveEv);
        return;
      }
      lastClientX = moveEv.clientX;
      lastClientY = moveEv.clientY;
      shiftHeld = Boolean(moveEv.shiftKey);

      const dx = moveEv.clientX - startClientX;
      const dy = moveEv.clientY - startClientY;
      if (!dragged) {
        if (dx * dx + dy * dy <= 36) return;
        dragged = true;
        setDetachingSourceVisual(true);
        beginGlobalDragShield('pane-detach', 'grabbing');
      }

      refreshDetachPreviews(moveEv.clientX, moveEv.clientY);
    };

    const onKeyChange = function (keyEv) {
      if (finished) return;
      const nextShift = Boolean(keyEv.shiftKey);
      if (nextShift !== shiftHeld) {
        shiftHeld = nextShift;
        refreshDetachPreviews(lastClientX, lastClientY);
      }
    };

    const onUp = function (upEv) {
      if (finished) return;
      if (upEv && activePointerId !== null && typeof upEv.pointerId === 'number' && upEv.pointerId !== activePointerId) {
        return;
      }
      finished = true;

      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onUp, true);
      detachPaneKeys();

      touchHoldCtrl.cancel();
      showDockPreview(null);
      showSnapPreview(null);
      showDetachGhost(null);
      setDetachingSourceVisual(false);
      document.body.classList.remove('is-pointer-armed');
      if (dragged) {
        endGlobalDragShield('pane-detach');
      }

      if (!dragged) {
        if (opts && opts.onClickWithoutDrag) {
          opts.onClickWithoutDrag();
        }
        return;
      }

      const suppressed = isDockSnapSuppressed();
      if (!suppressed && activeDockDrop) {
        dockPaneIntoTarget(pane.id, activeDockDrop.targetPanelId, activeDockDrop.side, 0.5);
        return;
      }

      if (!suppressed && activeSnapZone) {
        detachPaneToNewFrame(pane.id, activeSnapZone, { snapZone: activeSnapZone.name });
        return;
      }

      const endX = upEv && Number.isFinite(upEv.clientX) ? upEv.clientX : lastClientX;
      const endY = upEv && Number.isFinite(upEv.clientY) ? upEv.clientY : lastClientY;
      detachPaneToNewFrame(pane.id, computeDetachDropBox(endX, endY));
    };

    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
    const detachPaneKeys = attachDragKeyListeners(onKeyChange);
    document.body.classList.add('is-pointer-armed');
  }

  /**
   * 复合分屏分割线拖拽（零 iframe 重载，60fps 实时更新 flexBasis + ratio）
   */
  function startSplitSashDragGesture(ev, frame, splitNode, branchEl, slotFirstEl, sashEl) {
    if (layoutLocked) return;
    if (ev.button !== 0) return;
    if (ev.target && typeof ev.target.closest === 'function' && ev.target.closest('button')) {
      return;
    }

    ev.preventDefault();
    ev.stopPropagation();
    focusFrame(frame.id);

    const isHorizontal = splitNode.direction !== 'vertical';
    const branchRect = branchEl.getBoundingClientRect();
    const totalSize = isHorizontal ? branchRect.width : branchRect.height;
    if (totalSize < 40) return;

    const activePointerId = typeof ev.pointerId === 'number' ? ev.pointerId : null;
    sashEl.classList.add('is-dragging');
    beginGlobalDragShield('split-sash', isHorizontal ? 'ew-resize' : 'ns-resize');

    const onMove = function (moveEv) {
      if (activePointerId !== null && typeof moveEv.pointerId === 'number' && moveEv.pointerId !== activePointerId) {
        return;
      }
      const pos = isHorizontal
        ? moveEv.clientX - branchRect.left
        : moveEv.clientY - branchRect.top;
      const nextRatio = DockTree.clampRatio(pos / totalSize, splitNode.ratio);
      splitNode.ratio = nextRatio;
      slotFirstEl.style.flexBasis = (nextRatio * 100).toFixed(3) + '%';
    };

    const onUp = function (upEv) {
      if (upEv && activePointerId !== null && typeof upEv.pointerId === 'number' && upEv.pointerId !== activePointerId) {
        return;
      }
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onUp, true);
      sashEl.classList.remove('is-dragging');
      endGlobalDragShield('split-sash');
      scheduleSaveWorkspace();
    };

    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
  }

  /* ==========================================================================
     方案 A：RimWorld 同构「子页面顶栏 + 空白区智能拖曳」（零改动适配任意宽/高子面板）
     - 顶栏识别：语义 <header> / [role="banner"|"toolbar"] / [data-omni-drag] / 顶部非滚动结构条（自适应单/双行高度与任意面板宽度）
     - 控件保护：按钮、链接、输入控件、Canvas、滚动条、cursor:pointer 等交互元素始终优先
     - 划词保护：正文区精准检测字符字形框，踩中文字保留复制，点中留白/背景即可拖窗
     - 逃生舱：Alt + 左键任意处（含 Canvas 与按钮）无条件拖窗
     ========================================================================== */
  const INTERACTIVE_TAGS = new Set([
    'BUTTON', 'A', 'INPUT', 'TEXTAREA', 'SELECT', 'OPTION', 'OPTGROUP',
    'LABEL', 'SUMMARY', 'DETAILS', 'CANVAS', 'VIDEO', 'AUDIO',
    'IFRAME', 'OBJECT', 'EMBED', 'METER', 'PROGRESS'
  ]);
  const INTERACTIVE_ROLES = new Set([
    'button', 'link', 'menuitem', 'menuitemcheckbox', 'menuitemradio',
    'tab', 'switch', 'checkbox', 'radio', 'slider', 'spinbutton',
    'textbox', 'searchbox', 'combobox', 'listbox', 'option', 'scrollbar'
  ]);
  const HEADER_NAME_RE = /(?:^|[-_\s])(header|hdr|topbar|top-bar|toolbar|titlebar|title-bar|panel-head|studio-head|wall-head)(?:$|[-_\s])/i;
  const HEADER_EXCLUDED_TAGS = new Set(['MAIN', 'ARTICLE', 'FORM', 'UL', 'OL', 'TABLE', 'TBODY', 'CANVAS', 'ASIDE']);

  function isLikelyPanelHeaderContainer(cw, el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName;
    if (!tag || tag === 'HTML' || tag === 'BODY' || HEADER_EXCLUDED_TAGS.has(tag)) return false;
    if (el.hasAttribute('data-omni-no-drag')) return false;

    const rect = el.getBoundingClientRect();
    const vw = cw.innerWidth || 1;
    const vh = cw.innerHeight || 1;
    if (rect.width < Math.min(120, vw * 0.55) || rect.height < 18) return false;
    if (rect.top > 16 || rect.height > 140 || rect.height >= vh * 0.45) return false;
    if (el.scrollHeight > el.clientHeight + 4) return false;

    if (el.hasAttribute('data-omni-drag')) return true;
    const role = (el.getAttribute('role') || '').trim().toLowerCase();
    if (tag === 'HEADER' || role === 'banner' || role === 'toolbar') {
      return rect.width >= vw * 0.5;
    }

    const idAndCls = (el.id || '') + ' ' + (typeof el.className === 'string' ? el.className : '');
    if (HEADER_NAME_RE.test(idAndCls) && rect.width >= vw * 0.55) {
      return true;
    }

    if (rect.top <= 8 && rect.height <= 96 && rect.width >= vw * 0.65) {
      const cs = cw.getComputedStyle(el);
      if (
        cs.flexShrink === '0' ||
        parseFloat(cs.borderBottomWidth) > 0 ||
        cs.position === 'sticky' ||
        cs.position === 'fixed'
      ) {
        return true;
      }
    }
    return false;
  }

  function installIframeDragAffordance(cw) {
    try {
      const doc = cw && cw.document;
      if (!doc || !doc.documentElement) return;

      if (layoutLocked) {
        doc.documentElement.setAttribute('data-omni-layout-locked', 'true');
      } else {
        doc.documentElement.removeAttribute('data-omni-layout-locked');
      }

      const styleId = 'omniscreen-drag-affordance';
      if (doc.head && !doc.getElementById(styleId)) {
        const st = doc.createElement('style');
        st.id = styleId;
        st.textContent =
          '[data-omni-drag-header="1"]:not([data-omni-no-drag]), [data-omni-drag]:not([data-omni-no-drag]) { cursor: grab; user-select: none; -webkit-user-select: none; }\n' +
          '[data-omni-layout-locked="true"] [data-omni-drag-header="1"], [data-omni-layout-locked="true"] [data-omni-drag] { cursor: auto; }\n' +
          ':is([data-omni-drag-header="1"], [data-omni-drag]) :is(button, a, select, summary, [role="button"], [role="tab"], [role="link"]) { cursor: pointer; }\n' +
          ':is([data-omni-drag-header="1"], [data-omni-drag]) :is(button:disabled, [aria-disabled="true"]) { cursor: not-allowed; }\n' +
          ':is([data-omni-drag-header="1"], [data-omni-drag]) :is(input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]), textarea, [contenteditable="true"]) { cursor: text; user-select: text; -webkit-user-select: text; }\n' +
          ':is([data-omni-drag-header="1"], [data-omni-drag]) [data-omni-no-drag] { cursor: auto; user-select: auto; -webkit-user-select: auto; }\n' +
          '[data-omni-corner-inset="1"] { padding-right: var(--omni-corner-pad-right) !important; box-sizing: border-box; }\n';
        doc.head.appendChild(st);
      }

      if (!doc.body) return;
      const candidates = doc.body.querySelectorAll('header, [role="banner"], [role="toolbar"], [data-omni-drag]');
      let tagged = 0;
      for (let i = 0; i < candidates.length; i++) {
        const el = candidates[i];
        if (isLikelyPanelHeaderContainer(cw, el)) {
          el.setAttribute('data-omni-drag-header', '1');
          tagged++;
        }
      }
      if (tagged === 0) {
        const topEls = doc.body.querySelectorAll('div, nav, section');
        const limit = Math.min(topEls.length, 40);
        for (let j = 0; j < limit; j++) {
          const el = topEls[j];
          if (isLikelyPanelHeaderContainer(cw, el)) {
            el.setAttribute('data-omni-drag-header', '1');
            break;
          }
        }
      }
    } catch (_) {}
  }

  function isPointOnScrollbar(cw, targetEl, clientX, clientY) {
    const doc = cw.document;
    const scroller = doc.scrollingElement || doc.documentElement;
    let cur = targetEl;
    while (cur && cur.nodeType === 1) {
      const isRoot = cur === doc.documentElement || cur === doc.body || cur === scroller;
      const cs = cw.getComputedStyle(cur);
      const canScrollY =
        (isRoot || cs.overflowY === 'auto' || cs.overflowY === 'scroll') &&
        cur.scrollHeight > cur.clientHeight + 1;
      const canScrollX =
        (isRoot || cs.overflowX === 'auto' || cs.overflowX === 'scroll') &&
        cur.scrollWidth > cur.clientWidth + 1;

      if (canScrollY || canScrollX) {
        const r = isRoot
          ? { right: cw.innerWidth, bottom: cw.innerHeight }
          : cur.getBoundingClientRect();
        if (canScrollY && clientX >= r.right - 18 && clientX <= r.right + 2) {
          return true;
        }
        if (canScrollX && clientY >= r.bottom - 18 && clientY <= r.bottom + 2) {
          return true;
        }
      }
      cur = cur.parentElement;
    }
    return false;
  }

  function isPointOnSelectableText(cw, targetEl, clientX, clientY) {
    const doc = cw.document;
    if (!targetEl) return false;
    try {
      const targetCs = cw.getComputedStyle(targetEl);
      const us = targetCs.userSelect || targetCs.webkitUserSelect || '';
      if (us === 'none') return false;

      let textNode = null;
      let offset = 0;
      if (typeof doc.caretPositionFromPoint === 'function') {
        const pos = doc.caretPositionFromPoint(clientX, clientY);
        if (pos && pos.offsetNode) {
          textNode = pos.offsetNode;
          offset = pos.offset || 0;
        }
      } else if (typeof doc.caretRangeFromPoint === 'function') {
        const rng = doc.caretRangeFromPoint(clientX, clientY);
        if (rng && rng.startContainer) {
          textNode = rng.startContainer;
          offset = rng.startOffset || 0;
        }
      }

      if (!textNode || textNode.nodeType !== 3) return false;
      const str = textNode.nodeValue || '';
      if (!str.trim()) return false;

      const parentEl = textNode.parentElement;
      if (parentEl) {
        const pcs = cw.getComputedStyle(parentEl);
        const pus = pcs.userSelect || pcs.webkitUserSelect || '';
        if (pus === 'none') return false;
      }

      const len = str.length;
      const probeIndices = [];
      if (offset > 0) probeIndices.push(offset - 1);
      if (offset < len) probeIndices.push(offset);

      const range = doc.createRange();
      for (let i = 0; i < probeIndices.length; i++) {
        const idx = probeIndices[i];
        const ch = str.charAt(idx);
        if (!ch || /^\s$/.test(ch)) continue;
        range.setStart(textNode, idx);
        range.setEnd(textNode, idx + 1);
        const rects = range.getClientRects();
        for (let j = 0; j < rects.length; j++) {
          const r = rects[j];
          if (r.width <= 0 || r.height <= 0) continue;
          if (
            clientX >= r.left - 4 &&
            clientX <= r.right + 4 &&
            clientY >= r.top - 2 &&
            clientY <= r.bottom + 2
          ) {
            return true;
          }
        }
      }
    } catch (_) {}
    return false;
  }

  function classifyIframeDragCandidate(cw, ev) {
    if (!cw || !cw.document || !ev) return null;
    const targetEl =
      ev.target && ev.target.nodeType === 1
        ? ev.target
        : ev.target && ev.target.parentElement;
    if (!targetEl) return null;

    if (isPointOnScrollbar(cw, targetEl, ev.clientX, ev.clientY)) {
      return null;
    }

    let explicitDragEl = null;
    let headerEl = null;
    const inOwnDragHost = Boolean(
      targetEl.closest && targetEl.closest('[data-omni-drag-header="1"], [data-omni-drag]')
    );
    let cur = targetEl;
    while (cur && cur.nodeType === 1 && cur !== cw.document.documentElement) {
      if (cur.hasAttribute('data-omni-no-drag')) {
        return null;
      }
      if (INTERACTIVE_TAGS.has(cur.tagName)) {
        return null;
      }
      const role = (cur.getAttribute('role') || '').trim().toLowerCase();
      if (role && INTERACTIVE_ROLES.has(role)) {
        return null;
      }
      if (cur.isContentEditable || cur.getAttribute('draggable') === 'true') {
        return null;
      }

      const cs = cw.getComputedStyle(cur);
      const cursor = (cs.cursor || '').trim().toLowerCase();
      if (
        cursor === 'pointer' ||
        cursor === 'text' ||
        cursor === 'crosshair' ||
        cursor === 'zoom-in' ||
        cursor === 'zoom-out' ||
        cursor.indexOf('resize') >= 0
      ) {
        return null;
      }

      if (!explicitDragEl && cur.hasAttribute('data-omni-drag')) {
        explicitDragEl = cur;
      }
      if (!headerEl && (cur.getAttribute('data-omni-drag-header') === '1' || isLikelyPanelHeaderContainer(cw, cur))) {
        headerEl = cur;
      }

      if (!inOwnDragHost && !headerEl && (cursor === 'grab' || cursor === 'grabbing' || cursor === 'move')) {
        return null;
      }

      cur = cur.parentElement;
    }

    if (explicitDragEl) return 'explicit';
    if (headerEl) {
      if (headerEl.getAttribute('data-omni-drag-header') !== '1') {
        headerEl.setAttribute('data-omni-drag-header', '1');
      }
      return 'header';
    }

    if (isPointOnSelectableText(cw, targetEl, ev.clientX, ev.clientY)) {
      return null;
    }
    return 'blank';
  }

  /**
   * 复合分屏单窗格右上角 ≡ 拖出手柄自动避让与垂直居中（零协议改动）：
   * - 在子页面已检测到的顶栏首行右侧自动预留 40px 空间，将原右侧按钮平滑左移，杜绝与 ≡ 重叠；
   * - 按顶栏首行实际渲染高度将 ≡ 精准垂直居中；
   * - 拆离为独立窗或合并进多标签页时立即清除内边距覆写，100% 恢复子页面原样。
   */
  function clearPaneCornerInset(pane) {
    if (!pane || !pane.iframe) return;
    try {
      const doc = pane.iframe.contentWindow && pane.iframe.contentWindow.document;
      if (!doc) return;
      doc.querySelectorAll('[data-omni-corner-inset="1"]').forEach(function (el) {
        el.removeAttribute('data-omni-corner-inset');
        el.style.removeProperty('--omni-corner-pad-right');
      });
    } catch (_) {}
  }

  function findPrimaryHeaderForCornerTools(cw) {
    const doc = cw && cw.document;
    if (!doc || !doc.body) return null;
    let headerEl = doc.body.querySelector('[data-omni-drag-header="1"]');
    if (!headerEl) {
      installIframeDragAffordance(cw);
      headerEl = doc.body.querySelector('[data-omni-drag-header="1"]');
    }
    if (!headerEl || !isLikelyPanelHeaderContainer(cw, headerEl)) return null;
    return headerEl;
  }

  function resolveHeaderInsetAndFirstRow(cw, headerEl) {
    const hRect = headerEl.getBoundingClientRect();
    if (hRect.width <= 0 || hRect.height <= 0) return null;

    const visibleChildren = [];
    for (let i = 0; i < headerEl.children.length; i++) {
      const child = headerEl.children[i];
      if (!child || child.nodeType !== 1) continue;
      const cr = child.getBoundingClientRect();
      if (cr.width > 0 && cr.height >= 12) {
        visibleChildren.push({ el: child, rect: cr });
      }
    }

    const hCs = cw.getComputedStyle(headerEl);
    const isStackedColumn =
      (visibleChildren.length >= 1 && hCs.flexDirection === 'column') ||
      (visibleChildren.length >= 2 &&
        (hCs.display === 'block' || hCs.display === 'grid') &&
        visibleChildren[1].rect.top >= visibleChildren[0].rect.bottom - 2);

    if (isStackedColumn) {
      const firstRow = visibleChildren[0];
      return {
        insetEl: firstRow.el,
        measureRowRect: function () {
          return firstRow.el.getBoundingClientRect();
        }
      };
    }

    return {
      insetEl: headerEl,
      measureRowRect: function () {
        const curRect = headerEl.getBoundingClientRect();
        if (curRect.height <= 48 || visibleChildren.length === 0) {
          return curRect;
        }
        let minTop = Infinity;
        let maxBottom = -Infinity;
        for (let j = 0; j < headerEl.children.length; j++) {
          const c = headerEl.children[j];
          if (!c || c.nodeType !== 1) continue;
          const r = c.getBoundingClientRect();
          if (r.width <= 0 || r.height < 12) continue;
          if (r.top <= curRect.top + 16) {
            if (r.top < minTop) minTop = r.top;
            if (r.bottom > maxBottom) maxBottom = r.bottom;
          }
        }
        if (Number.isFinite(minTop) && maxBottom > minTop) {
          return { top: minTop, bottom: maxBottom, height: maxBottom - minTop };
        }
        return curRect;
      }
    };
  }

  function syncPaneCornerToolsLayout(pane) {
    if (!pane || !pane.iframe) return;
    const toolsEl = pane.cornerToolsEl;
    if (!toolsEl || !toolsEl.isConnected) {
      clearPaneCornerInset(pane);
      return;
    }

    try {
      const cw = pane.iframe.contentWindow;
      const doc = cw && cw.document;
      if (!cw || !doc || !doc.body) return;

      const headerEl = findPrimaryHeaderForCornerTools(cw);
      if (!headerEl) {
        clearPaneCornerInset(pane);
        toolsEl.style.top = '';
        return;
      }

      const target = resolveHeaderInsetAndFirstRow(cw, headerEl);
      if (!target || !target.insetEl) {
        clearPaneCornerInset(pane);
        toolsEl.style.top = '';
        return;
      }

      const insetEl = target.insetEl;
      doc.querySelectorAll('[data-omni-corner-inset="1"]').forEach(function (el) {
        if (el !== insetEl) {
          el.removeAttribute('data-omni-corner-inset');
          el.style.removeProperty('--omni-corner-pad-right');
        }
      });

      if (insetEl.dataset.omniOrigPadRight === undefined && !insetEl.hasAttribute('data-omni-corner-inset')) {
        const origPr = parseFloat(cw.getComputedStyle(insetEl).paddingRight) || 0;
        insetEl.dataset.omniOrigPadRight = String(origPr);
      }
      const origPadRight = parseFloat(insetEl.dataset.omniOrigPadRight) || 0;

      const dragBtn = toolsEl.querySelector('.omni-pane-drag-handle');
      const handleW = (dragBtn && dragBtn.offsetWidth) || 22;
      const toolsH = toolsEl.offsetHeight || 22;
      // right: 6px + (handleW + 6px border/padding) + 6px 呼吸间距
      const reserveFromRightEdge = 6 + (handleW + 6) + 6;
      const insetRect = insetEl.getBoundingClientRect();
      const targetContentRight = cw.innerWidth - reserveFromRightEdge;
      const neededPadRight = Math.max(origPadRight, Math.ceil(insetRect.right - targetContentRight));

      insetEl.style.setProperty('--omni-corner-pad-right', neededPadRight + 'px');
      insetEl.setAttribute('data-omni-corner-inset', '1');

      const rowRect = target.measureRowRect();
      if (rowRect && rowRect.height > 0) {
        const centerY = rowRect.top + rowRect.height / 2;
        const topPx = Math.max(2, Math.round(centerY - toolsH / 2));
        toolsEl.style.top = topPx + 'px';
      }
    } catch (_) {
      toolsEl.style.top = '';
    }
  }

  /* ==========================================================================
     PaneRecord 构建器（持久 iframe + 同源零延迟点击置顶 + 方案 A 智能拖曳 + 跨域后台捕手）
     ========================================================================== */
  function createPaneRecord(opts) {
    const panelId = opts.id;
    let currentTitle = opts.title || panelId;
    let currentUrl = opts.url;

    const contentEl = document.createElement('div');
    contentEl.className = 'omni-pane-content';
    contentEl.dataset.panelId = panelId;

    const focusShield = document.createElement('div');
    focusShield.className = 'omni-inactive-focus-shield';

    const iframe = document.createElement('iframe');
    iframe.className = 'omni-panel-iframe';
    iframe.setAttribute('allow', 'clipboard-read; clipboard-write; autoplay; fullscreen');

    contentEl.appendChild(focusShield);
    contentEl.appendChild(iframe);

    let innerFocusHooked = false;
    let cleanupInnerHook = null;

    function detachInnerHook() {
      innerFocusHooked = false;
      if (cleanupInnerHook) {
        try {
          cleanupInnerHook();
        } catch (_) {}
        cleanupInnerHook = null;
      }
    }

    function syncFocusShield(isTopVisible) {
      const parentFrame = paneRecord.frameId ? framesMap.get(paneRecord.frameId) : null;
      const topState =
        typeof isTopVisible === 'boolean'
          ? isTopVisible
          : Boolean(parentFrame && getTopmostVisibleFrame() === parentFrame);
      const shouldCatch = !innerFocusHooked && !topState;
      focusShield.classList.toggle('is-catching', shouldCatch);
    }

    function tryAttachSameOriginFocusHook() {
      detachInnerHook();
      try {
        const cw = iframe.contentWindow;
        if (!cw || !cw.document) {
          syncFocusShield();
          return;
        }
        installIframeDragAffordance(cw);

        let cancelPendingDrag = null;

        const onInnerPointerCapture = function (ev) {
          if (paneRecord.frameId) {
            focusFrame(paneRecord.frameId);
          }
          // Alt + 左键：全场景无条件拖窗（含 Canvas / 按钮 / 文本上方）
          if (
            ev &&
            ev.type === 'pointerdown' &&
            !layoutLocked &&
            ev.button === 0 &&
            ev.altKey
          ) {
            const parentFrame = paneRecord.frameId ? framesMap.get(paneRecord.frameId) : null;
            if (!parentFrame) return;
            ev.preventDefault();
            ev.stopPropagation();
            const ir = iframe.getBoundingClientRect();
            startFrameMoveGesture(ev, parentFrame, {
              fromIframe: true,
              sourceWindow: cw,
              sourceIframe: iframe,
              startClientX: ir.left + ev.clientX,
              startClientY: ir.top + ev.clientY,
              currentClientX: ir.left + ev.clientX,
              currentClientY: ir.top + ev.clientY,
              alreadyMoved: false
            });
          }
        };

        const onInnerBubblePointerDown = function (ev) {
          if (cancelPendingDrag) {
            cancelPendingDrag();
            cancelPendingDrag = null;
          }
          if (
            layoutLocked ||
            !ev ||
            ev.button !== 0 ||
            ev.altKey ||
            ev.shiftKey ||
            ev.ctrlKey ||
            ev.metaKey ||
            ev.defaultPrevented ||
            ev.detail >= 2
          ) {
            return;
          }
          const parentFrame = paneRecord.frameId ? framesMap.get(paneRecord.frameId) : null;
          if (!parentFrame) return;

          const kind = classifyIframeDragCandidate(cw, ev);
          if (!kind) return;
          // 触屏下禁用正文留白（以及已显露常驻窄标题栏时的子页面内）拖拽劫持，避免与内容滑动滚动打架
          if (ev.pointerType && ev.pointerType !== 'mouse') {
            if (kind === 'blank' || showSlimTitlebar || isCoarsePointerDevice()) {
              return;
            }
          }

          const ir0 = iframe.getBoundingClientRect();
          const startParentX = ir0.left + ev.clientX;
          const startParentY = ir0.top + ev.clientY;
          const startInnerX = ev.clientX;
          const startInnerY = ev.clientY;

          const cleanupPending = function () {
            try {
              cw.removeEventListener('pointermove', onPendingMove, true);
              cw.removeEventListener('pointerup', onPendingCancel, true);
              cw.removeEventListener('pointercancel', onPendingCancel, true);
            } catch (_) {}
            window.removeEventListener('pointermove', onPendingMove, true);
            window.removeEventListener('pointerup', onPendingCancel, true);
            window.removeEventListener('pointercancel', onPendingCancel, true);
            if (cancelPendingDrag === cleanupPending) {
              cancelPendingDrag = null;
            }
          };

          const onPendingCancel = function () {
            cleanupPending();
          };

          const onPendingMove = function (moveEv) {
            if (typeof moveEv.buttons === 'number' && (moveEv.buttons & 1) === 0) {
              cleanupPending();
              return;
            }
            const curParentX =
              moveEv.view === cw
                ? iframe.getBoundingClientRect().left + moveEv.clientX
                : moveEv.clientX;
            const curParentY =
              moveEv.view === cw
                ? iframe.getBoundingClientRect().top + moveEv.clientY
                : moveEv.clientY;
            const dx = curParentX - startParentX;
            const dy = curParentY - startParentY;
            if (dx * dx + dy * dy < 25) return;

            cleanupPending();
            try {
              const sel = cw.getSelection && cw.getSelection();
              if (sel && sel.rangeCount > 0) sel.removeAllRanges();
            } catch (_) {}

            startFrameMoveGesture(moveEv, parentFrame, {
              fromIframe: true,
              sourceWindow: cw,
              sourceIframe: iframe,
              startClientX: startParentX,
              startClientY: startParentY,
              currentClientX: curParentX,
              currentClientY: curParentY,
              alreadyMoved: true
            });
          };

          cancelPendingDrag = cleanupPending;
          cw.addEventListener('pointermove', onPendingMove, true);
          cw.addEventListener('pointerup', onPendingCancel, true);
          cw.addEventListener('pointercancel', onPendingCancel, true);
          window.addEventListener('pointermove', onPendingMove, true);
          window.addEventListener('pointerup', onPendingCancel, true);
          window.addEventListener('pointercancel', onPendingCancel, true);
          void startInnerX;
          void startInnerY;
        };

        const onInnerBubbleDblClick = function (ev) {
          if (layoutLocked || !ev || ev.defaultPrevented) return;
          const parentFrame = paneRecord.frameId ? framesMap.get(paneRecord.frameId) : null;
          if (!parentFrame) return;
          const kind = classifyIframeDragCandidate(cw, ev);
          if (kind === 'header' || kind === 'explicit') {
            ev.preventDefault();
            try {
              const sel = cw.getSelection && cw.getSelection();
              if (sel && sel.rangeCount > 0) sel.removeAllRanges();
            } catch (_) {}
            toggleFrameMaximize(parentFrame.id);
          }
        };

        cw.addEventListener('pointerdown', onInnerPointerCapture, true);
        cw.addEventListener('mousedown', onInnerPointerCapture, true);
        cw.addEventListener('touchstart', onInnerPointerCapture, { capture: true, passive: true });
        cw.document.addEventListener('pointerdown', onInnerBubblePointerDown, false);
        cw.document.addEventListener('dblclick', onInnerBubbleDblClick, false);

        innerFocusHooked = true;
        cleanupInnerHook = function () {
          if (cancelPendingDrag) {
            cancelPendingDrag();
            cancelPendingDrag = null;
          }
          try {
            cw.removeEventListener('pointerdown', onInnerPointerCapture, true);
            cw.removeEventListener('mousedown', onInnerPointerCapture, true);
            cw.removeEventListener('touchstart', onInnerPointerCapture, true);
            cw.document.removeEventListener('pointerdown', onInnerBubblePointerDown, false);
            cw.document.removeEventListener('dblclick', onInnerBubbleDblClick, false);
          } catch (_) {}
        };
      } catch (_) {
        innerFocusHooked = false;
      }
      syncFocusShield();
    }

    function reloadIframe() {
      try {
        if (iframe.contentWindow && iframe.contentWindow.location) {
          const href = iframe.contentWindow.location.href;
          if (href && href !== 'about:blank') {
            iframe.contentWindow.location.reload();
            return;
          }
        }
      } catch (_) {}
      iframe.src = currentUrl;
    }

    const onShieldPointerDown = function () {
      if (paneRecord.frameId) {
        focusFrame(paneRecord.frameId);
      }
      focusShield.classList.remove('is-catching');
    };

    const onIframeLoad = function () {
      tryAttachSameOriginFocusHook();
      syncSingleIframeTheme(paneRecord);
      syncPaneDockState(paneRecord);
      notifyPaneVisibility(paneRecord);
      syncPaneCornerToolsLayout(paneRecord);
      window.requestAnimationFrame(function () {
        syncPaneCornerToolsLayout(paneRecord);
      });
      setTimeout(function () {
        syncPaneCornerToolsLayout(paneRecord);
      }, 220);
    };

    let cornerResizeRaf = 0;
    let contentResizeObserver = null;
    if (typeof window.ResizeObserver === 'function') {
      contentResizeObserver = new window.ResizeObserver(function () {
        if (cornerResizeRaf) return;
        cornerResizeRaf = window.requestAnimationFrame(function () {
          cornerResizeRaf = 0;
          syncPaneCornerToolsLayout(paneRecord);
        });
      });
      contentResizeObserver.observe(contentEl);
    }

    focusShield.addEventListener('pointerdown', onShieldPointerDown, true);
    iframe.addEventListener('load', onIframeLoad);

    const paneRecord = {
      id: panelId,
      title: currentTitle,
      url: currentUrl,
      isCustom: Boolean(opts.isCustom),
      styleInject: opts.styleInject !== false,
      themeOverride:
        typeof opts.themeOverride === 'string' && opts.themeOverride.trim()
          ? opts.themeOverride.trim().toLowerCase()
          : null,
      frameId: opts.frameId || '',
      homeDock: opts.homeDock && typeof opts.homeDock === 'object' ? { ...opts.homeDock } : null,
      contentEl: contentEl,
      focusShield: focusShield,
      iframe: iframe,
      cornerToolsEl: null,
      setTitle: function (nextTitle) {
        currentTitle = nextTitle || panelId;
        paneRecord.title = currentTitle;
        const f = paneRecord.frameId ? framesMap.get(paneRecord.frameId) : null;
        if (f) {
          if (typeof f.syncTitle === 'function') f.syncTitle();
          // 更新标签页文字与折叠导轨文字（不重建 iframe）
          const tabLbl = f.el.querySelector(
            '.omni-tab-item[data-tab-panel-id="' + CSS.escape(panelId) + '"] .omni-tab-label'
          );
          if (tabLbl) tabLbl.textContent = currentTitle;
          const railLbl = f.el.querySelector(
            '.omni-collapsed-rail[data-rail-panel-id="' + CSS.escape(panelId) + '"] span'
          );
          if (railLbl) railLbl.textContent = currentTitle;
        }
      },
      setUrl: function (nextUrl) {
        if (nextUrl && nextUrl !== currentUrl) {
          currentUrl = nextUrl;
          paneRecord.url = nextUrl;
          iframe.src = nextUrl;
        }
      },
      reload: reloadIframe,
      syncFocusShield: syncFocusShield,
      cleanup: function () {
        if (cornerResizeRaf) {
          window.cancelAnimationFrame(cornerResizeRaf);
          cornerResizeRaf = 0;
        }
        if (contentResizeObserver) {
          try {
            contentResizeObserver.disconnect();
          } catch (_) {}
          contentResizeObserver = null;
        }
        clearPaneCornerInset(paneRecord);
        detachInnerHook();
        focusShield.removeEventListener('pointerdown', onShieldPointerDown, true);
        iframe.removeEventListener('load', onIframeLoad);
      }
    };

    panesMap.set(panelId, paneRecord);
    iframe.src = currentUrl;
    tryAttachSameOriginFocusHook();
    return paneRecord;
  }

  /* ==========================================================================
     FrameRecord 容器与递归树渲染器（单窗格零多余外壳 / 分屏带折叠分割线 / 2+ 标签栏）
     ========================================================================== */
  function makeWinBtn(cls, tip, svg, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'omni-win-btn' + (cls ? ' ' + cls : '');
    if (tip) b.title = tip;
    b.innerHTML = svg;
    b.addEventListener('pointerdown', function (ev) {
      ev.stopPropagation();
    });
    b.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      onClick(b);
    });
    return b;
  }

  function computeFrameDisplayTitle(frame) {
    if (!frame || !DockTree) return 'OmniScreen';
    const ids = DockTree.collectPanelIds(frame.tree);
    if (ids.length === 0) return 'OmniScreen';
    if (ids.length === 1) {
      const p = panesMap.get(ids[0]);
      return (p && p.title) || ids[0];
    }

    // 若同属同一个 groupId 且声明了 groupTitle，优先展示紧凑分组名
    let sharedGroupId = null;
    let sharedGroupTitle = '';
    let allSameGroup = true;
    const titles = [];
    ids.forEach(function (pid) {
      const p = panesMap.get(pid);
      titles.push((p && p.title) || pid);
      const reg = getRegisteredPanelById(pid);
      const gid = reg && reg.groupId ? String(reg.groupId).trim().toLowerCase() : '';
      if (!gid) {
        allSameGroup = false;
      } else if (sharedGroupId === null) {
        sharedGroupId = gid;
        sharedGroupTitle = (reg && reg.groupTitle) || '';
      } else if (sharedGroupId !== gid) {
        allSameGroup = false;
      }
    });
    if (allSameGroup && sharedGroupTitle) {
      return sharedGroupTitle;
    }
    return titles.join(' · ');
  }

  function buildFrameHeaderButtons(frame, registerMaxSync, registerDockBackSync) {
    const frag = document.createDocumentFragment();
    const ids = DockTree ? DockTree.collectPanelIds(frame.tree) : [];
    const isComposite = DockTree ? DockTree.isCompositeTree(frame.tree) : false;
    const singlePaneId = !isComposite && ids.length === 1 ? ids[0] : null;

    if (singlePaneId) {
      const btnDockBack = makeWinBtn('is-dock-back', '', SVG_DOCK_BACK, function () {
        dockBackPane(singlePaneId);
      });
      btnDockBack.hidden = true;
      frag.appendChild(btnDockBack);
      registerDockBackSync(function () {
        const p = panesMap.get(singlePaneId);
        const canBack = canPaneDockBack(p);
        btnDockBack.hidden = !canBack;
        if (canBack) {
          const hint = resolveEffectiveHomeDock(p);
          const targetPane = hint ? panesMap.get(hint.targetId) : null;
          btnDockBack.title = t(
            'paneDockBackTip',
            (targetPane && targetPane.title) || (hint && hint.targetId) || ''
          );
        }
      });

      frag.appendChild(
        makeWinBtn('', t('ctxRename'), SVG_EDIT, function () {
          openEditModalForWindowId(singlePaneId);
        })
      );

      const paneForBtn = panesMap.get(singlePaneId);
      const btnPaneSettings = makeWinBtn(
        'is-pane-settings' + (paneForBtn && (paneForBtn.themeOverride || paneForBtn.styleInject === false) ? ' has-override' : ''),
        t('winSettingsTip'),
        SVG_SETTINGS,
        function (btn) {
          togglePaneSettingsPopover({ kind: 'pane', id: singlePaneId }, btn);
        }
      );
      btnPaneSettings.dataset.settingsPaneId = singlePaneId;
      frag.appendChild(btnPaneSettings);

      frag.appendChild(
        makeWinBtn('', t('winReloadTip'), SVG_REFRESH, function (btn) {
          triggerSpinFeedback(btn);
          reloadPaneIframe(singlePaneId);
        })
      );

      frag.appendChild(
        makeWinBtn('', t('winExternalTip'), SVG_EXTERNAL, function () {
          const p = panesMap.get(singlePaneId);
          if (p && p.url) {
            window.open(p.url, '_blank', 'noopener');
          }
        })
      );
    } else {
      registerDockBackSync(function () {});
      const hasAnyCustomInFrame = ids.some(function (pid) {
        const p = panesMap.get(pid);
        return Boolean(p && (p.themeOverride || p.styleInject === false));
      });
      const btnFrameSettings = makeWinBtn(
        'is-pane-settings' + (hasAnyCustomInFrame ? ' has-override' : ''),
        t('winSettingsTip'),
        SVG_SETTINGS,
        function (btn) {
          togglePaneSettingsPopover({ kind: 'frame', id: frame.id }, btn);
        }
      );
      btnFrameSettings.dataset.settingsFrameId = frame.id;
      frag.appendChild(btnFrameSettings);

      frag.appendChild(
        makeWinBtn('', t('winReloadTip'), SVG_REFRESH, function (btn) {
          triggerSpinFeedback(btn);
          reloadFrameAllPanes(frame.id);
        })
      );
    }

    frag.appendChild(
      makeWinBtn('', t('winMinimizeTip'), SVG_MINIMIZE, function () {
        setFrameMinimized(frame.id, true);
      })
    );

    const btnMax = makeWinBtn('', t('winMaximizeTip'), SVG_MAXIMIZE, function () {
      toggleFrameMaximize(frame.id);
    });
    frag.appendChild(btnMax);
    registerMaxSync(function () {
      const isMax = Boolean(frame.maximized);
      btnMax.innerHTML = isMax ? SVG_RESTORE : SVG_MAXIMIZE;
      btnMax.title = isMax ? t('winRestoreTip') : t('winMaximizeTip');
    });

    frag.appendChild(
      makeWinBtn('is-close', t('winCloseTip'), SVG_CLOSE, function () {
        closeFrame(frame.id);
      })
    );

    return frag;
  }

  function activateTabInLeafDom(frame, leaf, panelId, leafEl) {
    if (!leaf || leaf.tabs.indexOf(panelId) < 0) return;
    leaf.activeTabId = panelId;
    leaf.collapsed = false;
    if (leafEl) {
      leafEl.dataset.activePanelId = panelId;
      leafEl.querySelectorAll('.omni-tab-item').forEach(function (tabEl) {
        const match = tabEl.dataset.tabPanelId === panelId;
        tabEl.classList.toggle('is-active', match);
        tabEl.setAttribute('aria-selected', match ? 'true' : 'false');
      });
      const tabSettingsBtn = leafEl.querySelector('.omni-tab-actions .omni-win-btn.is-pane-settings');
      if (tabSettingsBtn) {
        tabSettingsBtn.dataset.settingsPaneId = panelId;
        const ap = panesMap.get(panelId);
        tabSettingsBtn.classList.toggle('has-override', Boolean(ap && (ap.themeOverride || ap.styleInject === false)));
      }
    }
    leaf.tabs.forEach(function (pid) {
      const p = panesMap.get(pid);
      if (p) {
        p.contentEl.classList.toggle('is-tab-hidden', pid !== panelId);
        notifyPaneVisibility(p);
      }
    });
    renderToolbarStrip();
    scheduleSaveWorkspace();
  }

  function renderTreeNode(frame, node, isComposite, pendingMounts) {
    if (!node) return document.createElement('div');

    if (node.type === 'tabs') {
      const leafEl = document.createElement('div');
      leafEl.className = 'omni-pane-leaf';
      leafEl.dataset.leafId = node.nodeId;
      leafEl.dataset.activePanelId = node.activeTabId || node.tabs[0] || '';

      const isMultiTab = node.tabs.length > 1;

      if (isMultiTab) {
        const tabBar = document.createElement('div');
        tabBar.className = 'omni-tab-bar';
        tabBar.setAttribute('role', 'tablist');

        const tabStrip = document.createElement('div');
        tabStrip.className = 'omni-tab-strip';

        node.tabs.forEach(function (pid) {
          const pane = panesMap.get(pid);
          if (!pane) return;
          const isActive = pid === node.activeTabId;

          const tabItem = document.createElement('div');
          tabItem.className = 'omni-tab-item' + (isActive ? ' is-active' : '');
          tabItem.dataset.tabPanelId = pid;
          tabItem.setAttribute('role', 'tab');
          tabItem.setAttribute('aria-selected', isActive ? 'true' : 'false');
          tabItem.title = pane.title;

          const tabLabel = document.createElement('span');
          tabLabel.className = 'omni-tab-label';
          tabLabel.textContent = pane.title;
          tabItem.appendChild(tabLabel);

          const tabClose = document.createElement('button');
          tabClose.type = 'button';
          tabClose.className = 'omni-tab-close';
          tabClose.title = t('winCloseTip');
          tabClose.innerHTML = SVG_CLOSE;
          tabClose.addEventListener('pointerdown', function (ev) {
            ev.stopPropagation();
          });
          tabClose.addEventListener('click', function (ev) {
            ev.preventDefault();
            ev.stopPropagation();
            closePane(pid);
          });
          tabItem.appendChild(tabClose);

          tabItem.addEventListener('pointerdown', function (ev) {
            if (ev.button !== 0) return;
            if (ev.target && ev.target.closest && ev.target.closest('.omni-tab-close')) return;
            activateTabInLeafDom(frame, node, pid, leafEl);
            startPaneDetachDragGesture(ev, pane, frame, {});
          });

          tabItem.addEventListener('contextmenu', function (ev) {
            ev.preventDefault();
            ev.stopPropagation();
            const item = findCatalogItemById(pid);
            if (item) openContextMenuForItem(ev.clientX, ev.clientY, item, 'window');
          });

          tabStrip.appendChild(tabItem);
        });

        const tabActions = document.createElement('div');
        tabActions.className = 'omni-tab-actions';

        const detachBtn = document.createElement('button');
        detachBtn.type = 'button';
        detachBtn.className = 'omni-win-btn omni-pane-drag-handle';
        detachBtn.title = t('paneDetachTip');
        detachBtn.innerHTML = SVG_DETACH;
        detachBtn.addEventListener('pointerdown', function (ev) {
          const activePane = panesMap.get(node.activeTabId);
          if (!activePane) return;
          startPaneDetachDragGesture(ev, activePane, frame, {
            onClickWithoutDrag: function () {
              detachPaneToNewFrame(activePane.id, null);
            }
          });
        });
        tabActions.appendChild(detachBtn);

        const activeTabPane = panesMap.get(node.activeTabId);
        const tabSettingsBtn = makeWinBtn(
          'is-pane-settings' + (activeTabPane && (activeTabPane.themeOverride || activeTabPane.styleInject === false) ? ' has-override' : ''),
          t('winSettingsTip'),
          SVG_SETTINGS,
          function (btn) {
            togglePaneSettingsPopover({ kind: 'pane', id: node.activeTabId }, btn);
          }
        );
        tabSettingsBtn.dataset.settingsPaneId = node.activeTabId;
        tabActions.appendChild(tabSettingsBtn);

        tabActions.appendChild(
          makeWinBtn('', t('winReloadTip'), SVG_REFRESH, function (btn) {
            triggerSpinFeedback(btn);
            reloadPaneIframe(node.activeTabId);
          })
        );

        tabActions.appendChild(
          makeWinBtn('', t('winExternalTip'), SVG_EXTERNAL, function () {
            const p = panesMap.get(node.activeTabId);
            if (p && p.url) window.open(p.url, '_blank', 'noopener');
          })
        );

        tabBar.appendChild(tabStrip);
        tabBar.appendChild(tabActions);
        leafEl.appendChild(tabBar);
      }

      const bodyEl = document.createElement('div');
      bodyEl.className = 'omni-pane-body';

      // 复合分屏中的单标签叶节点：保持 100% 无标签栏纯净内容，仅在右上角悬浮极简 ≡ 拖出与快捷按钮
      if (isComposite && !isMultiTab) {
        const onlyPid = node.tabs[0];
        const onlyPane = panesMap.get(onlyPid);
        if (onlyPane) {
          const tools = document.createElement('div');
          tools.className = 'omni-pane-corner-tools';

          const extras = document.createElement('div');
          extras.className = 'omni-pane-corner-extras';
          const cornerSettingsBtn = makeWinBtn(
            'is-pane-settings' + (onlyPane.themeOverride || onlyPane.styleInject === false ? ' has-override' : ''),
            t('winSettingsTip'),
            SVG_SETTINGS,
            function (btn) {
              togglePaneSettingsPopover({ kind: 'pane', id: onlyPid }, btn);
            }
          );
          cornerSettingsBtn.dataset.settingsPaneId = onlyPid;
          extras.appendChild(cornerSettingsBtn);
          extras.appendChild(
            makeWinBtn('', t('winReloadTip'), SVG_REFRESH, function (btn) {
              triggerSpinFeedback(btn);
              reloadPaneIframe(onlyPid);
            })
          );
          extras.appendChild(
            makeWinBtn('', t('ctxRename'), SVG_EDIT, function () {
              openEditModalForWindowId(onlyPid);
            })
          );
          extras.appendChild(
            makeWinBtn('', t('winExternalTip'), SVG_EXTERNAL, function () {
              if (onlyPane.url) window.open(onlyPane.url, '_blank', 'noopener');
            })
          );
          extras.appendChild(
            makeWinBtn('is-close', t('winCloseTip'), SVG_CLOSE, function () {
              closePane(onlyPid);
            })
          );

          const dragBtn = document.createElement('button');
          dragBtn.type = 'button';
          dragBtn.className = 'omni-win-btn omni-pane-drag-handle';
          dragBtn.title = t('paneDetachTip');
          dragBtn.innerHTML = SVG_DETACH;
          dragBtn.addEventListener('pointerdown', function (ev) {
            startPaneDetachDragGesture(ev, onlyPane, frame, {
              onClickWithoutDrag: function () {
                detachPaneToNewFrame(onlyPid, null);
              }
            });
          });

          tools.appendChild(extras);
          tools.appendChild(dragBtn);
          onlyPane.cornerToolsEl = tools;
          bodyEl.appendChild(tools);
        }
      }

      node.tabs.forEach(function (pid) {
        const pane = panesMap.get(pid);
        if (!pane) return;
        pane.frameId = frame.id;
        pane.contentEl.classList.toggle('is-tab-hidden', isMultiTab && pid !== node.activeTabId);
        pendingMounts.push({ hostEl: bodyEl, pane: pane });
      });

      leafEl.appendChild(bodyEl);
      return leafEl;
    }

    // Split branch
    const isHorizontal = node.direction !== 'vertical';
    const branchEl = document.createElement('div');
    branchEl.className = 'omni-split-branch ' + (isHorizontal ? 'is-horizontal' : 'is-vertical');
    branchEl.dataset.splitId = node.nodeId;

    const slotFirst = document.createElement('div');
    slotFirst.className = 'omni-split-slot is-first';
    slotFirst.style.flex = '0 0 ' + (DockTree.clampRatio(node.ratio, 0.5) * 100).toFixed(3) + '%';

    const slotSecond = document.createElement('div');
    slotSecond.className = 'omni-split-slot is-second';

    const sashEl = document.createElement('div');
    sashEl.className = 'omni-split-sash ' + (isHorizontal ? 'is-horizontal' : 'is-vertical');

    const collapsibleBranch =
      node.second && node.second.type === 'tabs'
        ? 'second'
        : node.first && node.first.type === 'tabs'
          ? 'first'
          : null;

    let collapseBtn = null;
    let railBtn = null;

    function buildRail(targetLeaf) {
      const activePid = targetLeaf.activeTabId || targetLeaf.tabs[0] || '';
      const activePane = panesMap.get(activePid);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'omni-collapsed-rail';
      btn.dataset.railPanelId = activePid;
      btn.title = t('paneExpandTip');
      const label = document.createElement('span');
      label.textContent = (activePane && activePane.title) || activePid;
      btn.appendChild(label);
      return btn;
    }

    function syncCollapseDom() {
      const firstCollapsed = Boolean(node.first && node.first.type === 'tabs' && node.first.collapsed);
      const secondCollapsed = Boolean(node.second && node.second.type === 'tabs' && node.second.collapsed);

      slotFirst.classList.toggle('is-collapsed', firstCollapsed);
      slotFirst.classList.toggle('is-peer-collapsed', secondCollapsed && !firstCollapsed);
      slotSecond.classList.toggle('is-collapsed', secondCollapsed);

      if (collapseBtn && collapsibleBranch) {
        const isCollapsed = collapsibleBranch === 'second' ? secondCollapsed : firstCollapsed;
        let svg;
        if (isHorizontal) {
          if (collapsibleBranch === 'second') {
            svg = isCollapsed ? SVG_CHEVRON_LEFT : SVG_CHEVRON_RIGHT;
          } else {
            svg = isCollapsed ? SVG_CHEVRON_RIGHT : SVG_CHEVRON_LEFT;
          }
        } else {
          if (collapsibleBranch === 'second') {
            svg = isCollapsed ? SVG_CHEVRON_UP : SVG_CHEVRON_DOWN;
          } else {
            svg = isCollapsed ? SVG_CHEVRON_DOWN : SVG_CHEVRON_UP;
          }
        }
        collapseBtn.innerHTML = svg;
        collapseBtn.title = isCollapsed ? t('paneExpandTip') : t('paneCollapseTip');
        collapseBtn.setAttribute('aria-pressed', isCollapsed ? 'true' : 'false');
      }
    }

    function toggleCollapseTarget() {
      if (!collapsibleBranch) return;
      const targetLeaf = collapsibleBranch === 'second' ? node.second : node.first;
      if (!targetLeaf || targetLeaf.type !== 'tabs') return;
      targetLeaf.collapsed = !targetLeaf.collapsed;
      syncCollapseDom();
      notifyFrameVisibility(frame);
      scheduleSaveWorkspace();
    }

    if (collapsibleBranch) {
      const targetLeaf = collapsibleBranch === 'second' ? node.second : node.first;
      collapseBtn = document.createElement('button');
      collapseBtn.type = 'button';
      collapseBtn.className = 'omni-sash-collapse-btn';
      collapseBtn.addEventListener('pointerdown', function (ev) {
        ev.stopPropagation();
      });
      collapseBtn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        toggleCollapseTarget();
      });
      sashEl.appendChild(collapseBtn);

      railBtn = buildRail(targetLeaf);
      railBtn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        if (targetLeaf.collapsed) {
          toggleCollapseTarget();
        }
      });
      if (collapsibleBranch === 'first') {
        slotFirst.appendChild(railBtn);
      } else {
        slotSecond.appendChild(railBtn);
      }
    }

    sashEl.addEventListener('pointerdown', function (ev) {
      if (ev.target && ev.target.closest && ev.target.closest('.omni-sash-collapse-btn')) return;
      // 若处于折叠态，拖动分割线自动先展开再缩放
      if (collapsibleBranch) {
        const targetLeaf = collapsibleBranch === 'second' ? node.second : node.first;
        if (targetLeaf && targetLeaf.collapsed) {
          targetLeaf.collapsed = false;
          syncCollapseDom();
          notifyFrameVisibility(frame);
        }
      }
      startSplitSashDragGesture(ev, frame, node, branchEl, slotFirst, sashEl);
    });

    slotFirst.appendChild(renderTreeNode(frame, node.first, isComposite, pendingMounts));
    slotSecond.appendChild(renderTreeNode(frame, node.second, isComposite, pendingMounts));

    branchEl.appendChild(slotFirst);
    branchEl.appendChild(sashEl);
    branchEl.appendChild(slotSecond);

    syncCollapseDom();
    return branchEl;
  }

  function rebuildFrameDom(frame) {
    if (!frame || !DockTree) return;
    const ids = DockTree.collectPanelIds(frame.tree);
    const isComposite = DockTree.isCompositeTree(frame.tree);

    frame.el.dataset.frameId = frame.id;
    frame.el.dataset.winId = !isComposite && ids.length === 1 ? ids[0] : frame.id;
    frame.el.classList.toggle('is-composite', isComposite);

    ids.forEach(function (pid) {
      const p = panesMap.get(pid);
      if (p) p.cornerToolsEl = null;
    });

    const pendingMounts = [];
    const newRootEl = renderTreeNode(frame, frame.tree, isComposite, pendingMounts);

    // 先将新树挂进已连接 DOM，再通过 moveBefore 原子迁移 iframe（Chrome 133+ 零重载）
    const oldChildren = Array.from(frame.bodyEl.children);
    frame.bodyEl.appendChild(newRootEl);
    pendingMounts.forEach(function (entry) {
      appendPreservingIframe(entry.hostEl, entry.pane.contentEl);
    });
    oldChildren.forEach(function (child) {
      if (child !== newRootEl) {
        child.remove();
      }
    });

    frame.syncHeaderActions();
    frame.syncTitle();
    frame.syncFocusShields();
    syncFrameDockStates(frame);
    notifyFrameVisibility(frame);
    ids.forEach(function (pid) {
      const p = panesMap.get(pid);
      if (p) {
        syncPaneCornerToolsLayout(p);
      }
    });
    window.requestAnimationFrame(function () {
      ids.forEach(function (pid) {
        const p = panesMap.get(pid);
        if (p) syncPaneCornerToolsLayout(p);
      });
    });
  }

  function createFrameRecord(opts) {
    const frameId = opts.id || 'frame-' + String(frameSeq++);

    const section = document.createElement('section');
    section.className = 'omni-window';
    section.dataset.frameId = frameId;

    // 1. 8 向外置边框与转角缩放热区
    const handleCleanups = [];
    RESIZE_DIRECTIONS.forEach(function (dir) {
      const h = document.createElement('div');
      h.className = 'omni-resize-handle is-' + dir;
      h.dataset.dir = dir;
      const onDown = function (ev) {
        const f = framesMap.get(frameId);
        if (f) startFrameResizeGesture(ev, f, dir, h);
      };
      h.addEventListener('pointerdown', onDown);
      handleCleanups.push(function () {
        h.removeEventListener('pointerdown', onDown);
      });
      section.appendChild(h);
    });

    // 2. 可选 26px 极简经典窗口标题栏
    const slimBar = document.createElement('div');
    slimBar.className = 'omni-slim-titlebar';
    const slimTitle = document.createElement('span');
    slimTitle.className = 'omni-slim-title';
    const slimActions = document.createElement('div');
    slimActions.className = 'omni-slim-actions';
    slimBar.appendChild(slimTitle);
    slimBar.appendChild(slimActions);

    // 3. 默认模式：顶部正中央 58x4px 灵动悬浮抓手
    const pillZone = document.createElement('div');
    pillZone.className = 'omni-float-pill-zone';
    pillZone.title = t('pillDragTip');

    const pillBar = document.createElement('div');
    pillBar.className = 'omni-pill-bar';

    const pillDrawer = document.createElement('div');
    pillDrawer.className = 'omni-pill-drawer';
    const pillTitle = document.createElement('span');
    pillTitle.className = 'omni-pill-title';
    const pillSep = document.createElement('span');
    pillSep.className = 'omni-pill-sep';
    const pillActions = document.createElement('span');
    pillActions.style.display = 'inline-flex';
    pillActions.style.alignItems = 'center';
    pillActions.style.gap = '2px';

    pillDrawer.appendChild(pillTitle);
    pillDrawer.appendChild(pillSep);
    pillDrawer.appendChild(pillActions);
    pillZone.appendChild(pillBar);
    pillZone.appendChild(pillDrawer);

    // 4. 复合树内容区
    const bodyEl = document.createElement('div');
    bodyEl.className = 'omni-frame-body';

    section.appendChild(slimBar);
    section.appendChild(pillZone);
    section.appendChild(bodyEl);

    let syncPillMax = null;
    let syncSlimMax = null;
    let syncPillDockBack = null;
    let syncSlimDockBack = null;

    const onDragDown = function (ev) {
      startFrameMoveGesture(ev, frameRecord);
    };

    const onDblClick = function (ev) {
      if (layoutLocked) return;
      if (ev.target && typeof ev.target.closest === 'function' && ev.target.closest('button')) {
        return;
      }
      toggleFrameMaximize(frameId);
    };

    const onBarContextMenu = function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      const ids = DockTree ? DockTree.collectPanelIds(frameRecord.tree) : [];
      const firstId = ids[0];
      const item = firstId ? findCatalogItemById(firstId) : null;
      if (item) {
        openContextMenuForItem(ev.clientX, ev.clientY, item, 'window');
      }
    };

    const onSectionPointerDown = function () {
      focusFrame(frameId);
    };

    pillZone.addEventListener('pointerdown', onDragDown);
    pillZone.addEventListener('dblclick', onDblClick);
    pillZone.addEventListener('contextmenu', onBarContextMenu);
    slimBar.addEventListener('pointerdown', onDragDown);
    slimBar.addEventListener('dblclick', onDblClick);
    slimBar.addEventListener('contextmenu', onBarContextMenu);
    section.addEventListener('pointerdown', onSectionPointerDown, true);

    const initialBox = opts.box || computeDefaultFloatingBox();
    const freeBox = opts.freeBox ? snapBoxToDevicePixels(opts.freeBox) : { ...initialBox };

    const frameRecord = {
      id: frameId,
      el: section,
      bodyEl: bodyEl,
      tree: opts.tree,
      box: initialBox,
      freeBox: freeBox,
      snapZone: opts.snapZone || null,
      maximized: Boolean(opts.maximized),
      minimized: Boolean(opts.minimized),
      syncTitle: function () {
        const title = computeFrameDisplayTitle(frameRecord);
        pillTitle.textContent = title;
        slimTitle.textContent = title;
      },
      syncHeaderActions: function () {
        pillActions.innerHTML = '';
        slimActions.innerHTML = '';
        pillActions.appendChild(
          buildFrameHeaderButtons(
            frameRecord,
            function (fn) {
              syncPillMax = fn;
            },
            function (fn) {
              syncPillDockBack = fn;
            }
          )
        );
        slimActions.appendChild(
          buildFrameHeaderButtons(
            frameRecord,
            function (fn) {
              syncSlimMax = fn;
            },
            function (fn) {
              syncSlimDockBack = fn;
            }
          )
        );
        frameRecord.syncMaxButtons();
        frameRecord.syncDockBackButtons();
      },
      syncMaxButtons: function () {
        if (syncPillMax) syncPillMax();
        if (syncSlimMax) syncSlimMax();
      },
      syncDockBackButtons: function () {
        if (syncPillDockBack) syncPillDockBack();
        if (syncSlimDockBack) syncSlimDockBack();
      },
      syncFocusShields: function (isTopVisible) {
        const topState =
          typeof isTopVisible === 'boolean'
            ? isTopVisible
            : getTopmostVisibleFrame() === frameRecord;
        if (!DockTree) return;
        DockTree.collectPanelIds(frameRecord.tree).forEach(function (pid) {
          const p = panesMap.get(pid);
          if (p) p.syncFocusShield(topState);
        });
      },
      cleanup: function () {
        handleCleanups.forEach(function (fn) {
          fn();
        });
        pillZone.removeEventListener('pointerdown', onDragDown);
        pillZone.removeEventListener('dblclick', onDblClick);
        pillZone.removeEventListener('contextmenu', onBarContextMenu);
        slimBar.removeEventListener('pointerdown', onDragDown);
        slimBar.removeEventListener('dblclick', onDblClick);
        slimBar.removeEventListener('contextmenu', onBarContextMenu);
        section.removeEventListener('pointerdown', onSectionPointerDown, true);
      }
    };

    framesMap.set(frameId, frameRecord);
    frameStack.push(frameRecord);
    stageEl.appendChild(section);

    if (frameRecord.maximized) {
      frameRecord.snapZone = 'maximized';
      applyFrameGeometry(frameRecord, computeZoneRectByName('maximized'));
    } else if (frameRecord.snapZone) {
      const zRect = computeZoneRectByName(frameRecord.snapZone);
      applyFrameGeometry(frameRecord, zRect || initialBox);
    } else {
      applyFrameGeometry(frameRecord, initialBox);
    }

    syncFrameStateClasses(frameRecord);
    return frameRecord;
  }

  function createSinglePaneWindow(opts) {
    const pane = createPaneRecord({
      id: opts.id,
      title: opts.title || opts.id,
      url: opts.url,
      isCustom: Boolean(opts.isCustom),
      styleInject: opts.styleInject !== false,
      homeDock: opts.homeDock || null
    });
    const frame = createFrameRecord({
      tree: DockTree.makeLeaf([pane.id], pane.id),
      box: opts.box || computeDefaultFloatingBox(),
      freeBox: opts.freeBox || null,
      snapZone: opts.snapZone || null,
      maximized: Boolean(opts.maximized),
      minimized: Boolean(opts.minimized)
    });
    rebuildFrameDom(frame);
    return frame;
  }

  /* ==========================================================================
     窗口打开 / defaultDock 联动拼合 / 置顶聚焦 / 一键排布 / 顶部工具栏同步
     ========================================================================== */
  function getAllCatalogPanels() {
    const merged = [];
    const seen = new Set();

    registeredPanels.forEach(function (p) {
      if (p && p.id && !seen.has(p.id)) {
        seen.add(p.id);
        const defaultTitle = p.title || p.id;
        const override =
          typeof titleOverrides[p.id] === 'string' && titleOverrides[p.id].trim()
            ? titleOverrides[p.id].trim()
            : '';
        merged.push({
          id: p.id,
          title: override || defaultTitle,
          defaultTitle: defaultTitle,
          hasTitleOverride: Boolean(override && override !== defaultTitle),
          url: p.url,
          isCustom: false,
          allowStyleInjection: p.allowStyleInjection !== false,
          groupId: p.groupId || '',
          groupTitle: p.groupTitle || '',
          defaultDock: p.defaultDock || null
        });
      }
    });

    customPanels.forEach(function (p) {
      if (p && p.id && !seen.has(p.id)) {
        seen.add(p.id);
        merged.push({
          id: p.id,
          title: p.title || p.id,
          defaultTitle: p.title || p.id,
          hasTitleOverride: false,
          url: p.url,
          isCustom: true,
          allowStyleInjection: true,
          groupId: '',
          groupTitle: '',
          defaultDock: null
        });
      }
    });

    return merged;
  }

  function findCatalogItemById(panelId) {
    const catalog = getAllCatalogPanels();
    for (let i = 0; i < catalog.length; i++) {
      if (catalog[i].id === panelId) {
        return catalog[i];
      }
    }
    const live = panesMap.get(panelId);
    if (live) {
      const override =
        typeof titleOverrides[panelId] === 'string' && titleOverrides[panelId].trim()
          ? titleOverrides[panelId].trim()
          : '';
      return {
        id: live.id,
        title: override || live.title || live.id,
        defaultTitle: live.title || live.id,
        hasTitleOverride: Boolean(!live.isCustom && override),
        url: live.url,
        isCustom: Boolean(live.isCustom)
      };
    }
    return null;
  }

  function getRegisteredPanelById(panelId) {
    if (!panelId) return null;
    const lower = String(panelId).trim().toLowerCase();
    for (let i = 0; i < registeredPanels.length; i++) {
      const p = registeredPanels[i];
      if (p && p.id && String(p.id).trim().toLowerCase() === lower) {
        return p;
      }
    }
    return null;
  }

  function reconcileOpenWindowsWithCatalog() {
    let changed = false;

    if (hasFetchedPanelCatalog) {
      const regByLower = new Map();
      registeredPanels.forEach(function (p) {
        if (p && p.id) {
          regByLower.set(String(p.id).trim().toLowerCase(), p);
        }
      });

      const paneSnapshot = Array.from(panesMap.values());
      const dirtyFrames = new Set();

      paneSnapshot.forEach(function (pane) {
        if (!pane || pane.isCustom) return;
        const reg = regByLower.get(String(pane.id).trim().toLowerCase());
        if (!reg) {
          // 清理已被卸载、改名或拆分的旧非自定义僵尸窗格，若所属 Frame 变空则同步移除外框
          const parentFrame = pane.frameId ? framesMap.get(pane.frameId) : null;
          destroyPaneRecord(pane);
          if (parentFrame && DockTree) {
            parentFrame.tree = DockTree.removePanelFromTree(parentFrame.tree, pane.id);
            dirtyFrames.add(parentFrame);
          }
          changed = true;
          return;
        }

        const override =
          typeof titleOverrides[reg.id] === 'string' && titleOverrides[reg.id].trim()
            ? titleOverrides[reg.id].trim()
            : '';
        const expectedTitle = override || reg.title || reg.id;
        if (typeof pane.setTitle === 'function' && pane.title !== expectedTitle) {
          pane.setTitle(expectedTitle);
        }
        if (reg.url && pane.url !== reg.url && typeof pane.setUrl === 'function') {
          pane.setUrl(reg.url);
          changed = true;
        }
      });

      dirtyFrames.forEach(function (frame) {
        if (!frame.tree) {
          destroyFrameShellOnly(frame);
        } else {
          rebuildFrameDom(frame);
        }
      });
    }

    getAllCatalogPanels().forEach(function (item) {
      const live = panesMap.get(item.id);
      if (live && typeof live.setTitle === 'function' && live.title !== item.title) {
        live.setTitle(item.title);
      }
    });

    if (changed) {
      syncDockBackButtonsAllFrames();
      syncStackOrderAndFocus();
      if (!isBootstrapping) {
        scheduleSaveWorkspace();
      }
    }
    return changed;
  }

  function renamePanel(panelId, rawNewTitle) {
    if (!panelId) return;
    const trimmed = typeof rawNewTitle === 'string' ? rawNewTitle.trim().slice(0, 48) : '';

    const customEntry = customPanels.find(function (c) {
      return c.id === panelId;
    });

    if (customEntry) {
      if (!trimmed || trimmed === customEntry.title) {
        renderToolbarStrip();
        return;
      }
      customEntry.title = trimmed;
      const liveCustom = panesMap.get(panelId);
      if (liveCustom && typeof liveCustom.setTitle === 'function') {
        liveCustom.setTitle(trimmed);
      }
      renderToolbarStrip();
      syncEmptyDesktopWatermark();
      saveWorkspaceNow();
      showToast(t('renamedToast'));
      return;
    }

    const regEntry = registeredPanels.find(function (r) {
      return r.id === panelId;
    });
    const defaultTitle = (regEntry && regEntry.title) || panelId;
    const currentEffective =
      (typeof titleOverrides[panelId] === 'string' && titleOverrides[panelId].trim()) ||
      defaultTitle;

    if (!trimmed || trimmed === currentEffective) {
      renderToolbarStrip();
      return;
    }

    if (trimmed === defaultTitle) {
      delete titleOverrides[panelId];
    } else {
      titleOverrides[panelId] = trimmed;
    }

    const liveReg = panesMap.get(panelId);
    if (liveReg && typeof liveReg.setTitle === 'function') {
      liveReg.setTitle(trimmed);
    }

    renderToolbarStrip();
    syncEmptyDesktopWatermark();
    saveWorkspaceNow();
    showToast(t('renamedToast'));
  }

  function resetPanelDefaultName(panelId) {
    if (!panelId) return;
    delete titleOverrides[panelId];
    const regEntry = registeredPanels.find(function (r) {
      return r.id === panelId;
    });
    const defaultTitle = (regEntry && regEntry.title) || panelId;
    const liveReg = panesMap.get(panelId);
    if (liveReg && typeof liveReg.setTitle === 'function') {
      liveReg.setTitle(defaultTitle);
    }
    renderToolbarStrip();
    syncEmptyDesktopWatermark();
    saveWorkspaceNow();
    showToast(t('renamedToast'));
  }

  function startInlineChipRename(panelId) {
    closeContextMenu();
    if (!panelStripEl || !panelId) return;

    const item = findCatalogItemById(panelId);
    if (!item) return;

    let targetChip = null;
    const chips = panelStripEl.querySelectorAll('.omni-panel-chip');
    for (let i = 0; i < chips.length; i++) {
      if (chips[i].dataset.chipId === panelId) {
        targetChip = chips[i];
        break;
      }
    }
    if (!targetChip) {
      openCustomModal(item);
      return;
    }

    const mainBtn = targetChip.querySelector('.omni-chip-main');
    if (!mainBtn) {
      openCustomModal(item);
      return;
    }

    mainBtn.style.display = 'none';

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'omni-chip-rename-input';
    input.maxLength = 48;
    input.value = item.title;
    input.style.width =
      Math.max(92, Math.min(210, item.title.length * 11 + 28)) + 'px';

    let finished = false;
    const commit = function () {
      if (finished) return;
      finished = true;
      renamePanel(panelId, input.value);
    };
    const cancel = function () {
      if (finished) return;
      finished = true;
      renderToolbarStrip();
    };

    ['pointerdown', 'mousedown', 'click', 'dblclick', 'contextmenu'].forEach(function (evtName) {
      input.addEventListener(evtName, function (ev) {
        ev.stopPropagation();
      });
    });

    input.addEventListener('keydown', function (ev) {
      ev.stopPropagation();
      if (ev.key === 'Enter') {
        ev.preventDefault();
        commit();
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        cancel();
      }
    });

    input.addEventListener('blur', function () {
      commit();
    });

    targetChip.insertBefore(input, mainBtn);
    input.focus();
    input.select();
  }

  function closeContextMenu() {
    if (contextMenuEl && !contextMenuEl.hidden) {
      contextMenuEl.hidden = true;
      contextMenuEl.innerHTML = '';
    }
  }

  function openContextMenuForItem(clientX, clientY, item, source) {
    if (!contextMenuEl || !item) return;
    closeUiSettingsPopover();
    contextMenuEl.innerHTML = '';

    function addMenuItem(label, svgHtml, onClick, isDanger) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'omni-ctx-item' + (isDanger ? ' is-danger' : '');
      btn.setAttribute('role', 'menuitem');
      btn.innerHTML = svgHtml + '<span></span>';
      btn.querySelector('span').textContent = label;
      btn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        closeContextMenu();
        onClick();
      });
      contextMenuEl.appendChild(btn);
    }

    function addSeparator() {
      const sep = document.createElement('div');
      sep.className = 'omni-ctx-sep';
      contextMenuEl.appendChild(sep);
    }

    addMenuItem(t('ctxRename'), SVG_EDIT, function () {
      if (source === 'window') {
        openCustomModal(item);
      } else {
        startInlineChipRename(item.id);
      }
    });

    if (item.isCustom && source !== 'window') {
      addMenuItem(t('ctxEditCustom'), SVG_EXTERNAL, function () {
        openCustomModal(item);
      });
    }

    if (!item.isCustom && item.hasTitleOverride) {
      addMenuItem(t('ctxResetName'), SVG_REFRESH, function () {
        resetPanelDefaultName(item.id);
      });
    }

    const livePane = panesMap.get(item.id);
    const liveFrame = livePane && livePane.frameId ? framesMap.get(livePane.frameId) : null;
    if (livePane && liveFrame) {
      addSeparator();

      const isComposite = DockTree && DockTree.isCompositeTree(liveFrame.tree);
      if (isComposite) {
        addMenuItem(t('ctxDetachPane'), SVG_DETACH, function () {
          detachPaneToNewFrame(item.id, null);
        });
      } else if (canPaneDockBack(livePane)) {
        const hint = resolveEffectiveHomeDock(livePane);
        const targetPane = hint ? panesMap.get(hint.targetId) : null;
        addMenuItem(
          t('ctxDockBack', (targetPane && targetPane.title) || (hint && hint.targetId) || ''),
          SVG_DOCK_BACK,
          function () {
            dockBackPane(item.id);
          }
        );
      } else {
        // 快捷与最近的其他可见窗口右拼 / 合并为标签页
        let peerPane = null;
        for (let i = frameStack.length - 1; i >= 0; i--) {
          const f = frameStack[i];
          if (!f || f.minimized || f.id === liveFrame.id) continue;
          const pids = DockTree ? DockTree.collectPanelIds(f.tree) : [];
          if (pids.length > 0 && panesMap.has(pids[0])) {
            peerPane = panesMap.get(pids[0]);
            break;
          }
        }
        if (peerPane) {
          addMenuItem(t('ctxDockRightWith', peerPane.title), SVG_DOCK_BACK, function () {
            dockPaneIntoTarget(item.id, peerPane.id, 'right', 0.5);
          });
          addMenuItem(t('ctxMergeTabWith', peerPane.title), SVG_PLUS, function () {
            dockPaneIntoTarget(item.id, peerPane.id, 'tab', 0.5);
          });
        }
      }

      addSeparator();
      addMenuItem(t('winReloadTip'), SVG_REFRESH, function () {
        reloadPaneIframe(item.id);
      });
      if (liveFrame.minimized) {
        addMenuItem(t('ctxRestoreWin'), SVG_MAXIMIZE, function () {
          setFrameMinimized(liveFrame.id, false);
        });
      } else {
        addMenuItem(t('winMinimizeTip'), SVG_MINIMIZE, function () {
          setFrameMinimized(liveFrame.id, true);
        });
      }
      addMenuItem(t('ctxPaneSettings'), SVG_SETTINGS, function () {
        togglePaneSettingsPopover({ kind: 'pane', id: item.id }, null, { x: clientX, y: clientY });
      });
      addMenuItem(
        livePane.styleInject !== false ? t('ctxStyleInjectOn') : t('ctxStyleInjectOff'),
        SVG_EDIT,
        function () {
          livePane.styleInject = livePane.styleInject === false;
          syncSingleIframeTheme(livePane);
          syncAllPaneSettingsButtons();
          scheduleSaveWorkspace();
        }
      );
      addMenuItem(t('winCloseTip'), SVG_CLOSE, function () {
        closePane(item.id);
      });
    }

    if (item.isCustom) {
      addSeparator();
      addMenuItem(
        t('ctxRemoveCustom'),
        SVG_CLOSE,
        function () {
          removeCustomPanelDefinition(item.id);
        },
        true
      );
    }

    contextMenuEl.style.left = '0px';
    contextMenuEl.style.top = '0px';
    contextMenuEl.hidden = false;

    const rect = contextMenuEl.getBoundingClientRect();
    const clampedLeft = Math.max(6, Math.min(clientX, window.innerWidth - rect.width - 6));
    const clampedTop = Math.max(6, Math.min(clientY, window.innerHeight - rect.height - 6));
    contextMenuEl.style.left = Math.round(clampedLeft) + 'px';
    contextMenuEl.style.top = Math.round(clampedTop) + 'px';
  }

  function openEditModalForWindowId(winId) {
    const item = findCatalogItemById(winId);
    if (item) {
      openCustomModal(item);
    }
  }

  function openOrFocusPanel(panelDef, customOpts) {
    if (!panelDef || !panelDef.id) return;

    const existingPane = panesMap.get(panelDef.id);
    if (existingPane) {
      const frame = existingPane.frameId ? framesMap.get(existingPane.frameId) : null;
      if (frame) {
        if (frame.minimized) {
          setFrameMinimized(frame.id, false);
        } else {
          focusFrame(frame.id);
        }
        if (DockTree) {
          const leaf = DockTree.findLeafByPanelId(frame.tree, existingPane.id);
          const wasHidden = leaf && (leaf.collapsed || leaf.activeTabId !== existingPane.id);
          if (wasHidden) {
            DockTree.setActivePanelInTree(frame.tree, existingPane.id);
            rebuildFrameDom(frame);
          }
        }
        frame.el.classList.remove('omni-window-flash');
        void frame.el.offsetWidth;
        frame.el.classList.add('omni-window-flash');
      }
      renderToolbarStrip();
      syncEmptyDesktopWatermark();
      return;
    }

    const validated = normalizeAndValidateUrl(panelDef.url);
    if (!validated.ok) {
      showToast(validated.error);
      return;
    }

    const extra = customOpts || {};
    const regSelf = !panelDef.isCustom ? getRegisteredPanelById(panelDef.id) : null;
    const dockSpec = (regSelf && regSelf.defaultDock) || panelDef.defaultDock || null;

    // 情况 1：此面板声明了 defaultDock.target 且目标面板已打开 -> 直接自动拼入目标窗口
    if (!extra.skipDefaultDock && dockSpec && dockSpec.target && DockTree) {
      const targetReg = getRegisteredPanelById(dockSpec.target);
      const targetId = targetReg ? targetReg.id : dockSpec.target;
      const targetPane = targetId ? panesMap.get(targetId) : null;
      if (targetPane && targetPane.frameId && framesMap.has(targetPane.frameId)) {
        const side = DockTree.normalizeSide(dockSpec.side);
        const ratio = DockTree.clampRatio(dockSpec.ratio, 0.45);
        const newPane = createPaneRecord({
          id: panelDef.id,
          title: panelDef.title || panelDef.id,
          url: validated.url,
          isCustom: Boolean(panelDef.isCustom),
          styleInject:
            extra.styleInject !== undefined
              ? Boolean(extra.styleInject)
              : panelDef.allowStyleInjection !== false,
          homeDock: { targetId: targetId, side: side, ratio: ratio }
        });
        dockPaneIntoTarget(newPane.id, targetId, side, ratio, {
          collapsed: Boolean(dockSpec.collapsed),
          silent: true
        });
        return;
      }
    }

    // 情况 2：打开主面板时，查找同组中声明了 defaultDock.target === 主面板 且 openTogether !== false 的未打开伴生面板
    const companions = [];
    if (!extra.skipDefaultDock && !panelDef.isCustom && DockTree) {
      const selfLower = String(panelDef.id).trim().toLowerCase();
      registeredPanels.forEach(function (cand) {
        if (!cand || !cand.id || !cand.defaultDock || !cand.defaultDock.target) return;
        if (cand.defaultDock.openTogether === false) return;
        if (String(cand.defaultDock.target).trim().toLowerCase() !== selfLower) return;
        if (panesMap.has(cand.id)) return;
        const candUrl = normalizeAndValidateUrl(cand.url);
        if (!candUrl.ok) return;
        const override =
          typeof titleOverrides[cand.id] === 'string' && titleOverrides[cand.id].trim()
            ? titleOverrides[cand.id].trim()
            : '';
        companions.push({
          id: cand.id,
          title: override || cand.title || cand.id,
          url: candUrl.url,
          allowStyleInjection: cand.allowStyleInjection !== false,
          defaultDock: cand.defaultDock
        });
      });
    }

    if (companions.length > 0 && DockTree) {
      const primaryPane = createPaneRecord({
        id: panelDef.id,
        title: panelDef.title || panelDef.id,
        url: validated.url,
        isCustom: false,
        styleInject:
          extra.styleInject !== undefined
            ? Boolean(extra.styleInject)
            : panelDef.allowStyleInjection !== false
      });

      let tree = DockTree.makeLeaf([primaryPane.id], primaryPane.id);
      let firstDirection = 'horizontal';

      companions.forEach(function (comp) {
        const side = DockTree.normalizeSide(comp.defaultDock.side);
        const ratio = DockTree.clampRatio(comp.defaultDock.ratio, 0.45);
        if (side === 'top' || side === 'bottom') {
          firstDirection = 'vertical';
        }
        createPaneRecord({
          id: comp.id,
          title: comp.title,
          url: comp.url,
          isCustom: false,
          styleInject: comp.allowStyleInjection !== false,
          homeDock: { targetId: primaryPane.id, side: side, ratio: ratio }
        });
        tree = DockTree.dockPanelIntoTree(tree, primaryPane.id, comp.id, side, ratio, {
          collapsed: Boolean(comp.defaultDock.collapsed)
        });
      });

      const compFrame = createFrameRecord({
        tree: tree,
        box: extra.box || computeCompositeFloatingBox(firstDirection),
        freeBox: extra.freeBox || null,
        snapZone: extra.snapZone || null,
        maximized: Boolean(extra.maximized),
        minimized: Boolean(extra.minimized)
      });
      rebuildFrameDom(compFrame);
      syncDockBackButtonsAllFrames();
      syncStackOrderAndFocus();
      renderToolbarStrip();
      syncEmptyDesktopWatermark();
      scheduleSaveWorkspace();
      return;
    }

    // 情况 3：普通独立纯净窗口
    let homeDock = null;
    if (dockSpec && dockSpec.target && DockTree) {
      const targetReg = getRegisteredPanelById(dockSpec.target);
      homeDock = {
        targetId: targetReg ? targetReg.id : dockSpec.target,
        side: DockTree.normalizeSide(dockSpec.side),
        ratio: DockTree.clampRatio(dockSpec.ratio, 0.45)
      };
    }

    createSinglePaneWindow({
      id: panelDef.id,
      title: panelDef.title || panelDef.id,
      url: validated.url,
      isCustom: Boolean(panelDef.isCustom),
      box: extra.box || computeDefaultFloatingBox(),
      freeBox: extra.freeBox || null,
      snapZone: extra.snapZone || null,
      maximized: Boolean(extra.maximized),
      minimized: Boolean(extra.minimized),
      styleInject:
        extra.styleInject !== undefined
          ? Boolean(extra.styleInject)
          : panelDef.allowStyleInjection !== false,
      homeDock: homeDock
    });

    syncDockBackButtonsAllFrames();
    syncStackOrderAndFocus();
    renderToolbarStrip();
    syncEmptyDesktopWatermark();
    scheduleSaveWorkspace();
  }

  function arrangeWindows(mode) {
    if (frameStack.length === 0) {
      showToast(t('noWindowsToArrange'));
      return;
    }

    frameStack.forEach(function (f) {
      f.minimized = false;
      f.maximized = false;
      f.snapZone = null;
    });

    const count = frameStack.length;
    const host = getHostBounds();
    const W = host.width;
    const H = host.height;

    if (mode === 'cascade') {
      const maxFitW = Math.max(MIN_WINDOW_WIDTH, W - 16);
      const maxFitH = Math.max(MIN_WINDOW_HEIGHT, H - 16);
      const w = Math.min(maxFitW, Math.round(Math.max(260, Math.min(920, W * 0.68))));
      const h = Math.min(maxFitH, Math.round(Math.max(200, Math.min(640, H * 0.72))));
      frameStack.forEach(function (frame, i) {
        const step = (i % 6) * 28;
        const left = Math.min(Math.max(8, 20 + step), Math.max(8, W - w - 8));
        const top = Math.min(Math.max(8, 16 + step), Math.max(8, H - h - 8));
        applyFrameGeometry(frame, { left: left, top: top, width: w, height: h });
        frame.freeBox = { ...frame.box };
        syncFrameStateClasses(frame);
      });
    } else if (mode === 'vertical') {
      const eachH = Math.max(120, Math.floor(H / count));
      frameStack.forEach(function (frame, i) {
        const top = i * eachH;
        const height = i === count - 1 ? H - top : eachH;
        frame.snapZone = count === 2 ? (i === 0 ? 'top' : 'bottom') : 'tile-v';
        applyFrameGeometry(frame, { left: 0, top: top, width: W, height: height });
        syncFrameStateClasses(frame);
      });
    } else if (mode === 'horizontal') {
      const eachW = Math.max(180, Math.floor(W / count));
      frameStack.forEach(function (frame, i) {
        const left = i * eachW;
        const width = i === count - 1 ? W - left : eachW;
        frame.snapZone = count === 2 ? (i === 0 ? 'left' : 'right') : 'tile-h';
        applyFrameGeometry(frame, { left: left, top: 0, width: width, height: H });
        syncFrameStateClasses(frame);
      });
    }

    syncStackOrderAndFocus();
    renderToolbarStrip();
    syncEmptyDesktopWatermark();
    notifyAllWindowsVisibility();
    scheduleSaveWorkspace();
  }

  function syncEmptyDesktopWatermark() {
    if (!emptyDesktopEl || !wmActionsEl) return;

    const hasVisibleWindow = frameStack.some(function (f) {
      return !f.minimized;
    });
    emptyDesktopEl.classList.toggle('has-floating-windows', hasVisibleWindow);

    wmActionsEl.innerHTML = '';
    const catalog = getAllCatalogPanels();
    catalog.forEach(function (panelDef) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'omni-action-btn primary';
      btn.textContent = t('wmOpenPrefix') + panelDef.title;
      btn.addEventListener('click', function () {
        openOrFocusPanel(panelDef);
      });
      wmActionsEl.appendChild(btn);
    });

    const customBtn = document.createElement('button');
    customBtn.type = 'button';
    customBtn.className = 'omni-action-btn';
    customBtn.innerHTML = SVG_PLUS + '<span></span>';
    customBtn.querySelector('span').textContent = t('addCustomBtn');
    customBtn.addEventListener('click', function () {
      openCustomModal(null);
    });
    wmActionsEl.appendChild(customBtn);
  }

  function removeCustomPanelDefinition(customId) {
    customPanels = customPanels.filter(function (item) {
      return item.id !== customId;
    });
    if (panesMap.has(customId)) {
      closePane(customId);
    }
    renderToolbarStrip();
    syncEmptyDesktopWatermark();
    scheduleSaveWorkspace();
  }

  function renderToolbarStrip() {
    if (!panelStripEl) return;
    panelStripEl.innerHTML = '';

    const catalog = getAllCatalogPanels();
    if (catalog.length === 0) {
      const emptyHint = document.createElement('span');
      emptyHint.className = 'omni-strip-placeholder';
      emptyHint.textContent = t('emptyPanelsHint');
      panelStripEl.appendChild(emptyHint);
      return;
    }

    const topFrame = getTopmostVisibleFrame();

    catalog.forEach(function (item) {
      const livePane = panesMap.get(item.id);
      const liveFrame = livePane && livePane.frameId ? framesMap.get(livePane.frameId) : null;
      const isOpen = Boolean(livePane && liveFrame);
      const isMinimized = Boolean(isOpen && liveFrame.minimized);
      const isVisibleInTree = Boolean(
        isOpen && !isMinimized && (!DockTree || DockTree.isPanelVisibleInTree(liveFrame.tree, item.id))
      );
      const isFocused = Boolean(isVisibleInTree && topFrame === liveFrame);

      const chip = document.createElement('div');
      chip.dataset.chipId = item.id;
      chip.className =
        'omni-panel-chip' +
        (isOpen ? ' is-open' : '') +
        (isFocused ? ' is-focused' : '') +
        (isMinimized ? ' is-minimized' : '');

      chip.addEventListener('contextmenu', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        openContextMenuForItem(ev.clientX, ev.clientY, item, 'chip');
      });

      const mainBtn = document.createElement('button');
      mainBtn.type = 'button';
      mainBtn.className = 'omni-chip-main';
      mainBtn.title = isMinimized
        ? t('chipRestoreMinimized') + item.title
        : (isOpen ? t('chipFocusOpen') : t('chipOpenNew')) +
          item.title +
          ' (' +
          item.url +
          ')';

      const dot = document.createElement('span');
      dot.className = 'omni-chip-dot';
      mainBtn.appendChild(dot);

      const label = document.createElement('span');
      label.className = 'omni-chip-label';
      label.textContent = item.title;
      mainBtn.appendChild(label);

      if (item.isCustom) {
        const badge = document.createElement('span');
        badge.className = 'omni-chip-badge';
        badge.textContent = t('customBadge');
        mainBtn.appendChild(badge);
      }

      mainBtn.addEventListener('click', function () {
        const now = performance.now();
        if (lastChipClickId === item.id && now - lastChipClickTime < 340) {
          lastChipClickId = null;
          lastChipClickTime = 0;
          startInlineChipRename(item.id);
          return;
        }
        lastChipClickId = item.id;
        lastChipClickTime = now;
        openOrFocusPanel(item);
      });

      chip.appendChild(mainBtn);

      if (item.isCustom) {
        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'omni-chip-remove';
        removeBtn.title = t('removeCustomTip');
        removeBtn.setAttribute('aria-label', t('removeCustomTip'));
        removeBtn.innerHTML = SVG_CLOSE;
        removeBtn.addEventListener('click', function (ev) {
          ev.stopPropagation();
          removeCustomPanelDefinition(item.id);
        });
        chip.appendChild(removeBtn);
      }

      panelStripEl.appendChild(chip);
    });
  }

  /* ==========================================================================
     面板注册表 API 拉取 (GET /api/v1/omniscreen/panels)
     ========================================================================== */
  function sanitizeDefaultDockSpec(rawDock) {
    if (!rawDock || typeof rawDock !== 'object') return null;
    const target = typeof rawDock.target === 'string' ? rawDock.target.trim() : '';
    if (!target) return null;
    return {
      target: target,
      side: DockTree ? DockTree.normalizeSide(rawDock.side) : 'right',
      ratio: DockTree ? DockTree.clampRatio(rawDock.ratio, 0.45) : 0.45,
      openTogether: rawDock.openTogether !== false,
      collapsible: rawDock.collapsible !== false,
      collapsed: Boolean(rawDock.collapsed)
    };
  }

  async function fetchRegisteredPanels(showFeedback) {
    const apiUrl = resolvePanelsApiUrl();
    try {
      const resp = await fetch(apiUrl, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store'
      });

      if (!resp.ok) {
        throw new Error('HTTP ' + resp.status);
      }

      const payload = await resp.json();
      const list = Array.isArray(payload)
        ? payload
        : payload && Array.isArray(payload.data)
          ? payload.data
          : [];

      const sanitized = [];
      const seen = new Set();
      for (let i = 0; i < list.length; i++) {
        const raw = list[i];
        if (!raw || typeof raw !== 'object') continue;
        const id = typeof raw.id === 'string' ? raw.id.trim() : '';
        const urlCheck = normalizeAndValidateUrl(raw.url);
        if (!id || !urlCheck.ok || seen.has(id)) continue;
        seen.add(id);
        sanitized.push({
          id: id,
          title:
            typeof raw.title === 'string' && raw.title.trim()
              ? raw.title.trim()
              : id,
          url: urlCheck.url,
          allowStyleInjection: raw.allowStyleInjection !== false,
          groupId: typeof raw.groupId === 'string' ? raw.groupId.trim() : '',
          groupTitle: typeof raw.groupTitle === 'string' ? raw.groupTitle.trim() : '',
          defaultDock: sanitizeDefaultDockSpec(raw.defaultDock)
        });
      }

      registeredPanels = sanitized;
      hasFetchedPanelCatalog = true;
      reconcileOpenWindowsWithCatalog();
      renderToolbarStrip();
      syncEmptyDesktopWatermark();

      if (showFeedback) {
        showToast(t('syncedPanelsToast', registeredPanels.length));
      }
      return true;
    } catch (err) {
      console.warn('[OmniScreen] Failed to fetch panel registry (' + apiUrl + '):', err);
      renderToolbarStrip();
      syncEmptyDesktopWatermark();
      if (showFeedback) {
        showToast(t('fetchPanelsFailedToast'));
      }
      return false;
    }
  }

  /* ==========================================================================
     JSON 持久化 (Schema v5 分屏/标签树 + v1~v4 无损迁移 + 损坏自动回退空工作台)
     ========================================================================== */
  function clearAllWindows() {
    const pSnap = Array.from(panesMap.values());
    pSnap.forEach(function (p) {
      destroyPaneRecord(p);
    });
    const fSnap = frameStack.slice();
    fSnap.forEach(function (f) {
      destroyFrameShellOnly(f);
    });
    frameStack.length = 0;
    framesMap.clear();
    panesMap.clear();
  }

  function saveWorkspaceNow() {
    if (isBootstrapping || isDormantAfterPopout) return;
    pendingSave = false;
    try {
      const paneMeta = {};
      panesMap.forEach(function (p, pid) {
        paneMeta[pid] = {
          id: p.id,
          title: p.title,
          url: p.url,
          isCustom: Boolean(p.isCustom),
          styleInject: p.styleInject !== false,
          themeOverride: p.themeOverride || null,
          homeDock: p.homeDock ? { ...p.homeDock } : null
        };
      });

      const serializedFrames = frameStack.map(function (f) {
        return {
          id: f.id,
          left: f.box.left,
          top: f.box.top,
          width: f.box.width,
          height: f.box.height,
          freeBox: f.freeBox ? { ...f.freeBox } : { ...f.box },
          snapZone: f.snapZone || null,
          maximized: Boolean(f.maximized),
          minimized: Boolean(f.minimized),
          tree: DockTree ? DockTree.serializeTree(f.tree) : null
        };
      });

      const snapshot = {
        version: SCHEMA_VERSION,
        savedAt: Date.now(),
        showSlimTitlebar: Boolean(showSlimTitlebar),
        layoutLocked: Boolean(layoutLocked),
        titleOverrides: { ...titleOverrides },
        customPanels: customPanels.map(function (p) {
          return { id: p.id, title: p.title, url: p.url };
        }),
        paneMeta: paneMeta,
        frames: serializedFrames
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
      if (profileSlots && profileSlots[activeProfileSlot]) {
        profileSlots[activeProfileSlot].workspaceSnapshot = snapshot;
        saveProfilesStore();
      }
    } catch (err) {
      console.warn('[OmniScreen] Failed to save workspace to localStorage:', err);
    }
  }

  function scheduleSaveWorkspace() {
    if (isBootstrapping || isDormantAfterPopout) return;
    pendingSave = true;
    if (saveTimerId) {
      clearTimeout(saveTimerId);
    }
    saveTimerId = setTimeout(saveWorkspaceNow, SAVE_DEBOUNCE_MS);
  }

  function parseSavedTitleOverrides(rawObj) {
    const clean = {};
    if (rawObj && typeof rawObj === 'object' && !Array.isArray(rawObj)) {
      Object.keys(rawObj).forEach(function (k) {
        const id = k.trim();
        const val = typeof rawObj[k] === 'string' ? rawObj[k].trim() : '';
        if (id && val) {
          clean[id] = val.slice(0, 48);
        }
      });
    }
    return clean;
  }

  function parseSavedCustomPanels(list) {
    const restoredCustom = [];
    const seenCustomIds = new Set();
    if (Array.isArray(list)) {
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        if (!item || typeof item !== 'object') continue;
        const id = typeof item.id === 'string' ? item.id.trim() : '';
        const urlCheck = normalizeAndValidateUrl(item.url);
        if (!id || !urlCheck.ok || seenCustomIds.has(id)) continue;
        seenCustomIds.add(id);
        restoredCustom.push({
          id: id,
          title:
            typeof item.title === 'string' && item.title.trim()
              ? item.title.trim()
              : inferTitleFromUrl(urlCheck.url),
          url: urlCheck.url
        });
      }
    }
    return restoredCustom;
  }

  /**
   * 尝试从 localStorage 恢复布局：
   * - 支持 v4 原生扁平窗口结构直接恢复；
   * - 支持 v1 / v2 / v3 (Dockview 旧格式) 自动提取自定义页面与窗口坐标无损升级；
   * - 若 JSON 损坏或包含未知高版本号，捕获异常清除脏缓存并安全回退到空工作台。
   */
  function tryRestoreWorkspaceFromStorage() {
    let raw = null;
    try {
      raw = window.localStorage.getItem(STORAGE_KEY);
    } catch (err) {
      console.warn('[OmniScreen] localStorage unavailable, using default layout:', err);
      return 'empty-first-run';
    }

    if (raw === null) {
      return 'empty-first-run';
    }

    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Invalid workspace JSON root');
      }

      // 旧版 v1 ~ v3 存档平滑迁移到 v4 原生引擎
      if (parsed.version === 1 || parsed.version === 2 || parsed.version === 3) {
        titleOverrides = parseSavedTitleOverrides(parsed.titleOverrides);
        customPanels = parseSavedCustomPanels(parsed.customPanels);
        showSlimTitlebar = Boolean(parsed.showSlimTitlebar);
        applyChromeModeUI();

        // 若是 v3 浮动窗口存档，顺手提取之前已经摆好的窗口位置尺寸直接还原
        if (
          parsed.version === 3 &&
          parsed.layout &&
          parsed.layout.panels &&
          typeof parsed.layout.panels === 'object'
        ) {
          const panelsObj = parsed.layout.panels;
          const floatArr = Array.isArray(parsed.layout.floatingGroups)
            ? parsed.layout.floatingGroups
            : [];
          const savedZones =
            parsed.snapZones && typeof parsed.snapZones === 'object' ? parsed.snapZones : {};
          const minSet = new Set(
            Array.isArray(parsed.minimizedGroups) ? parsed.minimizedGroups : []
          );

          let migratedCount = 0;
          floatArr.forEach(function (fg) {
            const gid = fg && fg.data && fg.data.id;
            const views = fg && fg.data && Array.isArray(fg.data.views) ? fg.data.views : [];
            const pos = fg && fg.position ? fg.position : null;
            const firstId = views[0];
            const pState = firstId ? panelsObj[firstId] : null;
            const urlCheck = normalizeAndValidateUrl(pState && pState.params && pState.params.url);
            if (!firstId || !pState || !urlCheck.ok) return;

            const zName = typeof savedZones[gid] === 'string' ? savedZones[gid] : null;
            const box = pos
              ? {
                  left: Number.isFinite(pos.left) ? pos.left : 40,
                  top: Number.isFinite(pos.top) ? pos.top : 30,
                  width: Number.isFinite(pos.width) ? pos.width : 760,
                  height: Number.isFinite(pos.height) ? pos.height : 540
                }
              : computeDefaultFloatingBox(migratedCount);

            createSinglePaneWindow({
              id: firstId,
              title: pState.title || firstId,
              url: urlCheck.url,
              isCustom: Boolean(pState.params && pState.params.isCustom),
              box: box,
              snapZone: zName && zName !== 'maximized' ? zName : null,
              maximized: zName === 'maximized',
              minimized: Boolean(gid && minSet.has(gid))
            });
            migratedCount++;
          });

          if (migratedCount > 0) {
            syncDockBackButtonsAllFrames();
            syncStackOrderAndFocus();
            return 'migrated-v3-with-windows';
          }
        }

        return 'migrated-legacy';
      }

      // v4 扁平窗口结构平滑升级为 v5 复合窗口结构（同时执行离线/改名面板僵尸窗清理）
      if (parsed.version === 4 && Array.isArray(parsed.windows)) {
        const resV4 = restoreFromV4Snapshot(parsed);
        return resV4 ? 'restored-pruned' : 'migrated-v4';
      }

      if (parsed.version !== SCHEMA_VERSION || !Array.isArray(parsed.frames)) {
        throw new Error('Unsupported or malformed workspace schema: ' + parsed.version);
      }

      const prunedV5 = restoreFromV5Snapshot(parsed);
      return prunedV5 ? 'restored-pruned' : 'restored';
    } catch (err) {
      console.warn(
        '[OmniScreen] Corrupted or incompatible localStorage state; falling back to empty workspace:',
        err
      );
      customPanels = [];
      titleOverrides = {};
      showSlimTitlebar = false;
      applyChromeModeUI();
      clearAllWindows();
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch (_) {}
      showToast(t('corruptedFallbackToast'), 3600);
      return 'fallback-corrupted';
    }
  }

  function restoreFromV4Snapshot(parsed) {
    showSlimTitlebar = Boolean(parsed.showSlimTitlebar);
    layoutLocked = Boolean(parsed.layoutLocked);
    applyChromeModeUI();
    applyLayoutLockUI();
    titleOverrides = parseSavedTitleOverrides(parsed.titleOverrides);
    customPanels = parseSavedCustomPanels(parsed.customPanels);
    const customById = new Map(
      customPanels.map(function (cp) {
        return [cp.id, cp];
      })
    );

    const seenWinIds = new Set();
    let prunedStale = false;
    for (let i = 0; i < parsed.windows.length; i++) {
      const w = parsed.windows[i];
      if (!w || typeof w !== 'object') {
        throw new Error('Corrupted window entry at index ' + i);
      }
      const id = typeof w.id === 'string' ? w.id.trim() : '';
      const urlCheck = normalizeAndValidateUrl(w.url);
      if (!id || !urlCheck.ok) {
        throw new Error('Invalid window id or url in saved state');
      }
      if (seenWinIds.has(id)) continue;
      seenWinIds.add(id);

      const isCustom = Boolean(w.isCustom);
      const reg = !isCustom && hasFetchedPanelCatalog ? getRegisteredPanelById(id) : null;
      if (!isCustom && hasFetchedPanelCatalog && !reg) {
        prunedStale = true;
        continue;
      }
      const cp = isCustom ? customById.get(id) : null;
      const resolvedId = reg ? reg.id : id;
      const resolvedTitle = cp
        ? cp.title
        : !isCustom && titleOverrides[resolvedId]
          ? titleOverrides[resolvedId]
          : reg && reg.title
            ? reg.title
            : typeof w.title === 'string' && w.title.trim()
              ? w.title.trim()
              : resolvedId;
      const resolvedUrl = cp ? cp.url : reg && reg.url ? reg.url : urlCheck.url;
      if (reg && reg.url && reg.url !== urlCheck.url) {
        prunedStale = true;
      }

      createSinglePaneWindow({
        id: resolvedId,
        title: resolvedTitle,
        url: resolvedUrl,
        isCustom: isCustom,
        box: {
          left: Number(w.left),
          top: Number(w.top),
          width: Number(w.width),
          height: Number(w.height)
        },
        freeBox: w.freeBox && typeof w.freeBox === 'object' ? w.freeBox : null,
        snapZone: typeof w.snapZone === 'string' ? w.snapZone : null,
        maximized: Boolean(w.maximized),
        minimized: Boolean(w.minimized),
        styleInject:
          typeof w.styleInject === 'boolean'
            ? w.styleInject
            : reg
              ? reg.allowStyleInjection !== false
              : true
      });
    }

    syncDockBackButtonsAllFrames();
    syncStackOrderAndFocus();
    return prunedStale;
  }

  function restoreFromV5Snapshot(parsed) {
    showSlimTitlebar = Boolean(parsed.showSlimTitlebar);
    layoutLocked = Boolean(parsed.layoutLocked);
    applyChromeModeUI();
    applyLayoutLockUI();
    titleOverrides = parseSavedTitleOverrides(parsed.titleOverrides);
    customPanels = parseSavedCustomPanels(parsed.customPanels);
    const customById = new Map(
      customPanels.map(function (cp) {
        return [cp.id, cp];
      })
    );
    const rawMeta =
      parsed.paneMeta && typeof parsed.paneMeta === 'object' ? parsed.paneMeta : {};

    const usedPanelIds = new Set();
    let prunedStale = false;

    for (let i = 0; i < parsed.frames.length; i++) {
      const rf = parsed.frames[i];
      if (!rf || typeof rf !== 'object' || !rf.tree) {
        throw new Error('Corrupted frame entry at index ' + i);
      }

      const pendingPanes = [];
      const tree = DockTree.deserializeTree(rf.tree, function (rawId) {
        const meta = rawMeta[rawId];
        const isCustom = Boolean(meta && meta.isCustom) || customById.has(rawId);
        const reg = !isCustom && hasFetchedPanelCatalog ? getRegisteredPanelById(rawId) : null;
        if (!isCustom && hasFetchedPanelCatalog && !reg) {
          prunedStale = true;
          return null;
        }
        const cp = isCustom ? customById.get(rawId) : null;
        const resolvedId = reg ? reg.id : rawId;
        if (usedPanelIds.has(resolvedId)) return null;

        const rawUrl = cp
          ? cp.url
          : reg && reg.url
            ? reg.url
            : meta && typeof meta.url === 'string'
              ? meta.url
              : '';
        const urlCheck = normalizeAndValidateUrl(rawUrl);
        if (!urlCheck.ok) {
          prunedStale = true;
          return null;
        }
        if (reg && meta && meta.url && reg.url !== meta.url) {
          prunedStale = true;
        }

        const resolvedTitle = cp
          ? cp.title
          : !isCustom && titleOverrides[resolvedId]
            ? titleOverrides[resolvedId]
            : reg && reg.title
              ? reg.title
              : meta && typeof meta.title === 'string' && meta.title.trim()
                ? meta.title.trim()
                : resolvedId;

        usedPanelIds.add(resolvedId);
        pendingPanes.push({
          id: resolvedId,
          title: resolvedTitle,
          url: urlCheck.url,
          isCustom: isCustom,
          styleInject:
            meta && typeof meta.styleInject === 'boolean'
              ? meta.styleInject
              : reg
                ? reg.allowStyleInjection !== false
                : true,
          themeOverride:
            meta && typeof meta.themeOverride === 'string' && meta.themeOverride.trim()
              ? meta.themeOverride.trim().toLowerCase()
              : null,
          homeDock:
            meta && meta.homeDock && typeof meta.homeDock === 'object'
              ? meta.homeDock
              : null
        });
        return resolvedId;
      });

      if (!tree) {
        prunedStale = true;
        continue;
      }

      pendingPanes.forEach(function (spec) {
        createPaneRecord(spec);
      });

      const frame = createFrameRecord({
        tree: tree,
        box: {
          left: Number(rf.left),
          top: Number(rf.top),
          width: Number(rf.width),
          height: Number(rf.height)
        },
        freeBox: rf.freeBox && typeof rf.freeBox === 'object' ? rf.freeBox : null,
        snapZone: typeof rf.snapZone === 'string' ? rf.snapZone : null,
        maximized: Boolean(rf.maximized),
        minimized: Boolean(rf.minimized)
      });
      rebuildFrameDom(frame);
    }

    syncDockBackButtonsAllFrames();
    syncStackOrderAndFocus();
    return prunedStale;
  }

  function applyDefaultLayout() {
    floatCascadeIndex = 0;
    if (registeredPanels.length > 0) {
      openOrFocusPanel(registeredPanels[0]);
    }
  }

  function resetWorkspaceToDefault() {
    isBootstrapping = true;
    try {
      if (saveTimerId) {
        clearTimeout(saveTimerId);
        saveTimerId = null;
      }
      pendingSave = false;
      customPanels = [];
      titleOverrides = {};
      showSlimTitlebar = false;
      layoutLocked = false;
      applyChromeModeUI();
      applyLayoutLockUI();
      floatCascadeIndex = 0;
      childBusSubs.clear();
      clearAllWindows();
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch (_) {}
      applyDefaultLayout();
    } finally {
      isBootstrapping = false;
    }
    renderToolbarStrip();
    syncEmptyDesktopWatermark();
    saveWorkspaceNow();
    showToast(t('resetDoneToast'));
  }

  /* ==========================================================================
     弹窗、独立小窗、浏览器缩放自适应与全局事件绑定
     ========================================================================== */
  function openCustomModal(editTarget) {
    if (!modalCustom) return;
    closeContextMenu();
    closeUiSettingsPopover();
    closePaneSettingsPopover();

    const isEditing = Boolean(
      editTarget &&
        typeof editTarget === 'object' &&
        typeof editTarget.id === 'string'
    );
    editingPanelItem = isEditing ? editTarget : null;

    customUrlErrorEl.hidden = true;
    customUrlErrorEl.textContent = '';

    if (isEditing) {
      if (modalCustomTitleEl) {
        modalCustomTitleEl.textContent = editTarget.isCustom
          ? t('editCustomModalTitle')
          : t('ctxRename');
      }
      if (btnSubmitCustom) {
        btnSubmitCustom.textContent = t('saveChangesBtn');
      }
      inputCustomTitle.value = editTarget.title || '';
      inputCustomTitle.placeholder =
        editTarget.defaultTitle || t('customNamePlaceholder');
      inputCustomUrl.value = editTarget.url || '';
      inputCustomUrl.disabled = !editTarget.isCustom;
      modalCustom.hidden = false;
      setTimeout(function () {
        inputCustomTitle.focus();
        inputCustomTitle.select();
      }, 20);
    } else {
      if (modalCustomTitleEl) {
        modalCustomTitleEl.textContent = t('customModalTitle');
      }
      if (btnSubmitCustom) {
        btnSubmitCustom.textContent = t('addAndOpenBtn');
      }
      inputCustomTitle.value = '';
      inputCustomTitle.placeholder = t('customNamePlaceholder');
      inputCustomUrl.value = '';
      inputCustomUrl.disabled = false;
      modalCustom.hidden = false;
      setTimeout(function () {
        inputCustomUrl.focus();
      }, 20);
    }
  }

  function closeCustomModal() {
    editingPanelItem = null;
    if (inputCustomUrl) {
      inputCustomUrl.disabled = false;
    }
    if (modalCustom) {
      modalCustom.hidden = true;
    }
  }

  function openResetModal() {
    if (!modalReset) return;
    closeContextMenu();
    closeUiSettingsPopover();
    closePaneSettingsPopover();
    modalReset.hidden = false;
    setTimeout(function () {
      btnConfirmReset.focus();
    }, 20);
  }

  function closeResetModal() {
    if (modalReset) {
      modalReset.hidden = true;
    }
  }

  function openStandalonePopoutWindow() {
    saveWorkspaceNow();

    const targetUrl = new URL(window.location.href);
    targetUrl.searchParams.set('popup', '1');
    if (currentThemeId && THEME_META[currentThemeId]) {
      targetUrl.searchParams.set('theme', currentThemeId);
    }

    const w = Math.max(760, Math.min(1360, Math.round(window.screen.availWidth * 0.72)));
    const h = Math.max(540, Math.min(880, Math.round(window.screen.availHeight * 0.76)));
    const left = Math.max(0, Math.round((window.screen.availWidth - w) * 0.5));
    const top = Math.max(0, Math.round((window.screen.availHeight - h) * 0.45));

    const popupWin = window.open(
      targetUrl.toString(),
      'OmniScreenPopup',
      'popup=yes,width=' +
        w +
        ',height=' +
        h +
        ',left=' +
        left +
        ',top=' +
        top +
        ',menubar=no,toolbar=no,location=no,status=no,resizable=yes,scrollbars=no'
    );

    if (!popupWin) {
      showToast(t('popupBlockedToast'));
      return;
    }

    try {
      popupWin.focus();
    } catch (_) {}

    isDormantAfterPopout = true;
    if (saveTimerId) {
      clearTimeout(saveTimerId);
      saveTimerId = null;
    }
    pendingSave = false;

    panesMap.forEach(function (pane) {
      try {
        pane.iframe.src = 'about:blank';
      } catch (_) {}
    });

    const dormantOverlay = document.createElement('div');
    dormantOverlay.className = 'omni-popout-dormant';
    const card = document.createElement('div');
    card.className = 'omni-watermark-card';
    const h3 = document.createElement('h3');
    h3.className = 'omni-watermark-title';
    h3.textContent = t('dormantTitle');
    const p = document.createElement('p');
    p.className = 'omni-watermark-subtitle';
    p.textContent = t('dormantSubtitle');
    const acts = document.createElement('div');
    acts.className = 'omni-watermark-actions';
    const resumeBtn = document.createElement('button');
    resumeBtn.type = 'button';
    resumeBtn.className = 'omni-action-btn primary';
    resumeBtn.textContent = t('dormantResumeBtn');
    resumeBtn.addEventListener('click', function () {
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('popup');
      window.location.replace(cleanUrl.toString());
    });
    acts.appendChild(resumeBtn);
    card.appendChild(h3);
    card.appendChild(p);
    card.appendChild(acts);
    dormantOverlay.appendChild(card);
    document.body.appendChild(dormantOverlay);
  }

  function initPopoutButtonVisibility() {
    let isEmbedded = false;
    try {
      isEmbedded = window.self !== window.top;
    } catch (_) {
      isEmbedded = true;
    }
    if (isEmbedded) {
      document.body.classList.add('embedded-mode');
    }
    if (!btnPopoutWindow) return;
    const isPopupMode =
      isEmbedded ||
      window.location.search.includes('popup=1') ||
      Boolean(window.opener);

    if (isPopupMode) {
      btnPopoutWindow.style.display = 'none';
    }
  }

  /**
   * 浏览器视口尺寸或 DPI 改变时：
   * 1. 半屏/四分屏/最大化吸附窗口自动按新视口比例重新贴合；
   * 2. 自由浮动窗口如果因浏览器缩小而完全跑出可视区，自动拉回保证至少留出可抓握区域，并重新对齐物理像素。
   */
  function handleViewportResize() {
    const host = getHostBounds();
    const minVisW = 90;
    const minVisH = 28;

    frameStack.forEach(function (frame) {
      if (frame.maximized) {
        applyFrameGeometry(frame, computeZoneRectByName('maximized'));
        return;
      }
      if (frame.snapZone) {
        const zRect = computeZoneRectByName(frame.snapZone);
        if (zRect) {
          applyFrameGeometry(frame, zRect);
          return;
        }
      }
      const clampedLeft = Math.max(
        -frame.box.width + minVisW,
        Math.min(host.width - minVisW, frame.box.left)
      );
      const clampedTop = Math.max(0, Math.min(host.height - minVisH, frame.box.top));
      applyFrameGeometry(frame, {
        left: clampedLeft,
        top: clampedTop,
        width: frame.box.width,
        height: frame.box.height
      });
    });
  }

  function bindUiEvents() {
    initPopoutButtonVisibility();
    if (btnPopoutWindow) {
      btnPopoutWindow.addEventListener('click', openStandalonePopoutWindow);
    }

    btnRefreshRegistry.addEventListener('click', async function () {
      triggerSpinFeedback(btnRefreshRegistry);
      await triggerBackendRescanSafe();
      await Promise.all([fetchRegisteredPanels(true), fetchThemeRegistry()]);
    });

    btnArrangeCascade.addEventListener('click', function () {
      arrangeWindows('cascade');
    });
    btnArrangeVertical.addEventListener('click', function () {
      arrangeWindows('vertical');
    });
    btnArrangeHorizontal.addEventListener('click', function () {
      arrangeWindows('horizontal');
    });

    if (btnToggleChrome) {
      btnToggleChrome.addEventListener('click', function () {
        showSlimTitlebar = !showSlimTitlebar;
        applyChromeModeUI();
        if (uiSettingsPopover && uiSettingsPopover.classList.contains('open')) {
          positionUiSettingsPopover();
        }
        scheduleSaveWorkspace();
        showToast(showSlimTitlebar ? t('chromeOnToast') : t('chromeOffToast'));
      });
    }

    if (btnLockLayout) {
      btnLockLayout.addEventListener('click', function () {
        layoutLocked = !layoutLocked;
        applyLayoutLockUI();
        scheduleSaveWorkspace();
        showToast(layoutLocked ? t('lockLayoutOnToast') : t('lockLayoutOffToast'));
      });
    }

    if (btnHealthStatus) {
      btnHealthStatus.addEventListener('click', function () {
        updateHealthIndicator('connecting');
        connectEventBus();
        fetchRegisteredPanels(true);
        fetchThemeRegistry();
        probeHealthOnce();
      });
    }

    if (btnExportProfile) {
      btnExportProfile.addEventListener('click', exportCurrentProfileJson);
    }

    if (btnImportProfile && inputImportProfile) {
      btnImportProfile.addEventListener('click', function () {
        inputImportProfile.value = '';
        inputImportProfile.click();
      });
      inputImportProfile.addEventListener('change', function () {
        const file = inputImportProfile.files && inputImportProfile.files[0];
        if (file) {
          importProfileFromFile(file);
        }
      });
    }

    if (btnUiSettings) {
      btnUiSettings.addEventListener('click', toggleUiSettingsPopover);
    }

    if (uiSettingsPopover) {
      uiSettingsPopover.addEventListener('pointerdown', function (ev) {
        ev.stopPropagation();
      });
      uiSettingsPopover.addEventListener('click', function (ev) {
        ev.stopPropagation();
      });
    }

    if (paneSettingsPopover) {
      paneSettingsPopover.addEventListener('pointerdown', function (ev) {
        ev.stopPropagation();
      });
      paneSettingsPopover.addEventListener('click', function (ev) {
        ev.stopPropagation();
      });
    }

    if (chkPaneFollowGlobal) {
      chkPaneFollowGlobal.addEventListener('change', function () {
        if (!activePaneSettingsTarget) return;
        const followGlobal = Boolean(chkPaneFollowGlobal.checked);
        applyThemeOverrideToTarget(
          activePaneSettingsTarget,
          followGlobal ? null : currentThemeId,
          false
        );
      });
    }

    document.querySelectorAll('.layout-card[data-chrome-option]').forEach(function (card) {
      card.addEventListener('click', function () {
        const opt = card.getAttribute('data-chrome-option');
        const nextSlim = opt === 'titlebar';
        if (showSlimTitlebar !== nextSlim) {
          showSlimTitlebar = nextSlim;
          applyChromeModeUI();
          positionUiSettingsPopover();
          scheduleSaveWorkspace();
        }
      });
    });

    if (themeGroupsEl) {
      themeGroupsEl.querySelectorAll('.theme-card[data-theme-option]').forEach(function (card) {
        card.addEventListener('click', function () {
          const targetTheme = card.getAttribute('data-theme-option');
          applyTheme(targetTheme, true, false);
        });
      });
    }

    if (chkSyncChildTheme) {
      chkSyncChildTheme.checked = syncChildTheme;
      chkSyncChildTheme.addEventListener('change', function () {
        syncChildTheme = Boolean(chkSyncChildTheme.checked);
        try {
          window.localStorage.setItem(OMNI_SYNC_CHILD_KEY, syncChildTheme ? '1' : '0');
        } catch (_) {}
        if (syncChildTheme) {
          broadcastThemeToAllIframes();
        }
      });
    }

    if (btnResetUiPrefs) {
      btnResetUiPrefs.addEventListener('click', function () {
        showSlimTitlebar = false;
        applyChromeModeUI();
        syncChildTheme = true;
        if (chkSyncChildTheme) {
          chkSyncChildTheme.checked = true;
        }
        try {
          window.localStorage.setItem(OMNI_SYNC_CHILD_KEY, '1');
        } catch (_) {}
        applyTheme(DEFAULT_THEME_ID, true, false);
        positionUiSettingsPopover();
        scheduleSaveWorkspace();
        showToast(t('resetUiPrefsDoneToast'));
      });
    }

    btnAddCustom.addEventListener('click', function () {
      openCustomModal(null);
    });
    btnCloseCustomModal.addEventListener('click', closeCustomModal);
    btnCancelCustom.addEventListener('click', closeCustomModal);

    modalCustom.addEventListener('click', function (ev) {
      if (ev.target === modalCustom) {
        closeCustomModal();
      }
    });

    formCustomPage.addEventListener('submit', function (ev) {
      ev.preventDefault();

      // 模式 A：重命名已注册面板（URL 只读）
      if (editingPanelItem && !editingPanelItem.isCustom) {
        const targetId = editingPanelItem.id;
        const fallbackTitle = editingPanelItem.defaultTitle || targetId;
        const nextTitle = inputCustomTitle.value.trim() || fallbackTitle;
        closeCustomModal();
        renamePanel(targetId, nextTitle);
        return;
      }

      const validated = normalizeAndValidateUrl(inputCustomUrl.value);
      if (!validated.ok) {
        customUrlErrorEl.textContent = validated.error;
        customUrlErrorEl.hidden = false;
        inputCustomUrl.focus();
        return;
      }

      const rawTitle = inputCustomTitle.value.trim();
      const finalTitle = rawTitle || inferTitleFromUrl(validated.url);

      // 模式 B：编辑已有自定义窗口（名称 + URL）
      if (editingPanelItem && editingPanelItem.isCustom) {
        const editId = editingPanelItem.id;
        const cp = customPanels.find(function (item) {
          return item.id === editId;
        });
        if (cp) {
          cp.title = finalTitle;
          cp.url = validated.url;
        }
        const livePane = panesMap.get(editId);
        if (livePane) {
          if (typeof livePane.setTitle === 'function') {
            livePane.setTitle(finalTitle);
          }
          if (typeof livePane.setUrl === 'function') {
            livePane.setUrl(validated.url);
          }
        }
        closeCustomModal();
        renderToolbarStrip();
        syncEmptyDesktopWatermark();
        saveWorkspaceNow();
        showToast(t('renamedToast'));
        return;
      }

      // 模式 C：新建自定义窗口
      const customId =
        'custom_' +
        Date.now().toString(36) +
        '_' +
        Math.random().toString(36).slice(2, 6);

      const entry = {
        id: customId,
        title: finalTitle,
        url: validated.url,
        isCustom: true
      };

      customPanels.push({
        id: entry.id,
        title: entry.title,
        url: entry.url
      });

      closeCustomModal();
      openOrFocusPanel(entry);
      saveWorkspaceNow();
    });

    btnResetLayout.addEventListener('click', openResetModal);
    btnCancelReset.addEventListener('click', closeResetModal);
    modalReset.addEventListener('click', function (ev) {
      if (ev.target === modalReset) {
        closeResetModal();
      }
    });
    btnConfirmReset.addEventListener('click', function () {
      closeResetModal();
      resetWorkspaceToDefault();
    });

    window.addEventListener(
      'pointerdown',
      function (ev) {
        if (
          contextMenuEl &&
          !contextMenuEl.hidden &&
          !contextMenuEl.contains(ev.target)
        ) {
          closeContextMenu();
        }
        if (
          uiSettingsPopover &&
          uiSettingsPopover.classList.contains('open') &&
          !uiSettingsPopover.contains(ev.target) &&
          !(btnUiSettings && btnUiSettings.contains(ev.target))
        ) {
          closeUiSettingsPopover();
        }
        if (
          paneSettingsPopover &&
          paneSettingsPopover.classList.contains('open') &&
          !paneSettingsPopover.contains(ev.target) &&
          !(
            activePaneSettingsTarget &&
            activePaneSettingsTarget.anchorEl &&
            activePaneSettingsTarget.anchorEl.contains(ev.target)
          )
        ) {
          closePaneSettingsPopover();
        }
      },
      true
    );

    window.addEventListener('contextmenu', function (ev) {
      if (
        contextMenuEl &&
        !contextMenuEl.hidden &&
        !contextMenuEl.contains(ev.target)
      ) {
        closeContextMenu();
      }
      if (
        uiSettingsPopover &&
        uiSettingsPopover.classList.contains('open') &&
        !uiSettingsPopover.contains(ev.target)
      ) {
        closeUiSettingsPopover();
      }
    });

    window.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        if (contextMenuEl && !contextMenuEl.hidden) {
          closeContextMenu();
        } else if (paneSettingsPopover && paneSettingsPopover.classList.contains('open')) {
          closePaneSettingsPopover();
        } else if (uiSettingsPopover && uiSettingsPopover.classList.contains('open')) {
          closeUiSettingsPopover();
        } else if (modalCustom && !modalCustom.hidden) {
          closeCustomModal();
        } else if (modalReset && !modalReset.hidden) {
          closeResetModal();
        }
      }
    });

    // 跨标签页配色实时同步
    window.addEventListener('storage', function (ev) {
      if (!ev || !ev.newValue) return;
      if (ev.key === OMNI_THEME_KEY) {
        applyTheme(ev.newValue, false, true);
      }
    });

    // 接收内嵌 bridge.js 子页面发来的主题切换请求与总线订阅
    window.addEventListener('message', function (ev) {
      const msg = ev && ev.data;
      if (!msg || typeof msg !== 'object' || !msg.type) return;
      if (msg.type === 'omniscreen:request-theme' && typeof msg.theme === 'string') {
        applyTheme(msg.theme, true, false);
        return;
      }
      if (msg.type === 'omniscreen:bus-subscribe' && typeof msg.topic === 'string') {
        const sender = ev.source;
        panesMap.forEach(function (pane) {
          if (pane && pane.iframe && pane.iframe.contentWindow === sender) {
            if (!childBusSubs.has(pane.id)) {
              childBusSubs.set(pane.id, new Set());
            }
            childBusSubs.get(pane.id).add(msg.topic);
          }
        });
      }
    });

    // 兜底监听：当某个尚未加载完的 iframe 获得浏览器焦点时，自动将其窗口提至顶层
    window.addEventListener('blur', function () {
      closeContextMenu();
      closeUiSettingsPopover();
      closePaneSettingsPopover();
      const movedToOwnIframe = Boolean(document.activeElement && document.activeElement.tagName === 'IFRAME');
      if (dragShieldReasons.size > 0 && !movedToOwnIframe) {
        showSnapPreview(null);
        showDockPreview(null);
        showDetachGhost(null);
        endGlobalDragShield();
        return;
      }
      setTimeout(function () {
        const activeEl = document.activeElement;
        if (!activeEl || activeEl.tagName !== 'IFRAME') return;
        panesMap.forEach(function (pane) {
          if (pane.iframe === activeEl && pane.frameId) {
            focusFrame(pane.frameId);
          }
        });
      }, 0);
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden && dragShieldReasons.size > 0) {
        showSnapPreview(null);
        showDockPreview(null);
        showDetachGhost(null);
        endGlobalDragShield();
      }
      notifyAllWindowsVisibility();
    });

    window.addEventListener('resize', function () {
      closeContextMenu();
      closePaneSettingsPopover();
      if (uiSettingsPopover && uiSettingsPopover.classList.contains('open')) {
        positionUiSettingsPopover();
      }
      handleViewportResize();
    });

    if (headerEl && typeof ResizeObserver === 'function') {
      const headerObserver = new ResizeObserver(function () {
        if (uiSettingsPopover && uiSettingsPopover.classList.contains('open')) {
          positionUiSettingsPopover();
        }
        if (!isBootstrapping) {
          handleViewportResize();
        }
      });
      headerObserver.observe(headerEl);
    }

    window.addEventListener('beforeunload', function () {
      if (pendingSave) {
        saveWorkspaceNow();
      }
      disconnectEventBus();
    });
  }

  /* ==========================================================================
     v1.2.0: 外部主题注册表拉取、多工作区预设、全局健康灯与统一事件总线中继
     ========================================================================== */
  async function fetchThemeRegistry() {
    try {
      const resp = await fetch(resolveApiBaseUrl() + '/themes', {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store'
      });
      if (!resp.ok) return false;
      const payload = await resp.json();
      const data = payload && payload.data ? payload.data : payload;
      if (!data || typeof data !== 'object') return false;

      if (data.adapters && typeof data.adapters === 'object') {
        adaptersMap = data.adapters;
      }

      if (Array.isArray(data.themes)) {
        externalThemesMap.clear();
        data.themes.forEach(function (th) {
          if (!th || typeof th !== 'object' || !th.id) return;
          const id = String(th.id).trim().toLowerCase();
          if (!id) return;
          THEME_META[id] = th.colorScheme === 'light' ? 'light' : 'dark';
          externalThemesMap.set(id, Object.assign({}, th, { id: id }));
        });
        rebuildDynamicThemeDefsStyle();
        renderExternalThemeCards();
      }

      const urlHasTheme = new URLSearchParams(window.location.search).has('theme');
      const localTheme = window.localStorage.getItem(OMNI_THEME_KEY);
      if (
        !urlHasTheme &&
        !localTheme &&
        typeof data.activeThemeId === 'string' &&
        (THEME_META[data.activeThemeId] || externalThemesMap.has(data.activeThemeId))
      ) {
        applyTheme(data.activeThemeId, false, true);
      } else {
        broadcastThemeToAllIframes();
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function defaultProfileName(idx) {
    return t('profileDefault' + idx);
  }

  function loadProfilesStore() {
    try {
      const raw = window.localStorage.getItem(PROFILES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.slots) && parsed.slots.length === PROFILE_SLOT_COUNT) {
          activeProfileSlot = Math.max(
            0,
            Math.min(PROFILE_SLOT_COUNT - 1, Number(parsed.activeSlot) || 0)
          );
          profileSlots = parsed.slots.map(function (s, i) {
            return {
              name: s && typeof s.name === 'string' && s.name.trim() ? s.name.trim().slice(0, 18) : defaultProfileName(i),
              workspaceSnapshot: s && s.workspaceSnapshot && typeof s.workspaceSnapshot === 'object' ? s.workspaceSnapshot : null
            };
          });
          return;
        }
      }
    } catch (_) {}
    activeProfileSlot = 0;
    profileSlots = [0, 1, 2].map(function (i) {
      return { name: defaultProfileName(i), workspaceSnapshot: null };
    });
    try {
      const currentRaw = window.localStorage.getItem(STORAGE_KEY);
      if (currentRaw) {
        profileSlots[0].workspaceSnapshot = JSON.parse(currentRaw);
      }
    } catch (_) {}
    saveProfilesStore();
  }

  function saveProfilesStore() {
    if (!profileSlots) return;
    try {
      window.localStorage.setItem(
        PROFILES_KEY,
        JSON.stringify({
          activeSlot: activeProfileSlot,
          slots: profileSlots
        })
      );
    } catch (_) {}
  }

  function renderProfileSlotsUI() {
    if (!profileSlotsEl || !profileSlots) return;
    const pills = profileSlotsEl.querySelectorAll('.omni-profile-pill');
    pills.forEach(function (btn, idx) {
      const slot = profileSlots[idx];
      if (!slot) return;
      btn.textContent = (idx + 1) + ' ' + slot.name;
      btn.classList.toggle('is-active', idx === activeProfileSlot);
      btn.setAttribute('aria-pressed', idx === activeProfileSlot ? 'true' : 'false');
    });
  }

  async function triggerBackendRescanSafe() {
    try {
      await fetch(resolveApiBaseUrl() + '/rescan', {
        method: 'POST',
        headers: { Accept: 'application/json' },
        cache: 'no-store'
      });
    } catch (_) {}
  }

  function applyWorkspaceSnapshotObject(snapshotObj) {
    isBootstrapping = true;
    try {
      clearAllWindows();
      childBusSubs.clear();
      const hasV5 = Boolean(snapshotObj && Array.isArray(snapshotObj.frames));
      const hasV4 = Boolean(snapshotObj && Array.isArray(snapshotObj.windows));
      if (!hasV5 && !hasV4) {
        customPanels = [];
        titleOverrides = {};
        showSlimTitlebar = false;
        layoutLocked = false;
        applyChromeModeUI();
        applyLayoutLockUI();
        applyDefaultLayout();
      } else if (hasV5) {
        restoreFromV5Snapshot(snapshotObj);
      } else {
        restoreFromV4Snapshot(snapshotObj);
      }
    } finally {
      isBootstrapping = false;
    }
    renderToolbarStrip();
    syncEmptyDesktopWatermark();
    notifyAllWindowsVisibility();
    saveWorkspaceNow();
  }

  function switchProfileSlot(idx) {
    if (!profileSlots || idx < 0 || idx >= PROFILE_SLOT_COUNT || idx === activeProfileSlot) return;
    saveWorkspaceNow();
    activeProfileSlot = idx;
    const targetSnap = profileSlots[idx].workspaceSnapshot;
    applyWorkspaceSnapshotObject(targetSnap);
    renderProfileSlotsUI();
    saveProfilesStore();
    showToast(t('profileSwitchedToast', profileSlots[idx].name));
  }

  function renameProfileSlot(idx) {
    if (!profileSlots || !profileSlots[idx]) return;
    const next = window.prompt(t('profileRenamePrompt'), profileSlots[idx].name);
    if (next && next.trim()) {
      profileSlots[idx].name = next.trim().slice(0, 18);
      saveProfilesStore();
      renderProfileSlotsUI();
    }
  }

  function exportCurrentProfileJson() {
    saveWorkspaceNow();
    const payload = {
      format: 'omniscreen-profile',
      version: SCHEMA_VERSION,
      name: profileSlots && profileSlots[activeProfileSlot] ? profileSlots[activeProfileSlot].name : 'Preset',
      theme: currentThemeId,
      workspace: profileSlots && profileSlots[activeProfileSlot] ? profileSlots[activeProfileSlot].workspaceSnapshot : null
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'omniscreen-preset-' + (activeProfileSlot + 1) + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function importProfileFromFile(file) {
    const reader = new FileReader();
    reader.onload = function () {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        const ws = parsed && parsed.workspace ? parsed.workspace : parsed;
        if (!ws || (!Array.isArray(ws.frames) && !Array.isArray(ws.windows))) {
          throw new Error('Invalid profile');
        }
        if (profileSlots && profileSlots[activeProfileSlot] && typeof parsed.name === 'string' && parsed.name.trim()) {
          profileSlots[activeProfileSlot].name = parsed.name.trim().slice(0, 18);
        }
        applyWorkspaceSnapshotObject(ws);
        if (typeof parsed.theme === 'string' && parsed.theme.trim()) {
          applyTheme(parsed.theme.trim(), true, false);
        }
        renderProfileSlotsUI();
        saveProfilesStore();
        showToast(t('importProfileOkToast'));
      } catch (_) {
        showToast(t('importProfileErrToast'));
      }
    };
    reader.readAsText(file, 'utf-8');
  }

  function bindProfileSlotEvents() {
    if (!profileSlotsEl) return;
    profileSlotsEl.querySelectorAll('.omni-profile-pill').forEach(function (btn) {
      const idx = Number(btn.getAttribute('data-profile-slot'));
      btn.addEventListener('click', function () {
        switchProfileSlot(idx);
      });
      btn.addEventListener('dblclick', function (ev) {
        ev.preventDefault();
        renameProfileSlot(idx);
      });
      btn.addEventListener('contextmenu', function (ev) {
        ev.preventDefault();
        renameProfileSlot(idx);
      });
    });
  }

  function relayBusEventToChildren(topic, payload, ts) {
    if (!topic) return;
    if (topic === 'omniscreen:theme' && payload && typeof payload.id === 'string') {
      if (payload.id !== currentThemeId) {
        applyTheme(payload.id, false, true);
      }
      return;
    }
    childBusSubs.forEach(function (topicsSet, paneId) {
      if (!topicsSet.has(topic) && !topicsSet.has('*')) return;
      const pane = panesMap.get(paneId);
      if (!pane || !pane.iframe || !pane.iframe.contentWindow) return;
      try {
        pane.iframe.contentWindow.postMessage(
          { type: 'omniscreen:bus-event', topic: topic, payload: payload, ts: ts || Date.now() },
          '*'
        );
      } catch (_) {}
    });
  }

  function handleIncomingBusEvent(eventName, rawData) {
    let parsed = null;
    try {
      parsed = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
    } catch (_) {
      return;
    }
    if (!parsed || typeof parsed !== 'object') return;

    if (eventName === 'connected' || eventName === 'heartbeat') {
      const nextState = parsed.programState || lastProgramState;
      const saveChanged = Boolean(lastSaveKey && parsed.saveKey && parsed.saveKey !== lastSaveKey);
      lastProgramState = nextState;
      if (typeof parsed.saveKey === 'string') lastSaveKey = parsed.saveKey;
      updateHealthIndicator('connected', nextState);
      if (saveChanged) {
        fetchRegisteredPanels(false);
        fetchThemeRegistry();
      }
      return;
    }

    if (parsed.topic) {
      relayBusEventToChildren(parsed.topic, parsed.payload, parsed.ts);
    }
  }

  function disconnectEventBus() {
    if (busReconnectTimer) {
      clearTimeout(busReconnectTimer);
      busReconnectTimer = null;
    }
    if (busPort) {
      try { busPort.postMessage({ cmd: 'disconnect' }); } catch (_) {}
      busPort = null;
    }
    busWorker = null;
    if (busEventSource) {
      try { busEventSource.close(); } catch (_) {}
      busEventSource = null;
    }
  }

  function connectEventBus() {
    disconnectEventBus();
    const streamUrl = new URL(resolveApiBaseUrl() + '/stream', window.location.origin).toString();
    const workerPath = resolveApiBaseUrl() + '/sdk/shared-worker.js';
    const events = ['connected', 'heartbeat', 'message'];

    if (typeof window.SharedWorker === 'function') {
      try {
        busWorker = new SharedWorker(workerPath, { name: 'OmniScreenSseHub' });
        busPort = busWorker.port;
        busPort.onmessage = function (ev) {
          const msg = ev && ev.data;
          if (!msg || typeof msg !== 'object') return;
          if (msg.type === 'state') {
            if (msg.readyState === 1) {
              updateHealthIndicator('connected', lastProgramState);
            } else if (msg.readyState === 0) {
              updateHealthIndicator('connecting');
            } else if (msg.readyState === 2) {
              updateHealthIndicator('disconnected');
            }
          } else if (msg.type === 'event') {
            handleIncomingBusEvent(msg.event || 'message', msg.data);
          }
        };
        busPort.start();
        busPort.postMessage({ cmd: 'subscribe', subId: 'shell-bus', url: streamUrl, events: events });
        return;
      } catch (_) {
        busPort = null;
        busWorker = null;
      }
    }

    if (typeof window.EventSource === 'function') {
      try {
        busEventSource = new EventSource(streamUrl);
        busEventSource.onopen = function () {
          updateHealthIndicator('connected', lastProgramState);
        };
        busEventSource.onerror = function () {
          updateHealthIndicator('disconnected');
        };
        events.forEach(function (evName) {
          busEventSource.addEventListener(evName, function (ev) {
            handleIncomingBusEvent(evName, ev.data);
          });
        });
      } catch (_) {
        updateHealthIndicator('disconnected');
      }
    }
  }

  async function probeHealthOnce() {
    try {
      const resp = await fetch(resolveApiBaseUrl() + '/health', { cache: 'no-store' });
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const payload = await resp.json();
      const data = payload && payload.data ? payload.data : payload;
      if (data && data.programState) {
        lastProgramState = data.programState;
      }
      if (data && typeof data.saveKey === 'string') {
        lastSaveKey = data.saveKey;
      }
      updateHealthIndicator('connected', lastProgramState);
    } catch (_) {
      if (busStatus !== 'connected') {
        updateHealthIndicator('disconnected');
      }
    }
  }

  /* ==========================================================================
     启动入口
     ========================================================================== */
  async function bootstrap() {
    loadProfilesStore();
    applyStaticDomTranslations();
    syncThemeCardsUI();
    hydrateBuiltinModIcon();
    applyChromeModeUI();
    applyLayoutLockUI();
    renderProfileSlotsUI();
    bindProfileSlotEvents();
    bindUiEvents();

    await Promise.all([fetchRegisteredPanels(false), fetchThemeRegistry()]);
    const restoreState = tryRestoreWorkspaceFromStorage();
    connectEventBus();
    probeHealthOnce();

    if (restoreState === 'empty-first-run' || restoreState === 'migrated-legacy') {
      applyDefaultLayout();
      if (restoreState === 'migrated-legacy' && customPanels.length > 0) {
        customPanels.forEach(function (cp) {
          openOrFocusPanel({ id: cp.id, title: cp.title, url: cp.url, isCustom: true });
        });
      }
    }

    isBootstrapping = false;
    renderToolbarStrip();
    syncEmptyDesktopWatermark();

    if (
      (restoreState === 'restored-pruned' ||
        restoreState === 'migrated-v4' ||
        ((restoreState === 'empty-first-run' ||
          restoreState === 'migrated-legacy' ||
          restoreState === 'migrated-v3-with-windows') &&
          frameStack.length > 0))
    ) {
      saveWorkspaceNow();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})();
