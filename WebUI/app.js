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
  const RIMTALK_THEME_KEY = 'rimtalk_webui_theme';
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

  const SCHEMA_VERSION = 4;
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
      syncChildThemeTip: '切换配色时自动同步给内嵌的 RimTalk 等同源子窗口',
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
      customNamePlaceholder: '例如：RimTalk 副屏 / 殖民地监控（留空则按 URL 生成）',
      customUrlLabel: '页面 URL',
      customUrlPlaceholder: '支持相对路径（如 /api/v1/rimtalk/ui）或完整 http(s):// 地址',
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
      pillDragTip: '按住拖动窗口（拖到大屏幕四边可半屏吸附；双击最大化）',
      winReloadTip: '刷新此窗口',
      winExternalTip: '在独立浏览器标签页打开',
      winMinimizeTip: '最小化到顶部工具栏',
      winMaximizeTip: '最大化窗口',
      winRestoreTip: '还原窗口尺寸',
      winCloseTip: '关闭窗口',
      wmTitle: 'OmniScreen 多窗口工作台',
      wmSubtitle:
        '点击顶部或下方按钮打开纯净窗口。按住窗口顶部居中小横条可任意拖动，拖到大屏幕四边即可像 Windows 一样半屏吸附，拖拽窗口四边与四角可自由缩放。',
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
      syncChildThemeTip: 'Automatically sync color palette with embedded RimTalk and same-origin panels',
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
      customNamePlaceholder: 'e.g. RimTalk / Colony Monitor (optional)',
      customUrlLabel: 'Page URL',
      customUrlPlaceholder: 'Relative path (e.g. /api/v1/rimtalk/ui) or full http(s):// URL',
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
      pillDragTip: 'Drag to move window (drag to screen edges to snap; double-click to maximize)',
      winReloadTip: 'Reload this window',
      winExternalTip: 'Open in a standalone browser tab',
      winMinimizeTip: 'Minimize to top toolbar',
      winMaximizeTip: 'Maximize window',
      winRestoreTip: 'Restore window size',
      winCloseTip: 'Close window',
      wmTitle: 'OmniScreen Workspace',
      wmSubtitle:
        'Click a panel button above or below to open a frameless window. Drag the top-center bar to move or snap to screen edges like Windows; drag any border or corner to resize.',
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

  function applyStaticDomTranslations() {
    document.documentElement.lang = ACTIVE_LOCALE === 'zh' ? 'zh-CN' : 'en';
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      el.textContent = t(el.getAttribute('data-i18n'));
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

  // winId -> WinRecord
  const windowsMap = new Map();
  // 从底到顶排列的窗口顺序栈（栈尾即最顶层焦点窗口）
  const windowStack = [];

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
    document.querySelectorAll('.theme-card[data-theme-option]').forEach(function (card) {
      const isMatch = card.getAttribute('data-theme-option') === currentThemeId;
      card.classList.toggle('active', isMatch);
      card.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
    });
    if (themeGroupsEl) {
      themeGroupsEl.querySelectorAll('.theme-mod-group').forEach(function (grp) {
        grp.classList.toggle('has-active', Boolean(grp.querySelector('.theme-card.active')));
      });
    }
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

  function buildModMonogram(label) {
    const clean = String(label || '').trim();
    if (!clean) return 'M';
    const segs = clean.split(/[\s._\-/]+/).filter(Boolean);
    if (segs.length >= 2) {
      const a = Array.from(segs[0])[0] || '';
      const b = Array.from(segs[1])[0] || '';
      if (/^[a-zA-Z0-9]$/.test(a) && /^[a-zA-Z0-9]$/.test(b)) {
        return (a + b).toUpperCase();
      }
    }
    const chars = Array.from(clean);
    if (/^[a-zA-Z0-9]$/.test(chars[0] || '')) {
      return chars.slice(0, 2).join('').toUpperCase();
    }
    return chars[0] || 'M';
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

  function createModIconBadge(label, iconUrl) {
    const col = document.createElement('div');
    col.className = 'theme-mod-icon-col';

    const box = document.createElement('div');
    box.className = 'theme-mod-icon';
    box.title = label;
    box.setAttribute('aria-label', label);

    const renderFallback = function () {
      box.textContent = '';
      box.classList.add('is-fallback');
      const span = document.createElement('span');
      span.className = 'theme-mod-icon-fallback';
      span.textContent = buildModMonogram(label);
      box.appendChild(span);
    };

    if (iconUrl) {
      const img = document.createElement('img');
      img.src = iconUrl;
      img.alt = label;
      img.loading = 'lazy';
      img.decoding = 'async';
      img.addEventListener('error', renderFallback, { once: true });
      box.appendChild(img);
    } else {
      renderFallback();
    }

    col.appendChild(box);
    return col;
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
          ? (ACTIVE_LOCALE === 'zh' ? 'RimWorld · 实机当前皮肤' : 'RimWorld · Live UI')
          : (manifest.sourceModName || rawSource || manifest.name || manifest.id);
        let iconUrl = manifest.sourceModIconUrl || '';
        if (!iconUrl) {
          if (isLive) {
            iconUrl = resolveApiBaseUrl() + '/mod-icon?packageId=Ludeon.RimWorld';
          } else if (rawSource && rawSource.toLowerCase() !== 'external') {
            iconUrl = resolveApiBaseUrl() + '/mod-icon?packageId=' + encodeURIComponent(rawSource);
          }
        }
        entry = {
          key: isLive ? 'Ludeon.RimWorld' : (rawSource || manifest.id),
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

        groupEl.appendChild(createModIconBadge(group.label, group.iconUrl));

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
  }

  function getActiveThemeManifest() {
    if (externalThemesMap.has(currentThemeId)) {
      return externalThemesMap.get(currentThemeId);
    }
    return null;
  }

  function buildInjectedThemeCss(themeId, manifest, adapterCss) {
    const parts = [];
    const safeId = String(themeId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const tokens = manifest && manifest.tokens ? manifest.tokens : null;
    if (tokens) {
      const decls = buildTokensCssDeclarations(tokens);
      if (decls) {
        parts.push(':root, [data-theme="' + safeId + '"] {\n' + decls + '\n}');
      }
    }
    if (manifest && manifest.extraCss && typeof manifest.extraCss === 'string') {
      parts.push(manifest.extraCss);
    }
    // 对非内置主题或未适配按钮的第三方页面补充通用语义表面与按钮覆写规则
    if (tokens && !BUILTIN_THEME_META[themeId]) {
      const bgPri = tokens['--bg-primary'] || '';
      const bgLog = tokens['--bg-log'] || tokens['--bg-canvas'] || bgPri;
      const textNorm = tokens['--text-normal'] || '';
      const btnBg = tokens['--btn-bg'] || '';
      const btnText = tokens['--btn-text'] || '';
      const btnBorder = tokens['--btn-border'] || '';
      if (bgPri && textNorm) {
        parts.push(
          'body { background-color: ' + bgPri + '; color: ' + textNorm + '; }\n' +
          (bgLog ? '#dialogue-list, .chat-container { background-color: ' + bgLog + '; }\n' : '') +
          (btnBg ? 'button:not(.theme-card):not(.layout-card) { background: ' + btnBg + '; color: ' + (btnText || textNorm) + (btnBorder ? '; border-color: ' + btnBorder : '') + '; }' : '')
        );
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

  function toggleUiSettingsPopover(ev) {
    if (ev) {
      ev.preventDefault();
      ev.stopPropagation();
    }
    if (!uiSettingsPopover) return;
    closeContextMenu();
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

  function syncSingleIframeTheme(winOrIframe) {
    if (!winOrIframe) return;
    const winRecord = winOrIframe && winOrIframe.iframe ? winOrIframe : null;
    const iframe = winRecord ? winRecord.iframe : winOrIframe;
    if (!iframe) return;

    const winId = winRecord ? winRecord.id : '';
    const allowInject = winRecord ? winRecord.styleInject !== false : true;
    const scheme = THEME_META[currentThemeId] || 'dark';
    const manifest = getActiveThemeManifest();
    const adapterCss = winId && adaptersMap[winId] ? adaptersMap[winId] : '';
    const isBuiltin = Boolean(BUILTIN_THEME_META[currentThemeId]);

    try {
      const cw = iframe.contentWindow;
      if (!cw) return;

      if (syncChildTheme && allowInject) {
        try {
          if (cw.document && cw.document.body) {
            cw.document.body.classList.add('embedded-mode');
          }
          if (isBuiltin && typeof cw.applyTheme === 'function') {
            cw.applyTheme(currentThemeId, false);
          } else if (cw.document && cw.document.documentElement) {
            cw.document.documentElement.setAttribute('data-theme', currentThemeId);
            cw.document.documentElement.setAttribute('data-color-scheme', scheme);
          }

          if (cw.document && cw.document.head) {
            const styleId = 'omniscreen-injected-theme';
            const existingStyle = cw.document.getElementById(styleId);
            const hasNativeApply = isBuiltin && typeof cw.applyTheme === 'function';
            const shouldInject = !hasNativeApply || Boolean(adapterCss);

            if (shouldInject) {
              const cssText = buildInjectedThemeCss(currentThemeId, manifest, adapterCss);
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
            } else if (existingStyle) {
              existingStyle.remove();
            }
          }
        } catch (_) {}

        cw.postMessage(
          {
            type: 'omniscreen:theme-change',
            theme: currentThemeId,
            colorScheme: scheme,
            tokens: manifest && manifest.tokens ? manifest.tokens : null,
            extraCss: manifest && manifest.extraCss ? manifest.extraCss : '',
            adapterCss: adapterCss || ''
          },
          '*'
        );
      } else {
        try {
          if (cw.document) {
            const injected = cw.document.getElementById('omniscreen-injected-theme');
            if (injected) injected.remove();
          }
        } catch (_) {}
      }
    } catch (_) {}
  }

  function broadcastThemeToAllIframes() {
    windowStack.forEach(function (w) {
      if (w && w.iframe) {
        syncSingleIframeTheme(w);
      }
    });
  }

  function notifyWindowVisibility(win) {
    if (!win || !win.iframe) return;
    const state = document.hidden ? 'hidden' : win.minimized ? 'minimized' : 'visible';
    const hidden = state !== 'visible';
    try {
      const cw = win.iframe.contentWindow;
      if (!cw) return;
      cw.postMessage(
        {
          type: 'omniscreen:visibility',
          panelId: win.id,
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
              detail: { panelId: win.id, state: state, hidden: hidden }
            })
          );
        }
      } catch (_) {}
    } catch (_) {}
  }

  function notifyAllWindowsVisibility() {
    windowStack.forEach(function (w) {
      notifyWindowVisibility(w);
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
        if (syncChildTheme && BUILTIN_THEME_META[target]) {
          window.localStorage.setItem(RIMTALK_THEME_KEY, target);
        }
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
    const baseLeft = Math.max(8, Math.round((host.width - width) * 0.5) - 24);
    const baseTop = Math.max(8, Math.round((host.height - height) * 0.46) - 20);
    const left = Math.min(Math.max(8, baseLeft + offset), Math.max(8, host.width - width - 8));
    const top = Math.min(Math.max(8, baseTop + offset), Math.max(8, host.height - height - 8));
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

  function showSnapPreview(zone) {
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
    snapPreviewEl.hidden = false;
  }

  /* ==========================================================================
     原生窗口管理器核心：层级栈 / 几何写入 / 8 向缩放 / 拖拽吸附 / 最小化 / 最大化
     ========================================================================== */
  function getTopmostVisibleWindow() {
    for (let i = windowStack.length - 1; i >= 0; i--) {
      if (!windowStack[i].minimized) {
        return windowStack[i];
      }
    }
    return null;
  }

  function applyWindowGeometry(win, rawBox) {
    const aligned = snapBoxToDevicePixels(rawBox);
    win.box = aligned;
    win.el.style.left = aligned.left + 'px';
    win.el.style.top = aligned.top + 'px';
    win.el.style.width = aligned.width + 'px';
    win.el.style.height = aligned.height + 'px';
  }

  function syncWindowStateClasses(win) {
    win.el.classList.toggle('is-minimized', Boolean(win.minimized));
    win.el.classList.toggle('is-maximized', Boolean(win.maximized));
    win.el.classList.toggle('is-snapped', Boolean(win.snapZone && !win.maximized));
    if (win.snapZone && !win.maximized) {
      win.el.dataset.snapZone = win.snapZone;
    } else {
      delete win.el.dataset.snapZone;
    }
    if (typeof win.syncMaxButtons === 'function') {
      win.syncMaxButtons();
    }
  }

  function syncStackOrderAndFocus() {
    const topVisible = getTopmostVisibleWindow();
    for (let i = 0; i < windowStack.length; i++) {
      const w = windowStack[i];
      const isTop = w === topVisible;
      w.el.style.zIndex = String(BASE_WINDOW_Z + i);
      w.el.classList.toggle('is-focused', isTop);
      if (typeof w.syncFocusShield === 'function') {
        w.syncFocusShield(isTop);
      }
    }
  }

  /**
   * 激活并将指定窗口提升至最顶层。
   * 若该窗口本身已经是当前最顶层的可见窗口，则执行零 DOM 改动，绝不干扰子页面内的文字拖选或双击。
   */
  function focusWindow(winId) {
    closeContextMenu();
    closeUiSettingsPopover();
    const win = windowsMap.get(winId);
    if (!win || win.minimized) return;

    const currentTop = getTopmostVisibleWindow();
    if (currentTop === win && windowStack[windowStack.length - 1] === win) {
      return;
    }

    const idx = windowStack.indexOf(win);
    if (idx >= 0) {
      windowStack.splice(idx, 1);
    }
    windowStack.push(win);

    syncStackOrderAndFocus();
    renderToolbarStrip();
    scheduleSaveWorkspace();
  }

  function setWindowMinimized(winId, minimized) {
    const win = windowsMap.get(winId);
    if (!win) return;
    win.minimized = Boolean(minimized);
    syncWindowStateClasses(win);

    if (!win.minimized) {
      const idx = windowStack.indexOf(win);
      if (idx >= 0) windowStack.splice(idx, 1);
      windowStack.push(win);
    }

    syncStackOrderAndFocus();
    renderToolbarStrip();
    syncEmptyDesktopWatermark();
    notifyWindowVisibility(win);
    scheduleSaveWorkspace();
  }

  function toggleWindowMaximize(winId) {
    const win = windowsMap.get(winId);
    if (!win) return;

    focusWindow(winId);

    if (win.maximized) {
      win.maximized = false;
      win.snapZone = null;
      const restoreBox = win.freeBox || computeDefaultFloatingBox(0);
      applyWindowGeometry(win, restoreBox);
    } else {
      if (!win.snapZone) {
        win.freeBox = { ...win.box };
      }
      win.maximized = true;
      win.snapZone = 'maximized';
      const fullRect = computeZoneRectByName('maximized');
      applyWindowGeometry(win, fullRect);
    }

    syncWindowStateClasses(win);
    scheduleSaveWorkspace();
  }

  function closeWindow(winId) {
    const win = windowsMap.get(winId);
    if (!win) return;

    if (typeof win.cleanup === 'function') {
      win.cleanup();
    }

    const idx = windowStack.indexOf(win);
    if (idx >= 0) {
      windowStack.splice(idx, 1);
    }
    windowsMap.delete(winId);
    childBusSubs.delete(winId);

    try {
      win.iframe.src = 'about:blank';
    } catch (_) {}
    win.el.remove();

    syncStackOrderAndFocus();
    renderToolbarStrip();
    syncEmptyDesktopWatermark();
    scheduleSaveWorkspace();
  }

  function reloadWindowIframe(winId) {
    const win = windowsMap.get(winId);
    if (!win || !win.iframe) return false;
    win.reload();
    return true;
  }

  /**
   * 8 向边框与角落自由缩放引擎（PointerEvent + 物理像素取整，对边严格锚定不漂移）
   */
  function startWindowResizeGesture(ev, win, dir, handleEl) {
    if (layoutLocked) return;
    if (ev.button !== 0) return;
    ev.preventDefault();
    ev.stopPropagation();

    focusWindow(win.id);

    if (win.maximized || win.snapZone) {
      win.maximized = false;
      win.snapZone = null;
      syncWindowStateClasses(win);
    }

    const startClientX = ev.clientX;
    const startClientY = ev.clientY;
    const startLeft = win.box.left;
    const startTop = win.box.top;
    const startWidth = win.box.width;
    const startHeight = win.box.height;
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
        // 顶边不越过顶部工具栏 (0)，保证顶部悬浮抓手永远在视野内可抓握
        nextTop = Math.max(0, Math.min(maxTop, startTop + dy));
        nextHeight = startBottom - nextTop;
      }

      applyWindowGeometry(win, {
        left: nextLeft,
        top: nextTop,
        width: nextWidth,
        height: nextHeight
      });
    };

    const onUp = function () {
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onUp, true);
      if (handleEl && typeof handleEl.releasePointerCapture === 'function') {
        try {
          handleEl.releasePointerCapture(pointerId);
        } catch (_) {}
      }
      win.freeBox = { ...win.box };
      endGlobalDragShield('window-resize');
      scheduleSaveWorkspace();
    };

    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
  }

  /**
   * Windows 11 风格窗口移动 + 大屏幕边缘半屏/四分屏 Aero Snap + 拖离自动缩回原尺寸
   */
  function startWindowMoveGesture(ev, win) {
    if (layoutLocked) return;
    if (ev.button !== 0) return;
    if (ev.target && typeof ev.target.closest === 'function' && ev.target.closest('button')) {
      return;
    }

    ev.preventDefault();
    ev.stopPropagation();

    focusWindow(win.id);

    const startClientX = ev.clientX;
    const startClientY = ev.clientY;
    let baseBox = { ...win.box };
    const wasSnappedOrMax = Boolean(win.snapZone || win.maximized);
    let hasUnsnapped = !wasSnappedOrMax;
    let activeSnapZone = null;

    beginGlobalDragShield('window-move', 'move');

    const onMove = function (moveEv) {
      const dx = moveEv.clientX - startClientX;
      const dy = moveEv.clientY - startClientY;

      // Windows 经典行为：半屏吸附或最大化窗口被拖离超过 7px 时，在空中缩回原浮动尺寸并按鼠标横向比例锚定
      if (!hasUnsnapped) {
        if (dx * dx + dy * dy <= 49) {
          return;
        }
        hasUnsnapped = true;
        const host = getHostBounds();
        const saved = win.freeBox || computeDefaultFloatingBox(0);
        const restoredW = Math.min(saved.width, Math.round(host.width * 0.92));
        const restoredH = Math.min(saved.height, Math.round(host.height * 0.92));
        const ratioX = Math.max(
          0.15,
          Math.min(0.85, (startClientX - host.left - baseBox.left) / Math.max(1, baseBox.width))
        );
        const anchorLeft = startClientX - host.left - restoredW * ratioX;
        const anchorTop = Math.max(0, startClientY - host.top - 10);

        win.maximized = false;
        win.snapZone = null;
        syncWindowStateClasses(win);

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

      applyWindowGeometry(win, {
        left: nextLeft,
        top: nextTop,
        width: baseBox.width,
        height: baseBox.height
      });

      activeSnapZone = resolveBigScreenSnapZone(moveEv.clientX, moveEv.clientY);
      showSnapPreview(activeSnapZone);
    };

    const onUp = function () {
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onUp, true);

      showSnapPreview(null);
      endGlobalDragShield('window-move');

      if (activeSnapZone) {
        win.freeBox = {
          left: baseBox.left,
          top: baseBox.top,
          width: baseBox.width,
          height: baseBox.height
        };
        win.maximized = false;
        win.snapZone = activeSnapZone.name;
        applyWindowGeometry(win, activeSnapZone);
        syncWindowStateClasses(win);
      } else if (hasUnsnapped) {
        win.freeBox = { ...win.box };
      }

      scheduleSaveWorkspace();
    };

    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
  }

  /* ==========================================================================
     单个窗口 DOM 构建器（零多余包装层，内置同源一键穿透置顶 + 跨域后台捕手）
     ========================================================================== */
  function buildWindowActionButtons(winId, getUrl, registerMaxSync) {
    const frag = document.createDocumentFragment();

    function makeBtn(cls, tipKey, svg, onClick) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'omni-win-btn' + (cls ? ' ' + cls : '');
      b.title = t(tipKey);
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

    const btnRename = makeBtn('', 'ctxRename', SVG_EDIT, function () {
      openEditModalForWindowId(winId);
    });

    const btnReload = makeBtn('', 'winReloadTip', SVG_REFRESH, function (btn) {
      triggerSpinFeedback(btn);
      reloadWindowIframe(winId);
    });

    const btnExternal = makeBtn('', 'winExternalTip', SVG_EXTERNAL, function () {
      const url = getUrl();
      if (url) {
        window.open(url, '_blank', 'noopener');
      }
    });

    const btnMin = makeBtn('', 'winMinimizeTip', SVG_MINIMIZE, function () {
      setWindowMinimized(winId, true);
    });

    const btnMax = makeBtn('', 'winMaximizeTip', SVG_MAXIMIZE, function () {
      toggleWindowMaximize(winId);
    });

    const btnClose = makeBtn('is-close', 'winCloseTip', SVG_CLOSE, function () {
      closeWindow(winId);
    });

    frag.appendChild(btnRename);
    frag.appendChild(btnReload);
    frag.appendChild(btnExternal);
    frag.appendChild(btnMin);
    frag.appendChild(btnMax);
    frag.appendChild(btnClose);

    registerMaxSync(function () {
      const win = windowsMap.get(winId);
      const isMax = Boolean(win && win.maximized);
      btnMax.innerHTML = isMax ? SVG_RESTORE : SVG_MAXIMIZE;
      btnMax.title = isMax ? t('winRestoreTip') : t('winMaximizeTip');
    });

    return frag;
  }

  function createNativeWindowInstance(opts) {
    const winId = opts.id;
    let currentTitle = opts.title || winId;
    let currentUrl = opts.url;

    const section = document.createElement('section');
    section.className = 'omni-window';
    section.dataset.winId = winId;

    // 1. 8 向外置边框与转角缩放热区
    const handleCleanups = [];
    RESIZE_DIRECTIONS.forEach(function (dir) {
      const h = document.createElement('div');
      h.className = 'omni-resize-handle is-' + dir;
      h.dataset.dir = dir;
      const onDown = function (ev) {
        const w = windowsMap.get(winId);
        if (w) startWindowResizeGesture(ev, w, dir, h);
      };
      h.addEventListener('pointerdown', onDown);
      handleCleanups.push(function () {
        h.removeEventListener('pointerdown', onDown);
      });
      section.appendChild(h);
    });

    // 2. 可选 26px 极简经典窗口标题栏（默认隐藏，顶栏按钮可一键全局开启）
    const slimBar = document.createElement('div');
    slimBar.className = 'omni-slim-titlebar';
    const slimTitle = document.createElement('span');
    slimTitle.className = 'omni-slim-title';
    slimTitle.textContent = currentTitle;
    const slimActions = document.createElement('div');
    slimActions.className = 'omni-slim-actions';
    slimBar.appendChild(slimTitle);
    slimBar.appendChild(slimActions);

    // 3. 默认模式：顶部正中央 58x4px 灵动悬浮抓手（按住直接拖走，悬停展开胶囊按钮）
    const pillZone = document.createElement('div');
    pillZone.className = 'omni-float-pill-zone';
    pillZone.title = t('pillDragTip');

    const pillBar = document.createElement('div');
    pillBar.className = 'omni-pill-bar';

    const pillDrawer = document.createElement('div');
    pillDrawer.className = 'omni-pill-drawer';
    const pillTitle = document.createElement('span');
    pillTitle.className = 'omni-pill-title';
    pillTitle.textContent = currentTitle;
    const pillSep = document.createElement('span');
    pillSep.className = 'omni-pill-sep';

    pillDrawer.appendChild(pillTitle);
    pillDrawer.appendChild(pillSep);
    pillZone.appendChild(pillBar);
    pillZone.appendChild(pillDrawer);

    // 4. 跨域非焦点后台窗口点击置顶捕手层（同源窗口走 contentWindow 零阻挡捕获，保持此层隐藏）
    const focusShield = document.createElement('div');
    focusShield.className = 'omni-inactive-focus-shield';

    // 5. 纯净无边框子页面 iframe
    const iframe = document.createElement('iframe');
    iframe.className = 'omni-panel-iframe';
    iframe.setAttribute('allow', 'clipboard-read; clipboard-write; autoplay; fullscreen');

    let syncPillMax = null;
    let syncSlimMax = null;

    pillDrawer.appendChild(
      buildWindowActionButtons(
        winId,
        function () {
          return currentUrl;
        },
        function (fn) {
          syncPillMax = fn;
        }
      )
    );

    slimActions.appendChild(
      buildWindowActionButtons(
        winId,
        function () {
          return currentUrl;
        },
        function (fn) {
          syncSlimMax = fn;
        }
      )
    );

    section.appendChild(slimBar);
    section.appendChild(pillZone);
    section.appendChild(focusShield);
    section.appendChild(iframe);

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
      const topState =
        typeof isTopVisible === 'boolean'
          ? isTopVisible
          : getTopmostVisibleWindow() === winRecord;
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
        const onInnerPointer = function () {
          focusWindow(winId);
        };
        cw.addEventListener('pointerdown', onInnerPointer, true);
        cw.addEventListener('mousedown', onInnerPointer, true);
        cw.addEventListener('touchstart', onInnerPointer, { capture: true, passive: true });
        innerFocusHooked = true;
        cleanupInnerHook = function () {
          try {
            cw.removeEventListener('pointerdown', onInnerPointer, true);
            cw.removeEventListener('mousedown', onInnerPointer, true);
            cw.removeEventListener('touchstart', onInnerPointer, true);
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

    const onDragDown = function (ev) {
      startWindowMoveGesture(ev, winRecord);
    };

    const onDblClick = function (ev) {
      if (layoutLocked) return;
      if (ev.target && typeof ev.target.closest === 'function' && ev.target.closest('button')) {
        return;
      }
      toggleWindowMaximize(winId);
    };

    const onBarContextMenu = function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      const item = findCatalogItemById(winId);
      if (item) {
        openContextMenuForItem(ev.clientX, ev.clientY, item, 'window');
      }
    };

    const onSectionPointerDown = function () {
      focusWindow(winId);
    };

    const onShieldPointerDown = function () {
      focusWindow(winId);
      focusShield.classList.remove('is-catching');
    };

    const onIframeLoad = function () {
      tryAttachSameOriginFocusHook();
      syncSingleIframeTheme(winRecord);
      notifyWindowVisibility(winRecord);
    };

    pillZone.addEventListener('pointerdown', onDragDown);
    pillZone.addEventListener('dblclick', onDblClick);
    pillZone.addEventListener('contextmenu', onBarContextMenu);
    slimBar.addEventListener('pointerdown', onDragDown);
    slimBar.addEventListener('dblclick', onDblClick);
    slimBar.addEventListener('contextmenu', onBarContextMenu);
    section.addEventListener('pointerdown', onSectionPointerDown, true);
    focusShield.addEventListener('pointerdown', onShieldPointerDown, true);
    iframe.addEventListener('load', onIframeLoad);

    const initialBox = opts.box || computeDefaultFloatingBox();
    const freeBox = opts.freeBox ? snapBoxToDevicePixels(opts.freeBox) : { ...initialBox };

    const winRecord = {
      id: winId,
      title: currentTitle,
      url: currentUrl,
      isCustom: Boolean(opts.isCustom),
      el: section,
      iframe: iframe,
      box: initialBox,
      freeBox: freeBox,
      snapZone: opts.snapZone || null,
      maximized: Boolean(opts.maximized),
      minimized: Boolean(opts.minimized),
      styleInject: opts.styleInject !== false,
      setTitle: function (nextTitle) {
        currentTitle = nextTitle || winId;
        winRecord.title = currentTitle;
        pillTitle.textContent = currentTitle;
        slimTitle.textContent = currentTitle;
      },
      setUrl: function (nextUrl) {
        if (nextUrl && nextUrl !== currentUrl) {
          currentUrl = nextUrl;
          winRecord.url = nextUrl;
          iframe.src = nextUrl;
        }
      },
      reload: reloadIframe,
      syncFocusShield: syncFocusShield,
      syncMaxButtons: function () {
        if (syncPillMax) syncPillMax();
        if (syncSlimMax) syncSlimMax();
      },
      cleanup: function () {
        detachInnerHook();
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
        focusShield.removeEventListener('pointerdown', onShieldPointerDown, true);
        iframe.removeEventListener('load', onIframeLoad);
      }
    };

    windowsMap.set(winId, winRecord);
    windowStack.push(winRecord);
    stageEl.appendChild(section);

    if (winRecord.maximized) {
      winRecord.snapZone = 'maximized';
      applyWindowGeometry(winRecord, computeZoneRectByName('maximized'));
    } else if (winRecord.snapZone) {
      const zRect = computeZoneRectByName(winRecord.snapZone);
      applyWindowGeometry(winRecord, zRect || initialBox);
    } else {
      applyWindowGeometry(winRecord, initialBox);
    }

    syncWindowStateClasses(winRecord);
    iframe.src = currentUrl;
    tryAttachSameOriginFocusHook();

    return winRecord;
  }

  /* ==========================================================================
     窗口打开 / 置顶聚焦 / 一键排布 / 空桌面背景与顶部工具栏同步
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
          isCustom: false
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
          isCustom: true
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
    const live = windowsMap.get(panelId);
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

      const snapshot = windowStack.slice();
      snapshot.forEach(function (win) {
        if (!win || win.isCustom) return;
        const reg = regByLower.get(String(win.id).trim().toLowerCase());
        if (!reg) {
          // 清理已被卸载、改名或拆分的旧非自定义僵尸窗口，避免反复加载 404 旧路径
          if (typeof win.cleanup === 'function') {
            win.cleanup();
          }
          const idx = windowStack.indexOf(win);
          if (idx >= 0) windowStack.splice(idx, 1);
          windowsMap.delete(win.id);
          childBusSubs.delete(win.id);
          try {
            win.iframe.src = 'about:blank';
          } catch (_) {}
          win.el.remove();
          changed = true;
          return;
        }

        const override =
          typeof titleOverrides[reg.id] === 'string' && titleOverrides[reg.id].trim()
            ? titleOverrides[reg.id].trim()
            : '';
        const expectedTitle = override || reg.title || reg.id;
        if (typeof win.setTitle === 'function' && win.title !== expectedTitle) {
          win.setTitle(expectedTitle);
        }
        if (reg.url && win.url !== reg.url && typeof win.setUrl === 'function') {
          win.setUrl(reg.url);
          changed = true;
        }
      });
    }

    getAllCatalogPanels().forEach(function (item) {
      const live = windowsMap.get(item.id);
      if (live && typeof live.setTitle === 'function' && live.title !== item.title) {
        live.setTitle(item.title);
      }
    });

    if (changed) {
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
      const liveCustom = windowsMap.get(panelId);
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

    const liveReg = windowsMap.get(panelId);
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
    const liveReg = windowsMap.get(panelId);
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

    // 临时隐藏 button，直接在 div.omni-panel-chip 内挂载输入框，避免 button 捕获空格键或阻断拖选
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

    const liveWin = windowsMap.get(item.id);
    if (liveWin) {
      addSeparator();
      addMenuItem(t('winReloadTip'), SVG_REFRESH, function () {
        reloadWindowIframe(item.id);
      });
      if (liveWin.minimized) {
        addMenuItem(t('ctxRestoreWin'), SVG_MAXIMIZE, function () {
          setWindowMinimized(item.id, false);
        });
      } else {
        addMenuItem(t('winMinimizeTip'), SVG_MINIMIZE, function () {
          setWindowMinimized(item.id, true);
        });
      }
      addMenuItem(
        liveWin.styleInject !== false ? t('ctxStyleInjectOn') : t('ctxStyleInjectOff'),
        SVG_EDIT,
        function () {
          liveWin.styleInject = liveWin.styleInject === false;
          syncSingleIframeTheme(liveWin);
          scheduleSaveWorkspace();
        }
      );
      addMenuItem(t('winCloseTip'), SVG_CLOSE, function () {
        closeWindow(item.id);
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

    const existing = windowsMap.get(panelDef.id);
    if (existing) {
      if (existing.minimized) {
        setWindowMinimized(existing.id, false);
      } else {
        focusWindow(existing.id);
      }
      existing.el.classList.remove('omni-window-flash');
      void existing.el.offsetWidth;
      existing.el.classList.add('omni-window-flash');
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
    createNativeWindowInstance({
      id: panelDef.id,
      title: panelDef.title || panelDef.id,
      url: validated.url,
      isCustom: Boolean(panelDef.isCustom),
      box: extra.box || computeDefaultFloatingBox(),
      freeBox: extra.freeBox || null,
      snapZone: extra.snapZone || null,
      maximized: Boolean(extra.maximized),
      minimized: Boolean(extra.minimized),
      styleInject: extra.styleInject !== undefined ? Boolean(extra.styleInject) : panelDef.allowStyleInjection !== false
    });

    syncStackOrderAndFocus();
    renderToolbarStrip();
    syncEmptyDesktopWatermark();
    scheduleSaveWorkspace();
  }

  function arrangeWindows(mode) {
    if (windowStack.length === 0) {
      showToast(t('noWindowsToArrange'));
      return;
    }

    // 恢复所有最小化窗口参与排布
    windowStack.forEach(function (w) {
      w.minimized = false;
      w.maximized = false;
      w.snapZone = null;
    });

    const count = windowStack.length;
    const host = getHostBounds();
    const W = host.width;
    const H = host.height;

    if (mode === 'cascade') {
      const maxFitW = Math.max(MIN_WINDOW_WIDTH, W - 16);
      const maxFitH = Math.max(MIN_WINDOW_HEIGHT, H - 16);
      const w = Math.min(maxFitW, Math.round(Math.max(260, Math.min(920, W * 0.68))));
      const h = Math.min(maxFitH, Math.round(Math.max(200, Math.min(640, H * 0.72))));
      windowStack.forEach(function (win, i) {
        const step = (i % 6) * 28;
        const left = Math.min(Math.max(8, 20 + step), Math.max(8, W - w - 8));
        const top = Math.min(Math.max(8, 16 + step), Math.max(8, H - h - 8));
        applyWindowGeometry(win, { left: left, top: top, width: w, height: h });
        win.freeBox = { ...win.box };
        syncWindowStateClasses(win);
      });
    } else if (mode === 'vertical') {
      const eachH = Math.max(120, Math.floor(H / count));
      windowStack.forEach(function (win, i) {
        const top = i * eachH;
        const height = i === count - 1 ? H - top : eachH;
        win.snapZone = count === 2 ? (i === 0 ? 'top' : 'bottom') : 'tile-v';
        applyWindowGeometry(win, { left: 0, top: top, width: W, height: height });
        syncWindowStateClasses(win);
      });
    } else if (mode === 'horizontal') {
      const eachW = Math.max(180, Math.floor(W / count));
      windowStack.forEach(function (win, i) {
        const left = i * eachW;
        const width = i === count - 1 ? W - left : eachW;
        win.snapZone = count === 2 ? (i === 0 ? 'left' : 'right') : 'tile-h';
        applyWindowGeometry(win, { left: left, top: 0, width: width, height: H });
        syncWindowStateClasses(win);
      });
    }

    syncStackOrderAndFocus();
    renderToolbarStrip();
    syncEmptyDesktopWatermark();
    scheduleSaveWorkspace();
  }

  function syncEmptyDesktopWatermark() {
    if (!emptyDesktopEl || !wmActionsEl) return;

    const hasVisibleWindow = windowStack.some(function (w) {
      return !w.minimized;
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
    if (windowsMap.has(customId)) {
      closeWindow(customId);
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

    const topWin = getTopmostVisibleWindow();

    catalog.forEach(function (item) {
      const liveWin = windowsMap.get(item.id);
      const isOpen = Boolean(liveWin);
      const isMinimized = Boolean(liveWin && liveWin.minimized);
      const isFocused = isOpen && !isMinimized && topWin === liveWin;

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
          allowStyleInjection: raw.allowStyleInjection !== false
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
     扁平 JSON 持久化 (localStorage + v1~v3 无损迁移 + 损坏自动回退空工作台)
     ========================================================================== */
  function clearAllWindows() {
    const snapshot = windowStack.slice();
    snapshot.forEach(function (w) {
      if (typeof w.cleanup === 'function') w.cleanup();
      try {
        w.iframe.src = 'about:blank';
      } catch (_) {}
      w.el.remove();
    });
    windowStack.length = 0;
    windowsMap.clear();
  }

  function saveWorkspaceNow() {
    if (isBootstrapping || isDormantAfterPopout) return;
    pendingSave = false;
    try {
      const serializedWindows = windowStack.map(function (w) {
        return {
          id: w.id,
          title: w.title,
          url: w.url,
          isCustom: Boolean(w.isCustom),
          left: w.box.left,
          top: w.box.top,
          width: w.box.width,
          height: w.box.height,
          freeBox: w.freeBox ? { ...w.freeBox } : { ...w.box },
          snapZone: w.snapZone || null,
          maximized: Boolean(w.maximized),
          minimized: Boolean(w.minimized),
          styleInject: w.styleInject !== false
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
        windows: serializedWindows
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

            createNativeWindowInstance({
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
            syncStackOrderAndFocus();
            return 'migrated-v3-with-windows';
          }
        }

        return 'migrated-legacy';
      }

      if (parsed.version !== SCHEMA_VERSION || !Array.isArray(parsed.windows)) {
        throw new Error('Unsupported or malformed workspace schema: ' + parsed.version);
      }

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
          // 后端已不存在该注册面板（如 Mod 卸载、改 ID 或拆分为多窗口），跳过以免恢复出 404 僵尸窗
          prunedStale = true;
          continue;
        }
        const cp = isCustom ? customById.get(id) : null;
        const resolvedTitle = cp
          ? cp.title
          : !isCustom && titleOverrides[id]
            ? titleOverrides[id]
            : reg && reg.title
              ? reg.title
              : typeof w.title === 'string' && w.title.trim()
                ? w.title.trim()
                : id;
        const resolvedUrl = cp ? cp.url : reg && reg.url ? reg.url : urlCheck.url;
        if (reg && reg.url && reg.url !== urlCheck.url) {
          prunedStale = true;
        }

        createNativeWindowInstance({
          id: reg ? reg.id : id,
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

      syncStackOrderAndFocus();
      return prunedStale ? 'restored-pruned' : 'restored';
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

    windowStack.forEach(function (win) {
      try {
        win.iframe.src = 'about:blank';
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

    windowStack.forEach(function (win) {
      if (win.maximized) {
        applyWindowGeometry(win, computeZoneRectByName('maximized'));
        return;
      }
      if (win.snapZone) {
        const zRect = computeZoneRectByName(win.snapZone);
        if (zRect) {
          applyWindowGeometry(win, zRect);
          return;
        }
      }
      const clampedLeft = Math.max(
        -win.box.width + minVisW,
        Math.min(host.width - minVisW, win.box.left)
      );
      const clampedTop = Math.max(0, Math.min(host.height - minVisH, win.box.top));
      applyWindowGeometry(win, {
        left: clampedLeft,
        top: clampedTop,
        width: win.box.width,
        height: win.box.height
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

    document.querySelectorAll('.theme-card[data-theme-option]').forEach(function (card) {
      card.addEventListener('click', function () {
        const targetTheme = card.getAttribute('data-theme-option');
        applyTheme(targetTheme, true, false);
      });
    });

    if (chkSyncChildTheme) {
      chkSyncChildTheme.checked = syncChildTheme;
      chkSyncChildTheme.addEventListener('change', function () {
        syncChildTheme = Boolean(chkSyncChildTheme.checked);
        try {
          window.localStorage.setItem(OMNI_SYNC_CHILD_KEY, syncChildTheme ? '1' : '0');
          if (syncChildTheme) {
            window.localStorage.setItem(RIMTALK_THEME_KEY, currentThemeId);
          }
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
        const liveWin = windowsMap.get(editId);
        if (liveWin) {
          if (typeof liveWin.setTitle === 'function') {
            liveWin.setTitle(finalTitle);
          }
          if (typeof liveWin.setUrl === 'function') {
            liveWin.setUrl(validated.url);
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
        } else if (uiSettingsPopover && uiSettingsPopover.classList.contains('open')) {
          closeUiSettingsPopover();
        } else if (modalCustom && !modalCustom.hidden) {
          closeCustomModal();
        } else if (modalReset && !modalReset.hidden) {
          closeResetModal();
        }
      }
    });

    // 跨标签页 / 同源子页面配色双向实时同步
    window.addEventListener('storage', function (ev) {
      if (!ev || !ev.newValue) return;
      if (ev.key === OMNI_THEME_KEY) {
        applyTheme(ev.newValue, false, true);
      } else if (ev.key === RIMTALK_THEME_KEY && syncChildTheme) {
        try {
          window.localStorage.setItem(OMNI_THEME_KEY, ev.newValue);
        } catch (_) {}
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
        windowStack.forEach(function (w) {
          if (w && w.iframe && w.iframe.contentWindow === sender) {
            if (!childBusSubs.has(w.id)) {
              childBusSubs.set(w.id, new Set());
            }
            childBusSubs.get(w.id).add(msg.topic);
          }
        });
      }
    });

    // 兜底监听：当某个尚未加载完的 iframe 获得浏览器焦点时，自动将其窗口提至顶层
    window.addEventListener('blur', function () {
      closeContextMenu();
      closeUiSettingsPopover();
      if (dragShieldReasons.size > 0) {
        showSnapPreview(null);
        endGlobalDragShield();
        return;
      }
      setTimeout(function () {
        const activeEl = document.activeElement;
        if (!activeEl || activeEl.tagName !== 'IFRAME') return;
        windowStack.forEach(function (w) {
          if (w.iframe === activeEl) {
            focusWindow(w.id);
          }
        });
      }, 0);
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden && dragShieldReasons.size > 0) {
        showSnapPreview(null);
        endGlobalDragShield();
      }
      notifyAllWindowsVisibility();
    });

    window.addEventListener('resize', function () {
      closeContextMenu();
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
      if (!snapshotObj || !Array.isArray(snapshotObj.windows)) {
        customPanels = [];
        titleOverrides = {};
        showSlimTitlebar = false;
        layoutLocked = false;
        applyChromeModeUI();
        applyLayoutLockUI();
        applyDefaultLayout();
      } else {
        showSlimTitlebar = Boolean(snapshotObj.showSlimTitlebar);
        layoutLocked = Boolean(snapshotObj.layoutLocked);
        applyChromeModeUI();
        applyLayoutLockUI();
        titleOverrides = parseSavedTitleOverrides(snapshotObj.titleOverrides);
        customPanels = parseSavedCustomPanels(snapshotObj.customPanels);
        const customById = new Map(customPanels.map(function (cp) { return [cp.id, cp]; }));
        snapshotObj.windows.forEach(function (w) {
          if (!w || !w.id || !w.url) return;
          const urlCheck = normalizeAndValidateUrl(w.url);
          if (!urlCheck.ok) return;
          const isCustom = Boolean(w.isCustom);
          const reg = !isCustom && hasFetchedPanelCatalog ? getRegisteredPanelById(w.id) : null;
          if (!isCustom && hasFetchedPanelCatalog && !reg) return;
          const cp = isCustom ? customById.get(w.id) : null;
          createNativeWindowInstance({
            id: reg ? reg.id : w.id,
            title: cp
              ? cp.title
              : (!isCustom && titleOverrides[w.id]) || (reg && reg.title) || w.title || w.id,
            url: cp ? cp.url : (reg && reg.url) || urlCheck.url,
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
        });
        syncStackOrderAndFocus();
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
        if (!ws || !Array.isArray(ws.windows)) {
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
    childBusSubs.forEach(function (topicsSet, winId) {
      if (!topicsSet.has(topic) && !topicsSet.has('*')) return;
      const win = windowsMap.get(winId);
      if (!win || !win.iframe || !win.iframe.contentWindow) return;
      try {
        win.iframe.contentWindow.postMessage(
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
        ((restoreState === 'empty-first-run' ||
          restoreState === 'migrated-legacy' ||
          restoreState === 'migrated-v3-with-windows') &&
          windowStack.length > 0))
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
