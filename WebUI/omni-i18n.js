/**
 * OmniScreen — 国际化运行时模块
 * 优先消费后端从 RimWorld 原生 Keyed 词典注入的 window.__OMNI_I18N__，
 * 离线 / 无注入 / 缺失键时自动回退至内置兜底词典。
 * Exposes window.OmniI18n.
 */
(function () {
  'use strict';

  const FALLBACK_I18N = {
    zh: {
      brandTip: 'OmniScreen 工作台',
      loadingPanels: '正在加载面板...',
      refreshRegistryTip: '刷新面板列表',
      arrangeCascadeTip: '层叠窗口',
      arrangeVerticalTip: '上下平铺',
      arrangeHorizontalTip: '左右平铺',
      chromeOnTip: '隐藏窗口顶栏',
      chromeOffTip: '显示窗口顶栏',
      chromeOnToast: '已显示窗口顶栏',
      chromeOffToast: '已隐藏窗口顶栏',
      addCustomBtn: '自定义页面',
      addCustomTip: '添加自定义页面',
      resetLayoutBtn: '重置布局',
      resetLayoutTip: '重置为默认布局',
      settingsBtn: '设置',
      settingsBtnTip: '外观、配色与预设',
      uiSettingsTitle: '界面显示调节',
      resetUiPrefsBtn: '恢复游戏默认',
      chromeCardFramelessTip: '无顶栏（顶部抓手）',
      chromeCardTitlebarTip: '常驻窗口顶栏',
      theme_rimworld: 'RimWorld 配色',
      theme_discord: 'Discord 配色',
      theme_monolyn: '莫诺林',
      theme_cyberpunk: '赛博朋克',
      theme_ratkin: '鼠族暖焙',
      theme_milira: '米莉拉圣殿',
      theme_kurin: '魅狐朱漆',
      syncChildThemeLabel: '同步子面板配色',
      syncChildThemeTip: '将全局配色同步到子面板',
      resetUiPrefsDoneToast: '已恢复默认外观',
      healthConnectingTip: '正在连接游戏...',
      healthConnectedTip: '已连接 · {0}（点击刷新）',
      healthDisconnectedTip: '连接断开，点击重连',
      lockLayoutOffTip: '锁定布局',
      lockLayoutOnTip: '已锁定，点击解锁',
      lockLayoutOnToast: '已锁定布局',
      lockLayoutOffToast: '已解锁布局',
      ctxStyleInjectOn: '注入主题样式 ✓',
      ctxStyleInjectOff: '注入主题样式',
      ctxStyleInjectHint: '关闭后保留画布/小地图原貌',
      profileDefault0: '日常',
      profileDefault1: '战斗',
      profileDefault2: '副屏',
      profileSwitchedToast: '已切换到预设：{0}',
      profileRenamePrompt: '重命名工作区预设：',
      exportProfileBtn: '导出',
      exportProfileTip: '导出当前预设',
      importProfileBtn: '导入',
      importProfileTip: '导入预设文件',
      importProfileOkToast: '已导入工作区预设',
      importProfileErrToast: '导入失败：预设文件无效',
      popoutBtn: '独立小窗 ↗',
      popoutBtnTip: '在独立小窗中打开',
      customModalTitle: '添加自定义窗口',
      editCustomModalTitle: '编辑自定义窗口',
      customNameLabel: '窗口名称',
      customNamePlaceholder: '留空则自动生成',
      customUrlLabel: '页面 URL',
      customUrlPlaceholder: '相对路径或 http(s):// 地址',
      cancelBtn: '取消',
      addAndOpenBtn: '添加并打开',
      saveChangesBtn: '保存修改',
      resetModalTitle: '重置工作台布局',
      resetModalDesc: '将清除当前窗口布局和自定义页面，恢复默认设置。',
      confirmResetBtn: '确认重置',
      errInvalidUrl: '请输入有效的页面 URL。',
      errEmptyUrl: '页面 URL 不能为空。',
      errBlockedScheme: '不支持此类型的链接地址。',
      defaultCustomTitle: '自定义窗口',
      noWindowsToArrange: '当前没有打开的窗口可排布',
      pillDragTip: '拖动移动 · 双击最大化',
      winReloadTip: '刷新',
      winCustomizeTip: '自定义',
      paneRenamePlaceholder: '窗口名称',
      paneEditUrlBtn: '编辑 URL…',
      winSettingsTip: '自定义',
      paneFollowGlobalLabel: '跟随全局',
      paneFollowGlobalTip: '跟随全局配色，取消可单独设置',
      paneThemeAppliedToast: '已为「{0}」应用独立配色',
      paneThemeResetToast: '「{0}」已恢复跟随全局配色',
      ctxPaneSettings: '独立配色与外观...',
      winExternalTip: '在新标签页打开',
      winMinimizeTip: '最小化',
      winMaximizeTip: '最大化',
      winRestoreTip: '还原',
      winCloseTip: '关闭',
      wmTitle: 'OmniScreen 多窗口工作台',
      wmSubtitle:
        '点击按钮打开面板。拖动顶部抓手或空白处移动窗口（Alt+左键任意处可拖，Shift 仅叠放不合并），拖至边缘吸附，拖拽边框缩放。',
      wmSubtitleTouch:
        '点击按钮打开面板。拖动标题栏移动，拖至边缘吸附或拖到其他窗口拼合（原地停住可取消合并），拖拽四角缩放。',
      wmOpenPrefix: '打开 ',
      emptyPanelsHint: '暂无可用面板，可点击“自定义页面”添加',
      customBadge: '自定义',
      removeCustomTip: '移除',
      chipRestoreMinimized: '点击恢复：',
      chipFocusOpen: '点击置顶（右键更多）：',
      chipOpenNew: '点击打开（右键更多）：',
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
      paneDetachTip: '拖动或点击拆出窗口',
      detachGhostHint: '松开拆出窗口',
      paneDockBackTip: '归位到 {0}',
      paneCollapseTip: '折叠',
      paneExpandTip: '展开',
      ctxDetachPane: '拆出为独立窗口',
      ctxDockBack: '归位到 {0}',
      ctxDockRightWith: '右拼到 {0}',
      ctxMergeTabWith: '合并为标签页到 {0}',
      paneDockedToast: '已拼合窗口',
      paneDetachedToast: '已拆出为独立窗口',
      paneDockedBackToast: '已归位',
      renamedToast: '窗口名称已更新',
      syncedPanelsToast: '已同步注册面板列表（共 {0} 项）',
      fetchPanelsFailedToast: '获取面板列表失败，请确认游戏正在运行',
      corruptedFallbackToast: '布局数据异常，已重置为默认工作台',
      resetDoneToast: '已重置布局',
      popupBlockedToast: '弹窗被拦截，请在浏览器中允许弹出窗口',
      dormantTitle: '已在独立小窗中打开',
      dormantSubtitle: '当前标签页已自动休眠，可直接关闭。',
      dormantResumeBtn: '在此页恢复工作台',
      panelsDrawerBtn: '面板',
      panelsDrawerTip: '打开面板与自定义页面',
      panelsDrawerTitle: '面板与自定义页面',
      panelsDrawerCustomSection: '自定义页面',
      groupFocusTip: '点击置顶整组窗口：'
    },
    en: {
      brandTip: 'OmniScreen Workspace',
      loadingPanels: 'Loading panels...',
      refreshRegistryTip: 'Refresh panel list',
      arrangeCascadeTip: 'Cascade windows',
      arrangeVerticalTip: 'Tile vertically',
      arrangeHorizontalTip: 'Tile horizontally',
      chromeOnTip: 'Hide window titlebars',
      chromeOffTip: 'Show window titlebars',
      chromeOnToast: 'Window titlebars shown',
      chromeOffToast: 'Window titlebars hidden',
      addCustomBtn: 'Custom Page',
      addCustomTip: 'Add a custom page',
      resetLayoutBtn: 'Reset Layout',
      resetLayoutTip: 'Reset to default layout',
      settingsBtn: 'Settings',
      settingsBtnTip: 'Appearance, themes & presets',
      uiSettingsTitle: 'Display Settings',
      resetUiPrefsBtn: 'Reset to Default',
      chromeCardFramelessTip: 'Frameless (top handle)',
      chromeCardTitlebarTip: 'Window titlebar',
      theme_rimworld: 'RimWorld Palette',
      theme_discord: 'Discord Palette',
      theme_monolyn: 'Monolyn',
      theme_cyberpunk: 'Cyberpunk HUD',
      theme_ratkin: 'Ratkin Hearth',
      theme_milira: 'Milira Sanctuary',
      theme_kurin: 'Kurin Lacquer',
      syncChildThemeLabel: 'Sync panel themes',
      syncChildThemeTip: 'Sync global theme to embedded panels',
      resetUiPrefsDoneToast: 'Restored default appearance',
      healthConnectingTip: 'Connecting to game...',
      healthConnectedTip: 'Connected · {0} (click to refresh)',
      healthDisconnectedTip: 'Disconnected — click to reconnect',
      lockLayoutOffTip: 'Lock layout',
      lockLayoutOnTip: 'Locked — click to unlock',
      lockLayoutOnToast: 'Layout locked',
      lockLayoutOffToast: 'Layout unlocked',
      ctxStyleInjectOn: 'Inject Theme CSS ✓',
      ctxStyleInjectOff: 'Inject Theme CSS',
      ctxStyleInjectHint: 'Disable to keep original canvas/minimap style',
      profileDefault0: 'Daily',
      profileDefault1: 'Combat',
      profileDefault2: 'Side',
      profileSwitchedToast: 'Switched to preset: {0}',
      profileRenamePrompt: 'Rename workspace preset:',
      exportProfileBtn: 'Export',
      exportProfileTip: 'Export current preset',
      importProfileBtn: 'Import',
      importProfileTip: 'Import preset file',
      importProfileOkToast: 'Workspace preset imported',
      importProfileErrToast: 'Import failed: invalid preset file',
      popoutBtn: 'Popout ↗',
      popoutBtnTip: 'Open in a popup window',
      customModalTitle: 'Add Custom Window',
      editCustomModalTitle: 'Edit Custom Window',
      customNameLabel: 'Window Title',
      customNamePlaceholder: 'Leave blank to auto-name',
      customUrlLabel: 'Page URL',
      customUrlPlaceholder: 'Relative path or http(s):// URL',
      cancelBtn: 'Cancel',
      addAndOpenBtn: 'Add & Open',
      saveChangesBtn: 'Save Changes',
      resetModalTitle: 'Reset Workspace Layout',
      resetModalDesc: 'Clears current window layout and custom pages, restoring defaults.',
      confirmResetBtn: 'Confirm Reset',
      errInvalidUrl: 'Please enter a valid page URL.',
      errEmptyUrl: 'Page URL cannot be empty.',
      errBlockedScheme: 'This URL type is not supported.',
      defaultCustomTitle: 'Custom Window',
      noWindowsToArrange: 'No open windows to arrange',
      pillDragTip: 'Drag to move · Double-click to maximize',
      winReloadTip: 'Reload',
      winCustomizeTip: 'Customize',
      paneRenamePlaceholder: 'Window title',
      paneEditUrlBtn: 'Edit URL...',
      winSettingsTip: 'Customize',
      paneFollowGlobalLabel: 'Follow Global',
      paneFollowGlobalTip: 'Follow global theme, or uncheck to customize',
      paneThemeAppliedToast: 'Applied custom theme to "{0}"',
      paneThemeResetToast: '"{0}" now follows global theme',
      ctxPaneSettings: 'Window Theme & Appearance...',
      winExternalTip: 'Open in new tab',
      winMinimizeTip: 'Minimize',
      winMaximizeTip: 'Maximize',
      winRestoreTip: 'Restore',
      winCloseTip: 'Close',
      wmTitle: 'OmniScreen Workspace',
      wmSubtitle:
        'Click a button to open a panel. Drag the top handle or blank area to move (Alt+drag anywhere, hold Shift to float without docking), snap to screen edges, or drag borders to resize.',
      wmSubtitleTouch:
        'Tap a button to open a panel. Drag the titlebar to move, snap to edges or dock onto other windows (hold still to cancel), and drag corners to resize.',
      wmOpenPrefix: 'Open ',
      emptyPanelsHint: 'No panels found — click "Custom Page" to add one',
      customBadge: 'Custom',
      removeCustomTip: 'Remove',
      chipRestoreMinimized: 'Click to restore: ',
      chipFocusOpen: 'Click to focus (right-click for menu): ',
      chipOpenNew: 'Click to open (right-click for menu): ',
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
      paneDetachTip: 'Drag or click to detach',
      detachGhostHint: 'Release to detach',
      paneDockBackTip: 'Dock back into {0}',
      paneCollapseTip: 'Collapse',
      paneExpandTip: 'Expand',
      ctxDetachPane: 'Detach as Separate Window',
      ctxDockBack: 'Dock Back into {0}',
      ctxDockRightWith: 'Dock Right of {0}',
      ctxMergeTabWith: 'Merge as Tab into {0}',
      paneDockedToast: 'Windows docked',
      paneDetachedToast: 'Detached into separate window',
      paneDockedBackToast: 'Docked back',
      renamedToast: 'Window renamed',
      syncedPanelsToast: 'Synced panel registry ({0} panels)',
      fetchPanelsFailedToast: 'Failed to load panels — make sure the game is running',
      corruptedFallbackToast: 'Saved layout could not be loaded; reset to default',
      resetDoneToast: 'Layout reset',
      popupBlockedToast: 'Popup blocked — allow popups for this site',
      dormantTitle: 'Opened in Popup Window',
      dormantSubtitle: 'This tab is paused while the popup is open. You may safely close it.',
      dormantResumeBtn: 'Resume Here',
      panelsDrawerBtn: 'Panels',
      panelsDrawerTip: 'Open panels & custom pages',
      panelsDrawerTitle: 'Panels & Custom Pages',
      panelsDrawerCustomSection: 'Custom Pages',
      groupFocusTip: 'Click to focus group: '
    }
  };

  function resolveLocaleFromCode(code) {
    const norm = String(code || '').trim().replace(/_/g, '-').toLowerCase();
    if (!norm) return 'en';
    if (norm.startsWith('zh')) return 'zh';
    const dash = norm.indexOf('-');
    return dash > 0 ? norm.slice(0, dash) : norm;
  }

  function getExplicitLangParam() {
    try {
      const q = new URLSearchParams(window.location.search).get('lang');
      return q ? String(q).trim() : '';
    } catch (_) {
      return '';
    }
  }

  const EXPLICIT_LANG = getExplicitLangParam();

  function detectFallbackLocale() {
    if (EXPLICIT_LANG) {
      return resolveLocaleFromCode(EXPLICIT_LANG);
    }
    const navLang =
      (typeof navigator !== 'undefined' &&
        ((navigator.languages && navigator.languages[0]) || navigator.language)) ||
      'en';
    return String(navLang).toLowerCase().startsWith('zh') ? 'zh' : 'en';
  }

  function resolveChildUrl(rawUrl) {
    if (!EXPLICIT_LANG || typeof rawUrl !== 'string' || !rawUrl.trim()) {
      return rawUrl;
    }
    const trimmed = rawUrl.trim();
    try {
      const baseHref =
        window.location && typeof window.location.href === 'string' && window.location.href
          ? window.location.href
          : 'http://localhost/';
      const base = new URL(baseHref);
      const parsed = new URL(trimmed, base);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return rawUrl;
      }
      if (parsed.origin !== base.origin) {
        return rawUrl;
      }
      if (parsed.searchParams.has('lang')) {
        return rawUrl;
      }
      parsed.searchParams.set('lang', EXPLICIT_LANG);
      const isAbsolute = /^(?:https?:)?\/\//i.test(trimmed);
      return isAbsolute ? parsed.toString() : parsed.pathname + parsed.search + parsed.hash;
    } catch (err) {
      console.warn('[OmniScreen] resolveChildUrl failed:', rawUrl, err);
      return rawUrl;
    }
  }

  const INJECTED =
    window.__OMNI_I18N__ && typeof window.__OMNI_I18N__ === 'object'
      ? window.__OMNI_I18N__
      : null;
  const INJECTED_STRINGS =
    INJECTED && INJECTED.strings && typeof INJECTED.strings === 'object'
      ? INJECTED.strings
      : null;
  const INJECTED_LANG_CODE =
    INJECTED && typeof INJECTED.langCode === 'string' && INJECTED.langCode.trim()
      ? INJECTED.langCode.trim()
      : '';

  const ACTIVE_LOCALE = INJECTED_LANG_CODE
    ? resolveLocaleFromCode(INJECTED_LANG_CODE)
    : detectFallbackLocale();
  const ACTIVE_LANG_CODE =
    INJECTED_LANG_CODE || (ACTIVE_LOCALE === 'zh' ? 'zh-CN' : 'en');

  function t(key) {
    const fallbackDict = FALLBACK_I18N[ACTIVE_LOCALE] || FALLBACK_I18N.en;
    let str;
    if (INJECTED_STRINGS && INJECTED_STRINGS[key] != null) {
      str = String(INJECTED_STRINGS[key]);
    } else if (fallbackDict && fallbackDict[key] != null) {
      str = fallbackDict[key];
    } else if (FALLBACK_I18N.en[key] != null) {
      str = FALLBACK_I18N.en[key];
    } else {
      str = key;
    }

    if (arguments.length > 1) {
      const args = Array.prototype.slice.call(arguments, 1);
      str = str.replace(/\{(\d+)\}/g, function (match, idxStr) {
        const idx = Number(idxStr);
        if (idx >= 0 && idx < args.length && args[idx] !== undefined && args[idx] !== null) {
          return String(args[idx]);
        }
        return match;
      });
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
    document.documentElement.lang = ACTIVE_LANG_CODE;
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
    explicitLang: EXPLICIT_LANG,
    resolveChildUrl: resolveChildUrl,
    isCoarsePointerDevice: isCoarsePointerDevice,
    applyStaticDomTranslations: applyStaticDomTranslations
  };
})();
