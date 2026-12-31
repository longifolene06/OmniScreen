/**
 * OmniScreen — 中 / 英自适应国际化词典 (根据浏览器语言或 ?lang=en|zh 自动匹配)
 * Exposes window.OmniI18n.
 */
(function () {
  'use strict';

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
      winCustomizeTip: '自定义',
      paneRenamePlaceholder: '窗口名称',
      paneEditUrlBtn: '编辑 URL…',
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
      winCustomizeTip: 'Customize',
      paneRenamePlaceholder: 'Window title',
      paneEditUrlBtn: 'Edit URL...',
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

  window.OmniI18n = {
    t: t,
    locale: ACTIVE_LOCALE,
    isCoarsePointerDevice: isCoarsePointerDevice,
    applyStaticDomTranslations: applyStaticDomTranslations
  };
})();
