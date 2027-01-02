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

  const DockTree = window.OmniDockTree;
  if (!window.OmniI18n || !window.OmniIcons || !window.OmniGeometry || !window.OmniTheme || !window.OmniBus || !window.OmniIframeDrag || !window.OmniPersistence || !window.OmniTaskbar) {
    console.error('[OmniScreen] 必需模块未完整加载 (OmniI18n / OmniIcons / OmniGeometry / OmniTheme / OmniBus / OmniIframeDrag / OmniPersistence / OmniTaskbar)');
    return;
  }
  const Geometry = window.OmniGeometry;
  const OmniTheme = window.OmniTheme;
  const OmniBus = window.OmniBus;
  const IframeDrag = window.OmniIframeDrag;
  const Persistence = window.OmniPersistence;
  const Taskbar = window.OmniTaskbar;
  const taskbarOrderState = {
    order: Taskbar.loadTaskbarOrder(),
    suppressClickUntil: 0
  };
  const STORAGE_KEY = Persistence.STORAGE_KEY;
  const PROFILES_KEY = Persistence.PROFILES_KEY;
  const PROFILE_SLOT_COUNT = Persistence.PROFILE_SLOT_COUNT;
  const SCHEMA_VERSION = Persistence.SCHEMA_VERSION;
  const SAVE_DEBOUNCE_MS = 120;
  const MIN_WINDOW_WIDTH = 160;
  const MIN_WINDOW_HEIGHT = 100;
  const BASE_WINDOW_Z = 100;

  const PREVIEW_INSET_PX = 6;

  const RESIZE_DIRECTIONS = ['n', 's', 'e', 'w', 'nw', 'ne', 'sw', 'se'];

  /* ==========================================================================
     中 / 英自适应国际化词典 & SVG 图标（已抽至 omni-i18n.js / omni-icons.js）
     ========================================================================== */
  const OmniI18n = window.OmniI18n;
  const t = OmniI18n.t;
  const ACTIVE_LOCALE = OmniI18n.locale;
  const isCoarsePointerDevice = OmniI18n.isCoarsePointerDevice;
  const applyStaticDomTranslations = OmniI18n.applyStaticDomTranslations;
  const resolveChildUrl =
    typeof OmniI18n.resolveChildUrl === 'function'
      ? OmniI18n.resolveChildUrl
      : function (u) {
          return u;
        };

  const {
    SVG_REFRESH,
    SVG_CLOSE,
    SVG_MINIMIZE,
    SVG_EXTERNAL,
    SVG_MAXIMIZE,
    SVG_RESTORE,
    SVG_PLUS,
    SVG_EDIT,
    SVG_SETTINGS,
    SVG_DETACH,
    SVG_DOCK_BACK,
    SVG_CHEVRON_LEFT,
    SVG_CHEVRON_RIGHT,
    SVG_CHEVRON_UP,
    SVG_CHEVRON_DOWN
  } = window.OmniIcons;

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
  let activeProfileSlot = 0;
  let profileSlots = null;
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

  const panelStripWrapEl = document.getElementById('panel-strip-wrap');
  const panelStripEl = document.getElementById('panel-strip');
  const btnPanelsDrawer = document.getElementById('btn-panels-drawer');
  const panelsDrawerPopover = document.getElementById('panels-drawer-popover');
  const panelsDrawerBody = document.getElementById('panels-drawer-body');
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
  const paneRenameRowEl = document.getElementById('pane-rename-row');
  const inputPaneRename = document.getElementById('input-pane-rename');
  const btnPaneEditUrl = document.getElementById('btn-pane-edit-url');
  const paneThemeGroupsEl = document.getElementById('pane-theme-groups');
  const chkPaneFollowGlobal = document.getElementById('chk-pane-follow-global');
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
    return Persistence.normalizeAndValidateUrl(rawUrl, {
      invalid: t('errInvalidUrl'),
      empty: t('errEmptyUrl'),
      blocked: t('errBlockedScheme')
    });
  }

  function inferTitleFromUrl(url) {
    return Persistence.inferTitleFromUrl(url, t('defaultCustomTitle'));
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

  /* ==========================================================================
     实时事件总线与健康灯控制器（已抽至 omni-bus.js）
     ========================================================================== */
  const busCtrl = OmniBus.createController({
    t: t,
    btnHealthStatus: btnHealthStatus,
    resolveApiBaseUrl: resolveApiBaseUrl,
    getPanesMap: function () { return panesMap; },
    onRemoteTheme: function (themeId) {
      if (themeId !== themeCtrl.getCurrentThemeId()) {
        applyTheme(themeId, false, true);
      }
    },
    onSaveChanged: function () {
      fetchRegisteredPanels(false);
      fetchThemeRegistry();
    }
  });

  const updateHealthIndicator = busCtrl.updateHealthIndicator;
  const connectEventBus = busCtrl.connectEventBus;
  const disconnectEventBus = busCtrl.disconnectEventBus;
  const probeHealthOnce = busCtrl.probeHealthOnce;

  /* ==========================================================================
     主题子系统控制器（已抽至 omni-theme.js）
     ========================================================================== */
  const themeCtrl = OmniTheme.createController({
    t: t,
    locale: ACTIVE_LOCALE,
    resolveApiBaseUrl: resolveApiBaseUrl,
    getPanesMap: function () { return panesMap; },
    getFramesMap: function () { return framesMap; },
    getDockTree: function () { return DockTree; },
    computeFrameDisplayTitle: function (frame) { return computeFrameDisplayTitle(frame); },
    syncPaneCornerToolsLayout: function (pane) {
      if (typeof syncPaneCornerToolsLayout === 'function') syncPaneCornerToolsLayout(pane);
    },
    closeContextMenu: function () { closeContextMenu(); },
    scheduleSaveWorkspace: function () { scheduleSaveWorkspace(); },
    showToast: showToast,
    renamePanel: function (panelId, nextTitle) { renamePanel(panelId, nextTitle); },
    openEditModalForWindowId: function (winId) { openEditModalForWindowId(winId); },
    headerEl: headerEl,
    btnUiSettings: btnUiSettings,
    uiSettingsPopover: uiSettingsPopover,
    paneSettingsPopover: paneSettingsPopover,
    paneSettingsTitleEl: paneSettingsTitleEl,
    paneRenameRowEl: paneRenameRowEl,
    inputPaneRename: inputPaneRename,
    btnPaneEditUrl: btnPaneEditUrl,
    paneThemeGroupsEl: paneThemeGroupsEl,
    chkPaneFollowGlobal: chkPaneFollowGlobal,
    themeGroupsEl: themeGroupsEl,
    themeGridEl: themeGridEl,
    themeExtDividerEl: themeExtDividerEl,
    themeExtGroupsEl: themeExtGroupsEl,
    omniBuiltinModIconEl: omniBuiltinModIconEl,
    chkSyncChildTheme: chkSyncChildTheme
  });

  const applyTheme = themeCtrl.applyTheme;
  const fetchThemeRegistry = themeCtrl.fetchThemeRegistry;
  const syncSingleIframeTheme = themeCtrl.syncSingleIframeTheme;
  const broadcastThemeToAllIframes = themeCtrl.broadcastThemeToAllIframes;
  const positionUiSettingsPopover = themeCtrl.positionUiSettingsPopover;
  const closeUiSettingsPopover = themeCtrl.closeUiSettingsPopover;
  const closePaneSettingsPopover = themeCtrl.closePaneSettingsPopover;
  const togglePaneSettingsPopover = themeCtrl.togglePaneSettingsPopover;
  const syncPaneSettingsPopoverUI = themeCtrl.syncPaneSettingsPopoverUI;
  const syncAllPaneSettingsButtons = themeCtrl.syncAllPaneSettingsButtons;
  const applyThemeOverrideToTarget = themeCtrl.applyThemeOverrideToTarget;
  const syncThemeCardsUI = themeCtrl.syncThemeCardsUI;
  const hydrateBuiltinModIcon = themeCtrl.hydrateBuiltinModIcon;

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
    return Geometry.snapBoxToDevicePixels(box, hostRect, dpr, MIN_WINDOW_WIDTH, MIN_WINDOW_HEIGHT);
  }

  function computeDefaultFloatingBox(stepOverride) {
    const host = getHostBounds();
    const step = typeof stepOverride === 'number' ? stepOverride : floatCascadeIndex++;
    return snapBoxToDevicePixels(
      Geometry.defaultFloatingBoxRaw(host, step, MIN_WINDOW_WIDTH, MIN_WINDOW_HEIGHT)
    );
  }

  function computeZoneRectByName(zoneName) {
    const host = getHostBounds();
    return Geometry.zoneRect(zoneName, host.width, host.height);
  }

  function resolveBigScreenSnapZone(clientX, clientY) {
    const host = getHostBounds();
    const zoneName = Geometry.resolveSnapZoneName(
      clientX - host.left,
      clientY - host.top,
      host.width,
      host.height
    );
    return zoneName ? computeZoneRectByName(zoneName) : null;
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
    const step = floatCascadeIndex++;
    return snapBoxToDevicePixels(
      Geometry.compositeFloatingBoxRaw(host, direction, step, MIN_WINDOW_WIDTH, MIN_WINDOW_HEIGHT)
    );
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

  function attachHoverTolerance(el, delayMs, opts) {
    if (!el) return function () {};
    const waitMs = typeof delayMs === 'number' ? delayMs : 300;
    const onBeforeOpen = opts && typeof opts.onBeforeOpen === 'function' ? opts.onBeforeOpen : null;
    let closeTimer = 0;

    function cancelClose() {
      if (closeTimer) {
        clearTimeout(closeTimer);
        closeTimer = 0;
      }
    }

    function onEnter() {
      cancelClose();
      if (onBeforeOpen && !el.classList.contains('is-hover-open')) {
        onBeforeOpen();
      }
      el.classList.add('is-hover-open');
    }

    function onLeave() {
      cancelClose();
      closeTimer = setTimeout(function () {
        closeTimer = 0;
        el.classList.remove('is-hover-open');
      }, waitMs);
    }

    function onDown() {
      cancelClose();
    }

    el.addEventListener('pointerenter', onEnter);
    el.addEventListener('pointerleave', onLeave);
    el.addEventListener('pointerdown', onDown);

    return function cleanup() {
      cancelClose();
      el.classList.remove('is-hover-open');
      el.removeEventListener('pointerenter', onEnter);
      el.removeEventListener('pointerleave', onLeave);
      el.removeEventListener('pointerdown', onDown);
    };
  }

  function destroyPaneRecord(pane) {
    if (!pane) return;
    if (typeof pane.cleanupCornerHover === 'function') {
      pane.cleanupCornerHover();
      pane.cleanupCornerHover = null;
    }
    if (typeof pane.cleanup === 'function') {
      pane.cleanup();
    }
    panesMap.delete(pane.id);
    busCtrl.unsubscribeChild(pane.id);
    try {
      pane.iframe.src = 'about:blank';
    } catch (_) {}
    pane.contentEl.remove();
  }

  function closeFrame(frameId) {
    const frame = framesMap.get(frameId);
    if (!frame) return;
    const idsInFrame = DockTree ? DockTree.collectPanelIds(frame.tree) : [];
    themeCtrl.closeIfTargetMatchesFrame(frameId, idsInFrame);

    const panelIds = idsInFrame;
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
    themeCtrl.closeIfTargetMatchesPane(panelId);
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

  function createDragSuppressKeyTracker(initialEv, onChange) {
    const startedWithAlt = Boolean(initialEv && initialEv.altKey);
    let ignoreAltUntilRelease = startedWithAlt;
    const heldKeys = new Set();
    let modHeld = Boolean(
      initialEv &&
        (initialEv.shiftKey || initialEv.ctrlKey || initialEv.metaKey)
    );
    let lastSuppressed = modHeld;

    function isSuppressed() {
      return modHeld || heldKeys.size > 0;
    }

    function notifyIfChanged() {
      const next = isSuppressed();
      if (next !== lastSuppressed) {
        lastSuppressed = next;
        if (typeof onChange === 'function') {
          onChange(next);
        }
      }
    }

    function syncFromPointerEvent(ptrEv) {
      if (!ptrEv) return;
      if (ignoreAltUntilRelease && !ptrEv.altKey) {
        ignoreAltUntilRelease = false;
      }
      const nextMod = Boolean(
        ptrEv.shiftKey ||
          ptrEv.ctrlKey ||
          ptrEv.metaKey ||
          (!ignoreAltUntilRelease && ptrEv.altKey)
      );
      if (nextMod !== modHeld) {
        modHeld = nextMod;
        notifyIfChanged();
      }
    }

    function onKeyEvent(keyEv) {
      if (!keyEv) return;
      const keyToken = keyEv.code || keyEv.key || '';
      const isAltKey =
        keyEv.key === 'Alt' || keyEv.code === 'AltLeft' || keyEv.code === 'AltRight';

      if (keyEv.type === 'keydown') {
        if (isAltKey && ignoreAltUntilRelease) {
          return;
        }
        if (keyToken) {
          heldKeys.add(keyToken);
        }
        if (keyEv.code === 'Space' || keyEv.key === ' ') {
          keyEv.preventDefault();
        }
      } else if (keyEv.type === 'keyup') {
        if (isAltKey) {
          ignoreAltUntilRelease = false;
        }
        if (keyToken) {
          heldKeys.delete(keyToken);
        }
      }

      modHeld = Boolean(
        keyEv.shiftKey ||
          keyEv.ctrlKey ||
          keyEv.metaKey ||
          (!ignoreAltUntilRelease && keyEv.altKey)
      );
      notifyIfChanged();
    }

    const detach = attachDragKeyListeners(onKeyEvent);

    return {
      isSuppressed: isSuppressed,
      syncFromPointerEvent: syncFromPointerEvent,
      destroy: function () {
        heldKeys.clear();
        detach();
      }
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
    let touchSuppressLocked = false;
    let activeSnapZone = null;
    let activeDockDrop = null;
    let finished = false;

    const singlePaneIds = DockTree ? DockTree.collectPanelIds(frame.tree) : [];
    const canDockWholeFrame = singlePaneIds.length === 1;

    const dragKeyTracker = createDragSuppressKeyTracker(ev, function () {
      if (finished) return;
      refreshPreviews(lastClientX, lastClientY);
    });

    function isDockSnapSuppressed() {
      return Boolean(dragKeyTracker.isSuppressed() || touchSuppressLocked);
    }

    const touchHoldCtrl = createTouchHoldCancelController({
      enabled: isTouchDrag,
      onTriggered: function () {
        touchSuppressLocked = true;
        refreshPreviews(lastClientX, lastClientY);
      }
    });

    let shieldActive = false;
    function activateMoveShield() {
      if (shieldActive) return;
      shieldActive = true;
      beginGlobalDragShield('window-move', 'move');
    }

    document.body.classList.add('is-pointer-armed');
    if (hasMovedEnough) {
      activateMoveShield();
    }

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

    function applyMoveAt(parentX, parentY, pointerEv) {
      lastClientX = parentX;
      lastClientY = parentY;
      dragKeyTracker.syncFromPointerEvent(pointerEv);

      const dx = parentX - startClientX;
      const dy = parentY - startClientY;
      if (!hasMovedEnough) {
        if (dx * dx + dy * dy <= 25) return;
        hasMovedEnough = true;
      }
      activateMoveShield();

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
      applyMoveAt(pt.x, pt.y, moveEv);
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
      dragKeyTracker.destroy();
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
      document.body.classList.remove('is-pointer-armed');
      if (shieldActive) {
        endGlobalDragShield('window-move');
      }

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
    let touchSuppressLocked = false;
    let activeDockDrop = null;
    let activeSnapZone = null;

    const detachKeyTracker = createDragSuppressKeyTracker(ev, function () {
      if (finished) return;
      refreshDetachPreviews(lastClientX, lastClientY);
    });

    function isDockSnapSuppressed() {
      return Boolean(detachKeyTracker.isSuppressed() || touchSuppressLocked);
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

    const dragThresholdPx =
      opts && Number.isFinite(opts.dragThresholdPx) && opts.dragThresholdPx > 0
        ? opts.dragThresholdPx
        : 6;
    const dragThresholdSq = dragThresholdPx * dragThresholdPx;
    const clickMaxPx =
      opts && Number.isFinite(opts.clickMaxPx) && opts.clickMaxPx > 0
        ? opts.clickMaxPx
        : dragThresholdPx;
    const clickMaxSq = clickMaxPx * clickMaxPx;
    const customOrigin =
      opts && typeof opts.getDragOrigin === 'function' ? opts.getDragOrigin() : null;
    const originX = customOrigin && Number.isFinite(customOrigin.x) ? customOrigin.x : startClientX;
    const originY = customOrigin && Number.isFinite(customOrigin.y) ? customOrigin.y : startClientY;
    let maxMoveFromStartSq = 0;

    if (opts && typeof opts.onDragArmChange === 'function') {
      opts.onDragArmChange(true);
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
      detachKeyTracker.syncFromPointerEvent(moveEv);

      const moveDx = moveEv.clientX - startClientX;
      const moveDy = moveEv.clientY - startClientY;
      const moveDistSq = moveDx * moveDx + moveDy * moveDy;
      if (moveDistSq > maxMoveFromStartSq) {
        maxMoveFromStartSq = moveDistSq;
      }

      if (!dragged) {
        const outDx = moveEv.clientX - originX;
        const outDy = moveEv.clientY - originY;
        if (outDx * outDx + outDy * outDy <= dragThresholdSq) return;
        dragged = true;
        if (opts && typeof opts.onDragArmChange === 'function') {
          opts.onDragArmChange(false);
        }
        if (opts && typeof opts.onDragActivated === 'function') {
          opts.onDragActivated();
        }
        setDetachingSourceVisual(true);
        beginGlobalDragShield('pane-detach', 'grabbing');
      }

      refreshDetachPreviews(moveEv.clientX, moveEv.clientY);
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
      detachKeyTracker.destroy();

      touchHoldCtrl.cancel();
      showDockPreview(null);
      showSnapPreview(null);
      showDetachGhost(null);
      setDetachingSourceVisual(false);
      document.body.classList.remove('is-pointer-armed');
      if (opts && typeof opts.onDragArmChange === 'function') {
        opts.onDragArmChange(false);
      }
      if (dragged) {
        endGlobalDragShield('pane-detach');
      }

      if (!dragged) {
        if (maxMoveFromStartSq <= clickMaxSq && opts && opts.onClickWithoutDrag) {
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
     方案 A：同源子页面顶栏 + 空白区智能拖曳（已抽至 omni-iframe-drag.js）
     ========================================================================== */
  function installIframeDragAffordance(cw) {
    IframeDrag.installIframeDragAffordance(cw, layoutLocked);
  }
  const classifyIframeDragCandidate = IframeDrag.classifyIframeDragCandidate;
  const clearPaneCornerInset = IframeDrag.clearPaneCornerInset;
  function syncPaneCornerToolsLayout(pane) {
    IframeDrag.syncPaneCornerToolsLayout(pane, layoutLocked);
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
      iframe.src = resolveChildUrl(currentUrl);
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
          iframe.src = resolveChildUrl(nextUrl);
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
    iframe.src = resolveChildUrl(currentUrl);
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

      const paneForBtn = panesMap.get(singlePaneId);
      const btnPaneSettings = makeWinBtn(
        'is-pane-settings' + (paneForBtn && (paneForBtn.themeOverride || paneForBtn.styleInject === false) ? ' has-override' : ''),
        t('winCustomizeTip'),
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
            window.open(resolveChildUrl(p.url), '_blank', 'noopener');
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
        t('winCustomizeTip'),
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
          t('winCustomizeTip'),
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
            if (p && p.url) window.open(resolveChildUrl(p.url), '_blank', 'noopener');
          })
        );

        tabBar.appendChild(tabStrip);
        tabBar.appendChild(tabActions);
        leafEl.appendChild(tabBar);
      }

      const bodyEl = document.createElement('div');
      bodyEl.className = 'omni-pane-body';

      // 复合分屏中的单标签叶节点：右上角 ≡ 静息圆钮，悬停展开 88px 四向轮盘菜单，拖出圆盘后才进入移窗/合并/拆出
      if (isComposite && !isMultiTab) {
        const onlyPid = node.tabs[0];
        const onlyPane = panesMap.get(onlyPid);
        if (onlyPane) {
          const CORNER_WHEEL_RADIUS = 44;
          const tools = document.createElement('div');
          tools.className = 'omni-pane-corner-tools';

          const wheel = document.createElement('div');
          wheel.className = 'omni-pane-corner-wheel';

          const extras = document.createElement('div');
          extras.className = 'omni-pane-corner-extras';
          const cornerSettingsBtn = makeWinBtn(
            'is-pane-settings is-wheel-top' +
              (onlyPane.themeOverride || onlyPane.styleInject === false ? ' has-override' : ''),
            t('winCustomizeTip'),
            SVG_SETTINGS,
            function (btn) {
              togglePaneSettingsPopover({ kind: 'pane', id: onlyPid }, btn);
            }
          );
          cornerSettingsBtn.dataset.settingsPaneId = onlyPid;
          extras.appendChild(cornerSettingsBtn);
          extras.appendChild(
            makeWinBtn('is-wheel-left', t('winReloadTip'), SVG_REFRESH, function (btn) {
              triggerSpinFeedback(btn);
              reloadPaneIframe(onlyPid);
            })
          );
          extras.appendChild(
            makeWinBtn('is-wheel-bottom', t('winExternalTip'), SVG_EXTERNAL, function () {
              if (onlyPane.url) window.open(resolveChildUrl(onlyPane.url), '_blank', 'noopener');
            })
          );
          extras.appendChild(
            makeWinBtn('is-close is-wheel-right', t('winCloseTip'), SVG_CLOSE, function () {
              closePane(onlyPid);
            })
          );

          const spokesSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          spokesSvg.setAttribute('class', 'omni-wheel-spokes');
          spokesSvg.setAttribute('viewBox', '0 0 100 100');
          spokesSvg.setAttribute('preserveAspectRatio', 'none');
          spokesSvg.setAttribute('aria-hidden', 'true');
          const lineA = document.createElementNS('http://www.w3.org/2000/svg', 'line');
          lineA.setAttribute('x1', '0');
          lineA.setAttribute('y1', '0');
          lineA.setAttribute('x2', '100');
          lineA.setAttribute('y2', '100');
          const lineB = document.createElementNS('http://www.w3.org/2000/svg', 'line');
          lineB.setAttribute('x1', '100');
          lineB.setAttribute('y1', '0');
          lineB.setAttribute('x2', '0');
          lineB.setAttribute('y2', '100');
          spokesSvg.appendChild(lineA);
          spokesSvg.appendChild(lineB);
          extras.appendChild(spokesSvg);

          let wheelCenterX = 0;
          let wheelCenterY = 0;
          function syncWheelPosition() {
            const rect = tools.getBoundingClientRect();
            const rawX = rect.left + rect.width / 2;
            const rawY = rect.top + rect.height / 2;
            const pad = CORNER_WHEEL_RADIUS + 6;
            wheelCenterX = Math.round(
              Math.max(pad, Math.min(Math.max(pad, window.innerWidth - pad), rawX))
            );
            wheelCenterY = Math.round(
              Math.max(pad, Math.min(Math.max(pad, window.innerHeight - pad), rawY))
            );
            wheel.style.setProperty('--wheel-x', wheelCenterX + 'px');
            wheel.style.setProperty('--wheel-y', wheelCenterY + 'px');
          }

          const dragBtn = document.createElement('button');
          dragBtn.type = 'button';
          dragBtn.className = 'omni-win-btn omni-pane-drag-handle';
          dragBtn.title = t('paneDetachTip');
          dragBtn.innerHTML = SVG_DETACH;
          dragBtn.addEventListener('pointerdown', function (ev) {
            if (!tools.classList.contains('is-hover-open')) {
              syncWheelPosition();
              tools.classList.add('is-hover-open');
            }
            const wheelOpen =
              tools.classList.contains('is-hover-open') &&
              !isCoarsePointerDevice();
            startPaneDetachDragGesture(ev, onlyPane, frame, {
              dragThresholdPx: wheelOpen ? CORNER_WHEEL_RADIUS : 6,
              clickMaxPx: wheelOpen ? 16 : 6,
              getDragOrigin: function () {
                return wheelOpen
                  ? { x: wheelCenterX, y: wheelCenterY }
                  : null;
              },
              onDragArmChange: function (armed) {
                tools.classList.toggle('is-pulling', Boolean(armed && wheelOpen));
              },
              onDragActivated: function () {
                tools.classList.remove('is-hover-open');
                tools.classList.remove('is-pulling');
              },
              onClickWithoutDrag: function () {
                detachPaneToNewFrame(onlyPid, null);
              }
            });
          });

          wheel.appendChild(extras);
          wheel.appendChild(dragBtn);
          tools.appendChild(wheel);
          onlyPane.cornerToolsEl = tools;
          themeCtrl.syncPaneCornerToolsTheme(onlyPane);
          onlyPane.cleanupCornerHover = attachHoverTolerance(tools, 300, {
            onBeforeOpen: syncWheelPosition
          });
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
      if (p) {
        if (typeof p.cleanupCornerHover === 'function') {
          p.cleanupCornerHover();
          p.cleanupCornerHover = null;
        }
        p.cornerToolsEl = null;
      }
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

    // 3. 默认模式：顶部正中央外置细横条悬浮抓手（悬停展开操作抽屉，带 300ms 移出容差）
    const pillZone = document.createElement('div');
    pillZone.className = 'omni-float-pill-zone';
    pillZone.title = t('pillDragTip');
    handleCleanups.push(attachHoverTolerance(pillZone, 300));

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
          sourceMod: p.sourceMod || '',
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
          sourceMod: '',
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
    const chips = panelStripEl.querySelectorAll('[data-chip-id]');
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

    const mainBtn = targetChip.classList.contains('omni-group-seg')
      ? targetChip
      : targetChip.querySelector('.omni-chip-main');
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

  function syncPanelStripScrollHints() {
    if (!panelStripWrapEl || !panelStripEl) return;
    const maxScroll = Math.max(0, panelStripEl.scrollWidth - panelStripEl.clientWidth);
    const cur = panelStripEl.scrollLeft;
    panelStripWrapEl.classList.toggle('has-scroll-left', cur > 2);
    panelStripWrapEl.classList.toggle('has-scroll-right', maxScroll - cur > 2);
  }

  function positionPanelsDrawer() {
    if (!panelsDrawerPopover || !btnPanelsDrawer) return;
    const headerRect = headerEl ? headerEl.getBoundingClientRect() : null;
    const btnRect = btnPanelsDrawer.getBoundingClientRect();
    const top = headerRect ? Math.round(headerRect.bottom + 6) : Math.round(btnRect.bottom + 6);
    const popW = panelsDrawerPopover.offsetWidth || 316;
    const maxLeft = Math.max(10, window.innerWidth - popW - 10);
    const left = Math.max(10, Math.min(Math.round(btnRect.left), maxLeft));
    panelsDrawerPopover.style.top = top + 'px';
    panelsDrawerPopover.style.left = left + 'px';
    panelsDrawerPopover.style.right = 'auto';
  }

  function closePanelsDrawer() {
    if (!panelsDrawerPopover) return;
    panelsDrawerPopover.classList.remove('open');
    if (btnPanelsDrawer) {
      btnPanelsDrawer.classList.remove('is-open');
      btnPanelsDrawer.setAttribute('aria-expanded', 'false');
    }
  }

  function openPanelsDrawer() {
    if (!panelsDrawerPopover) return;
    closeContextMenu();
    closeUiSettingsPopover();
    closePaneSettingsPopover();
    renderPanelsDrawer();
    panelsDrawerPopover.classList.add('open');
    if (btnPanelsDrawer) {
      btnPanelsDrawer.classList.add('is-open');
      btnPanelsDrawer.setAttribute('aria-expanded', 'true');
    }
    positionPanelsDrawer();
  }

  function togglePanelsDrawer() {
    if (!panelsDrawerPopover) return;
    if (panelsDrawerPopover.classList.contains('open')) {
      closePanelsDrawer();
    } else {
      openPanelsDrawer();
    }
  }

  function getPanelLiveState(item, topFrame) {
    const livePane = panesMap.get(item.id);
    const liveFrame = livePane && livePane.frameId ? framesMap.get(livePane.frameId) : null;
    const isOpen = Boolean(livePane && liveFrame);
    const isMinimized = Boolean(isOpen && liveFrame.minimized);
    const isVisibleInTree = Boolean(
      isOpen && !isMinimized && (!DockTree || DockTree.isPanelVisibleInTree(liveFrame.tree, item.id))
    );
    const isFocused = Boolean(isVisibleInTree && topFrame === liveFrame);
    return {
      isOpen: isOpen,
      isMinimized: isMinimized,
      isFocused: isFocused
    };
  }

  function focusGroupItems(items) {
    if (!Array.isArray(items) || items.length === 0) return;
    const touchedFrames = new Set();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const pane = panesMap.get(it.id);
      if (pane && pane.frameId) {
        if (!touchedFrames.has(pane.frameId)) {
          touchedFrames.add(pane.frameId);
          openOrFocusPanel(it);
        }
      } else {
        openOrFocusPanel(it);
      }
    }
  }

  function createDrawerItemEl(item, displayLabel, isStandalone, topFrame) {
    const st = getPanelLiveState(item, topFrame);
    const row = document.createElement('div');
    row.className =
      'panels-drawer-item' +
      (isStandalone ? ' is-standalone' : '') +
      (st.isOpen ? ' is-open' : '') +
      (st.isFocused ? ' is-focused' : '') +
      (st.isMinimized ? ' is-minimized' : '');

    row.addEventListener('contextmenu', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      openContextMenuForItem(ev.clientX, ev.clientY, item, 'chip');
    });

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'panels-drawer-item-main';
    btn.title = st.isMinimized
      ? t('chipRestoreMinimized') + item.title
      : (st.isOpen ? t('chipFocusOpen') : t('chipOpenNew')) +
        item.title +
        ' (' +
        item.url +
        ')';

    if (isStandalone) {
      const dot = document.createElement('span');
      dot.className = 'panels-drawer-item-dot';
      btn.appendChild(dot);
    }

    const lbl = document.createElement('span');
    lbl.className = 'panels-drawer-item-label';
    lbl.textContent = displayLabel || item.title;
    btn.appendChild(lbl);

    if (item.isCustom) {
      const badge = document.createElement('span');
      badge.className = 'omni-chip-badge';
      badge.textContent = t('customBadge');
      btn.appendChild(badge);
    }

    btn.addEventListener('click', function () {
      openOrFocusPanel(item);
      closePanelsDrawer();
    });

    row.appendChild(btn);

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
      row.appendChild(removeBtn);
    }

    return row;
  }

  function renderPanelsDrawer() {
    if (!panelsDrawerBody) return;
    panelsDrawerBody.innerHTML = '';

    const catalog = getAllCatalogPanels();
    if (catalog.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'panels-drawer-empty';
      empty.textContent = t('emptyPanelsHint');
      panelsDrawerBody.appendChild(empty);
      return;
    }

    const topFrame = getTopmostVisibleFrame();
    const sections = Taskbar.buildDrawerSections(catalog);

    sections.registered.forEach(function (entry) {
      if (entry.kind === 'group') {
        const memberStates = entry.items.map(function (member) {
          return getPanelLiveState(member, topFrame);
        });
        const anyOpen = memberStates.some(function (s) {
          return s.isOpen;
        });
        const anyFocused = memberStates.some(function (s) {
          return s.isFocused;
        });
        const onlyMinimized =
          anyOpen &&
          !anyFocused &&
          memberStates.every(function (s) {
            return !s.isOpen || s.isMinimized;
          });

        const groupBox = document.createElement('div');
        groupBox.className =
          'panels-drawer-group' +
          (anyOpen ? ' is-open' : '') +
          (anyFocused ? ' is-focused' : '') +
          (onlyMinimized ? ' is-minimized' : '');

        const headBtn = document.createElement('button');
        headBtn.type = 'button';
        headBtn.className = 'panels-drawer-group-title';
        headBtn.title = t('groupFocusTip') + entry.label;

        const groupDot = document.createElement('span');
        groupDot.className = 'panels-drawer-item-dot';
        headBtn.appendChild(groupDot);

        const groupLbl = document.createElement('span');
        groupLbl.textContent = entry.label;
        headBtn.appendChild(groupLbl);

        headBtn.addEventListener('click', function () {
          focusGroupItems(entry.items);
          closePanelsDrawer();
        });
        groupBox.appendChild(headBtn);

        const scrollWrap = document.createElement('div');
        scrollWrap.className = 'panels-drawer-group-scroll-wrap';

        const list = document.createElement('div');
        list.className = 'panels-drawer-group-list';
        entry.items.forEach(function (member) {
          list.appendChild(createDrawerItemEl(member, member.shortTitle, false, topFrame));
        });

        const syncRowScroll = function () {
          const maxScroll = Math.max(0, list.scrollWidth - list.clientWidth);
          const cur = list.scrollLeft;
          scrollWrap.classList.toggle('has-scroll-left', cur > 2);
          scrollWrap.classList.toggle('has-scroll-right', maxScroll - cur > 2);
        };

        list.addEventListener(
          'wheel',
          function (ev) {
            if (list.scrollWidth <= list.clientWidth) return;
            const delta = Math.abs(ev.deltaY) >= Math.abs(ev.deltaX) ? ev.deltaY : ev.deltaX;
            if (!delta) return;
            ev.preventDefault();
            ev.stopPropagation();
            list.scrollLeft += delta;
            syncRowScroll();
          },
          { passive: false }
        );
        list.addEventListener('scroll', syncRowScroll, { passive: true });

        scrollWrap.appendChild(list);
        groupBox.appendChild(scrollWrap);
        panelsDrawerBody.appendChild(groupBox);
        window.requestAnimationFrame(syncRowScroll);
      } else {
        panelsDrawerBody.appendChild(createDrawerItemEl(entry.item, entry.item.title, true, topFrame));
      }
    });

    if (sections.custom.length > 0) {
      const secLbl = document.createElement('div');
      secLbl.className = 'panels-drawer-section-label';
      secLbl.textContent = t('panelsDrawerCustomSection');
      panelsDrawerBody.appendChild(secLbl);

      sections.custom.forEach(function (item) {
        panelsDrawerBody.appendChild(createDrawerItemEl(item, item.title, true, topFrame));
      });
    }
  }

  function clearTaskbarDropIndicators() {
    if (!panelStripEl) return;
    panelStripEl
      .querySelectorAll('.is-reordering, .is-drop-before, .is-drop-after')
      .forEach(function (el) {
        el.classList.remove('is-reordering', 'is-drop-before', 'is-drop-after');
      });
  }

  function startTaskbarReorderDrag(ev, dragSpec, entries) {
    if (!panelStripEl || !dragSpec || ev.button !== 0) return;
    const startX = ev.clientX;
    const startY = ev.clientY;
    const DRAG_THRESHOLD_PX = 6;
    let active = false;
    let dropPlan = null;

    function resolveDropAt(clientX, clientY) {
      // 1) If dragging a segment inside a group, check sibling segments first
      if (dragSpec.kind === 'segment') {
        const segEls = panelStripEl.querySelectorAll(
          '.omni-group-seg[data-group-key="' + CSS.escape(dragSpec.groupKey) + '"]'
        );
        for (let i = 0; i < segEls.length; i++) {
          const seg = segEls[i];
          const rect = seg.getBoundingClientRect();
          if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top - 12 && clientY <= rect.bottom + 12) {
            const targetId = seg.dataset.chipId || '';
            if (targetId && targetId !== dragSpec.panelId) {
              const placeAfter = clientX > rect.left + rect.width * 0.5;
              return {
                mode: 'segment',
                el: seg,
                targetId: targetId,
                placeAfter: placeAfter
              };
            }
            return null;
          }
        }
      }

      // 2) Top-level entry reorder across #panel-strip children
      const children = panelStripEl.children;
      let best = null;
      let bestDist = Infinity;
      for (let i = 0; i < children.length; i++) {
        const child = children[i];
        const targetKey = child.dataset ? child.dataset.entryKey : '';
        if (!targetKey || targetKey === dragSpec.entryKey) continue;
        const rect = child.getBoundingClientRect();
        const midX = rect.left + rect.width * 0.5;
        const dist = Math.abs(clientX - midX);
        if (dist < bestDist) {
          bestDist = dist;
          best = {
            mode: 'entry',
            el: child,
            targetKey: targetKey,
            placeAfter: clientX > midX
          };
        }
      }
      return best;
    }

    function onPointerMove(moveEv) {
      const dx = moveEv.clientX - startX;
      const dy = moveEv.clientY - startY;
      if (!active) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
        active = true;
        closeContextMenu();
        beginGlobalDragShield('taskbar-reorder', 'grabbing');
        if (dragSpec.sourceEl) {
          dragSpec.sourceEl.classList.add('is-reordering');
        }
      }

      // Auto-scroll horizontally when dragging near #panel-strip edges
      const stripRect = panelStripEl.getBoundingClientRect();
      if (panelStripEl.scrollWidth > panelStripEl.clientWidth) {
        if (moveEv.clientX < stripRect.left + 26) {
          panelStripEl.scrollLeft -= 10;
          syncPanelStripScrollHints();
        } else if (moveEv.clientX > stripRect.right - 26) {
          panelStripEl.scrollLeft += 10;
          syncPanelStripScrollHints();
        }
      }

      clearTaskbarDropIndicators();
      if (dragSpec.sourceEl) {
        dragSpec.sourceEl.classList.add('is-reordering');
      }
      dropPlan = resolveDropAt(moveEv.clientX, moveEv.clientY);
      if (dropPlan && dropPlan.el) {
        dropPlan.el.classList.add(dropPlan.placeAfter ? 'is-drop-after' : 'is-drop-before');
      }
    }

    function cleanup() {
      window.removeEventListener('pointermove', onPointerMove, true);
      window.removeEventListener('pointerup', onPointerUp, true);
      window.removeEventListener('pointercancel', onPointerCancel, true);
      clearTaskbarDropIndicators();
      if (active) {
        endGlobalDragShield('taskbar-reorder');
      }
    }

    function onPointerUp() {
      const didDrag = active;
      const plan = dropPlan;
      cleanup();
      if (!didDrag) return;
      taskbarOrderState.suppressClickUntil = performance.now() + 260;
      if (!plan) return;

      let nextVisibleIds = null;
      if (plan.mode === 'segment') {
        nextVisibleIds = Taskbar.reorderGroupMembers(
          entries,
          dragSpec.groupKey,
          dragSpec.panelId,
          plan.targetId,
          plan.placeAfter
        );
      } else if (plan.mode === 'entry') {
        nextVisibleIds = Taskbar.reorderEntries(
          entries,
          dragSpec.entryKey,
          plan.targetKey,
          plan.placeAfter
        );
      }

      if (nextVisibleIds) {
        taskbarOrderState.order = Taskbar.mergeOrderWithVisible(
          taskbarOrderState.order,
          nextVisibleIds
        );
        Taskbar.saveTaskbarOrder(taskbarOrderState.order);
        renderToolbarStrip();
      }
    }

    function onPointerCancel() {
      cleanup();
    }

    window.addEventListener('pointermove', onPointerMove, true);
    window.addEventListener('pointerup', onPointerUp, true);
    window.addEventListener('pointercancel', onPointerCancel, true);
  }

  function renderToolbarStrip() {
    if (!panelStripEl) return;
    panelStripEl.innerHTML = '';

    const catalog = getAllCatalogPanels();
    const topFrame = getTopmostVisibleFrame();
    const openItems = [];

    catalog.forEach(function (item) {
      const st = getPanelLiveState(item, topFrame);
      if (st.isOpen) {
        openItems.push(Object.assign({}, item, st));
      }
    });

    const orderedOpenItems = Taskbar.applyPanelOrder(openItems, taskbarOrderState.order);
    const entries = Taskbar.buildTaskbarEntries(orderedOpenItems);

    entries.forEach(function (entry) {
      const entryKey = Taskbar.getEntryKey(entry);
      if (entry.kind === 'group') {
        const groupEl = document.createElement('div');
        groupEl.dataset.entryKey = entryKey;
        groupEl.dataset.groupKey = entry.groupKey;
        const anyFocused = entry.items.some(function (m) {
          return m.isFocused;
        });
        groupEl.className =
          'omni-panel-group' + (anyFocused ? ' is-group-focused' : '');

        const prefixBtn = document.createElement('button');
        prefixBtn.type = 'button';
        prefixBtn.className = 'omni-group-prefix';
        prefixBtn.textContent = entry.label;
        prefixBtn.title = t('groupFocusTip') + entry.label;
        prefixBtn.addEventListener('pointerdown', function (ev) {
          startTaskbarReorderDrag(
            ev,
            { kind: 'entry', entryKey: entryKey, groupKey: entry.groupKey, sourceEl: groupEl },
            entries
          );
        });
        prefixBtn.addEventListener('click', function () {
          if (performance.now() < taskbarOrderState.suppressClickUntil) return;
          focusGroupItems(entry.items);
        });
        groupEl.appendChild(prefixBtn);

        entry.items.forEach(function (member) {
          const segBtn = document.createElement('button');
          segBtn.type = 'button';
          segBtn.dataset.chipId = member.id;
          segBtn.dataset.groupKey = entry.groupKey;
          segBtn.className =
            'omni-group-seg' +
            (member.isOpen ? ' is-open' : '') +
            (member.isFocused ? ' is-focused' : '') +
            (member.isMinimized ? ' is-minimized' : '');
          segBtn.textContent = member.shortTitle;
          segBtn.title = member.isMinimized
            ? t('chipRestoreMinimized') + member.title
            : t('chipFocusOpen') + member.title + ' (' + member.url + ')';

          segBtn.addEventListener('pointerdown', function (ev) {
            startTaskbarReorderDrag(
              ev,
              {
                kind: 'segment',
                entryKey: entryKey,
                groupKey: entry.groupKey,
                panelId: member.id,
                sourceEl: segBtn
              },
              entries
            );
          });

          segBtn.addEventListener('contextmenu', function (ev) {
            ev.preventDefault();
            ev.stopPropagation();
            openContextMenuForItem(ev.clientX, ev.clientY, member, 'chip');
          });

          segBtn.addEventListener('click', function () {
            if (performance.now() < taskbarOrderState.suppressClickUntil) return;
            const now = performance.now();
            if (lastChipClickId === member.id && now - lastChipClickTime < 340) {
              lastChipClickId = null;
              lastChipClickTime = 0;
              startInlineChipRename(member.id);
              return;
            }
            lastChipClickId = member.id;
            lastChipClickTime = now;
            openOrFocusPanel(member);
          });

          groupEl.appendChild(segBtn);
        });

        panelStripEl.appendChild(groupEl);
        return;
      }

      const item = entry.item;
      const chip = document.createElement('div');
      chip.dataset.chipId = item.id;
      chip.dataset.entryKey = entryKey;
      chip.className =
        'omni-panel-chip' +
        (item.isOpen ? ' is-open' : '') +
        (item.isFocused ? ' is-focused' : '') +
        (item.isMinimized ? ' is-minimized' : '');

      chip.addEventListener('contextmenu', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        openContextMenuForItem(ev.clientX, ev.clientY, item, 'chip');
      });

      const mainBtn = document.createElement('button');
      mainBtn.type = 'button';
      mainBtn.className = 'omni-chip-main';
      mainBtn.title = item.isMinimized
        ? t('chipRestoreMinimized') + item.title
        : t('chipFocusOpen') + item.title + ' (' + item.url + ')';

      mainBtn.addEventListener('pointerdown', function (ev) {
        startTaskbarReorderDrag(
          ev,
          { kind: 'entry', entryKey: entryKey, panelId: item.id, sourceEl: chip },
          entries
        );
      });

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
        if (performance.now() < taskbarOrderState.suppressClickUntil) return;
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
      panelStripEl.appendChild(chip);
    });

    syncPanelStripScrollHints();
    if (panelsDrawerPopover && panelsDrawerPopover.classList.contains('open')) {
      renderPanelsDrawer();
    }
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
          sourceMod: typeof raw.sourceMod === 'string' ? raw.sourceMod.trim() : '',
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
     JSON 持久化（纯 schema 序列化与迁移逻辑已抽至 omni-persistence.js）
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
      const snapshot = Persistence.buildWorkspaceSnapshot({
        schemaVersion: SCHEMA_VERSION,
        showSlimTitlebar: showSlimTitlebar,
        layoutLocked: layoutLocked,
        titleOverrides: titleOverrides,
        customPanels: customPanels,
        panesMap: panesMap,
        frameStack: frameStack,
        dockTree: DockTree
      });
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

      if (parsed.version === 1 || parsed.version === 2 || parsed.version === 3) {
        titleOverrides = Persistence.parseSavedTitleOverrides(parsed.titleOverrides);
        customPanels = Persistence.parseSavedCustomPanels(
          parsed.customPanels,
          normalizeAndValidateUrl,
          inferTitleFromUrl
        );
        showSlimTitlebar = Boolean(parsed.showSlimTitlebar);
        applyChromeModeUI();

        const v3Windows = Persistence.planV3FloatingRestore(parsed, {
          normalizeUrl: normalizeAndValidateUrl,
          computeDefaultFloatingBox: computeDefaultFloatingBox
        });
        if (v3Windows.length > 0) {
          v3Windows.forEach(function (spec) {
            createSinglePaneWindow(spec);
          });
          syncDockBackButtonsAllFrames();
          syncStackOrderAndFocus();
          return 'migrated-v3-with-windows';
        }
        return 'migrated-legacy';
      }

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
      taskbarOrderState.order = [];
      Taskbar.clearTaskbarOrder();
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
    const plan = Persistence.planV4SnapshotRestore(parsed, {
      normalizeUrl: normalizeAndValidateUrl,
      inferTitle: inferTitleFromUrl,
      hasFetchedPanelCatalog: hasFetchedPanelCatalog,
      getRegisteredPanelById: getRegisteredPanelById
    });
    showSlimTitlebar = plan.showSlimTitlebar;
    layoutLocked = plan.layoutLocked;
    applyChromeModeUI();
    applyLayoutLockUI();
    titleOverrides = plan.titleOverrides;
    customPanels = plan.customPanels;
    plan.windows.forEach(function (spec) {
      createSinglePaneWindow(spec);
    });
    syncDockBackButtonsAllFrames();
    syncStackOrderAndFocus();
    return plan.prunedStale;
  }

  function restoreFromV5Snapshot(parsed) {
    const plan = Persistence.planV5SnapshotRestore(parsed, {
      dockTree: DockTree,
      normalizeUrl: normalizeAndValidateUrl,
      inferTitle: inferTitleFromUrl,
      hasFetchedPanelCatalog: hasFetchedPanelCatalog,
      getRegisteredPanelById: getRegisteredPanelById
    });
    showSlimTitlebar = plan.showSlimTitlebar;
    layoutLocked = plan.layoutLocked;
    applyChromeModeUI();
    applyLayoutLockUI();
    titleOverrides = plan.titleOverrides;
    customPanels = plan.customPanels;
    plan.frames.forEach(function (frameSpec) {
      frameSpec.pendingPanes.forEach(function (spec) {
        createPaneRecord(spec);
      });
      const frame = createFrameRecord({
        tree: frameSpec.tree,
        box: frameSpec.box,
        freeBox: frameSpec.freeBox,
        snapZone: frameSpec.snapZone,
        maximized: frameSpec.maximized,
        minimized: frameSpec.minimized
      });
      rebuildFrameDom(frame);
    });
    syncDockBackButtonsAllFrames();
    syncStackOrderAndFocus();
    return plan.prunedStale;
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
      taskbarOrderState.order = [];
      Taskbar.clearTaskbarOrder();
      showSlimTitlebar = false;
      layoutLocked = false;
      applyChromeModeUI();
      applyLayoutLockUI();
      floatCascadeIndex = 0;
      busCtrl.clearChildSubs();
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
    const curTheme = themeCtrl.getCurrentThemeId();
    if (curTheme && themeCtrl.hasTheme(curTheme)) {
      targetUrl.searchParams.set('theme', curTheme);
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

    if (btnPanelsDrawer) {
      btnPanelsDrawer.addEventListener('click', function (ev) {
        ev.stopPropagation();
        togglePanelsDrawer();
      });
    }

    if (panelStripEl) {
      panelStripEl.addEventListener(
        'wheel',
        function (ev) {
          if (panelStripEl.scrollWidth <= panelStripEl.clientWidth) return;
          const delta = Math.abs(ev.deltaY) >= Math.abs(ev.deltaX) ? ev.deltaY : ev.deltaX;
          if (!delta) return;
          ev.preventDefault();
          panelStripEl.scrollLeft += delta;
          syncPanelStripScrollHints();
        },
        { passive: false }
      );
      panelStripEl.addEventListener('scroll', syncPanelStripScrollHints, { passive: true });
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

    themeCtrl.bindEvents();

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

    if (btnResetUiPrefs) {
      btnResetUiPrefs.addEventListener('click', function () {
        showSlimTitlebar = false;
        applyChromeModeUI();
        themeCtrl.resetToDefault();
        scheduleSaveWorkspace();
        showToast(t('resetUiPrefsDoneToast'));
      });
    }

    btnAddCustom.addEventListener('click', function () {
      closePanelsDrawer();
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

    btnResetLayout.addEventListener('click', function () {
      closeUiSettingsPopover();
      openResetModal();
    });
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
          panelsDrawerPopover &&
          panelsDrawerPopover.classList.contains('open') &&
          !panelsDrawerPopover.contains(ev.target) &&
          !(btnPanelsDrawer && btnPanelsDrawer.contains(ev.target))
        ) {
          closePanelsDrawer();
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
          !themeCtrl.isEventInsidePaneAnchor(ev.target)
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
        panelsDrawerPopover &&
        panelsDrawerPopover.classList.contains('open') &&
        !panelsDrawerPopover.contains(ev.target)
      ) {
        closePanelsDrawer();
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
        } else if (panelsDrawerPopover && panelsDrawerPopover.classList.contains('open')) {
          closePanelsDrawer();
        } else if (uiSettingsPopover && uiSettingsPopover.classList.contains('open')) {
          closeUiSettingsPopover();
        } else if (modalCustom && !modalCustom.hidden) {
          closeCustomModal();
        } else if (modalReset && !modalReset.hidden) {
          closeResetModal();
        }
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
        busCtrl.handleChildSubscribeMessage(ev.source, msg.topic);
      }
    });

    // 兜底监听：当某个尚未加载完的 iframe 获得浏览器焦点时，自动将其窗口提至顶层
    window.addEventListener('blur', function () {
      closeContextMenu();
      closePanelsDrawer();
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
      if (panelsDrawerPopover && panelsDrawerPopover.classList.contains('open')) {
        positionPanelsDrawer();
      }
      syncPanelStripScrollHints();
      handleViewportResize();
    });

    if (headerEl && typeof ResizeObserver === 'function') {
      const headerObserver = new ResizeObserver(function () {
        if (uiSettingsPopover && uiSettingsPopover.classList.contains('open')) {
          positionUiSettingsPopover();
        }
        if (panelsDrawerPopover && panelsDrawerPopover.classList.contains('open')) {
          positionPanelsDrawer();
        }
        syncPanelStripScrollHints();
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
     v1.2.0: 多工作区预设、全局健康灯与统一事件总线中继
     ========================================================================== */
  function defaultProfileName(idx) {
    return t('profileDefault' + idx);
  }

  function loadProfilesStore() {
    let rawProfiles = null;
    let rawWorkspace = null;
    try {
      rawProfiles = window.localStorage.getItem(PROFILES_KEY);
      rawWorkspace = window.localStorage.getItem(STORAGE_KEY);
    } catch (_) {}
    const loaded = Persistence.parseProfilesStoreJson(
      rawProfiles,
      rawWorkspace,
      PROFILE_SLOT_COUNT,
      defaultProfileName
    );
    activeProfileSlot = loaded.activeSlot;
    profileSlots = loaded.slots;
    if (loaded.initialized) {
      saveProfilesStore();
    }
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
      busCtrl.clearChildSubs();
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
    const payload = Persistence.buildExportedProfilePayload({
      version: SCHEMA_VERSION,
      name: profileSlots && profileSlots[activeProfileSlot] ? profileSlots[activeProfileSlot].name : 'Preset',
      theme: themeCtrl.getCurrentThemeId(),
      workspace: profileSlots && profileSlots[activeProfileSlot] ? profileSlots[activeProfileSlot].workspaceSnapshot : null
    });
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
        const imported = Persistence.parseImportedProfileJson(reader.result);
        if (profileSlots && profileSlots[activeProfileSlot] && imported.name) {
          profileSlots[activeProfileSlot].name = imported.name;
        }
        applyWorkspaceSnapshotObject(imported.workspace);
        if (imported.theme) {
          applyTheme(imported.theme, true, false);
        }
        renderProfileSlotsUI();
        saveProfilesStore();
        showToast(t('importProfileOkToast'));
      } catch (err) {
        console.warn('[OmniScreen] 导入工作区预设失败:', err);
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
