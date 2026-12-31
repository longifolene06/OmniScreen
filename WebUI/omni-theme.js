/**
 * OmniScreen — 统一主题引擎（纯配色计算 + 动态主题注入 + 色板渲染 + 单窗独立配色）
 * Exposes window.OmniTheme.
 */
(function () {
  'use strict';

  const DEFAULT_THEME_ID = 'rimworld';
  const OMNI_THEME_KEY = 'omniscreen_theme';
  const OMNI_THEME_SCHEME_KEY = 'omniscreen_theme_scheme';
  const OMNI_THEME_CSS_CACHE_KEY = 'omniscreen_theme_css_cache';
  const OMNI_SYNC_CHILD_KEY = 'omniscreen_sync_child_theme';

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

  function parseSimpleColorRgb(raw) {
    if (typeof raw !== 'string') return null;
    const s = raw.trim().toLowerCase();
    let m = s.match(/^#([0-9a-f]{3})$/);
    if (m) {
      const h = m[1];
      return {
        r: parseInt(h[0] + h[0], 16),
        g: parseInt(h[1] + h[1], 16),
        b: parseInt(h[2] + h[2], 16)
      };
    }
    m = s.match(/^#([0-9a-f]{6})$/);
    if (m) {
      const h = m[1];
      return {
        r: parseInt(h.slice(0, 2), 16),
        g: parseInt(h.slice(2, 4), 16),
        b: parseInt(h.slice(4, 6), 16)
      };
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

  function ensureHoverContrastTokens(rawTokens) {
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

  function sanitizeThemeId(rawId) {
    return String(rawId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  }

  function buildDynamicThemeCss(manifest) {
    if (!manifest || !manifest.id) return '';
    const safeId = sanitizeThemeId(manifest.id);
    if (!safeId) return '';
    const chunks = [];
    const tokens = manifest.tokens ? ensureHoverContrastTokens(manifest.tokens) : null;
    const decls = buildTokensCssDeclarations(tokens);
    if (decls) {
      chunks.push(':root[data-theme="' + safeId + '"],\n[data-theme="' + safeId + '"] {\n' + decls + '\n}');
    }
    if (manifest.extraCss && typeof manifest.extraCss === 'string' && manifest.extraCss.trim()) {
      chunks.push(manifest.extraCss);
    }
    return chunks.join('\n\n');
  }

  function buildInjectedThemeCss(themeId, manifest, adapterCss) {
    const parts = [];
    const safeId = sanitizeThemeId(themeId);
    const tokens = manifest && manifest.tokens ? ensureHoverContrastTokens(manifest.tokens) : null;
    if (tokens) {
      const decls = buildTokensCssDeclarations(tokens);
      if (decls) {
        parts.push(':root, [data-theme="' + safeId + '"] {\n' + decls + '\n}');
      }
    }

    const extraCss =
      manifest && typeof manifest.extraCss === 'string' && manifest.extraCss.trim()
        ? manifest.extraCss
        : '';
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
    const isBuiltin = Boolean(manifest && manifest.isBuiltin);
    if (tokens && !isBuiltin) {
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

  function groupExternalThemes(manifests, activeLocale) {
    const grouped = new Map();
    if (!manifests) return [];
    manifests.forEach(function (manifest) {
      if (!manifest || !manifest.id || manifest.isBuiltin) return;

      const isLive = manifest.id === 'ingame-live';
      const rawSource = String(manifest.sourceMod || '').trim();
      const groupKey = isLive
        ? '__ingame_live__'
        : (rawSource ? rawSource.toLowerCase() : '__external_' + manifest.id);

      let entry = grouped.get(groupKey);
      if (!entry) {
        const label = isLive
          ? (activeLocale === 'zh' ? '实机 UI 皮肤' : 'In-Game UI Skin')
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
    return Array.from(grouped.values());
  }

  function createController(deps) {
    const t = deps.t;
    const activeLocale = deps.locale || 'en';
    const resolveApiBaseUrl = deps.resolveApiBaseUrl;
    const getPanesMap = deps.getPanesMap;
    const getFramesMap = deps.getFramesMap;
    const getDockTree = deps.getDockTree;
    const computeFrameDisplayTitle = deps.computeFrameDisplayTitle;
    const syncPaneCornerToolsLayout = deps.syncPaneCornerToolsLayout;
    const closeContextMenu = deps.closeContextMenu;
    const scheduleSaveWorkspace = deps.scheduleSaveWorkspace;
    const showToast = deps.showToast;
    const renamePanel = deps.renamePanel;
    const openEditModalForWindowId = deps.openEditModalForWindowId;

    const headerEl = deps.headerEl;
    const btnUiSettings = deps.btnUiSettings;
    const uiSettingsPopover = deps.uiSettingsPopover;
    const paneSettingsPopover = deps.paneSettingsPopover;
    const paneSettingsTitleEl = deps.paneSettingsTitleEl;
    const paneRenameRowEl = deps.paneRenameRowEl;
    const inputPaneRename = deps.inputPaneRename;
    const btnPaneEditUrl = deps.btnPaneEditUrl;
    const paneThemeGroupsEl = deps.paneThemeGroupsEl;
    const chkPaneFollowGlobal = deps.chkPaneFollowGlobal;
    const themeGroupsEl = deps.themeGroupsEl;
    const themeGridEl = deps.themeGridEl;
    const themeExtDividerEl = deps.themeExtDividerEl;
    const themeExtGroupsEl = deps.themeExtGroupsEl;
    const omniBuiltinModIconEl = deps.omniBuiltinModIconEl;
    const chkSyncChildTheme = deps.chkSyncChildTheme;

    const themeMeta = {
      rimworld: 'dark',
      discord: 'dark',
      monolyn: 'dark',
      cyberpunk: 'dark',
      ratkin: 'light',
      milira: 'light',
      kurin: 'dark'
    };
    const themesMap = new Map();
    let adaptersMap = {};

    let currentThemeId =
      (document.documentElement && document.documentElement.getAttribute('data-theme')) ||
      DEFAULT_THEME_ID;
    if (!themeMeta[currentThemeId] && !/^[a-z0-9_-]{1,64}$/.test(currentThemeId)) {
      currentThemeId = DEFAULT_THEME_ID;
    }

    let syncChildTheme = true;
    try {
      syncChildTheme = window.localStorage.getItem(OMNI_SYNC_CHILD_KEY) !== '0';
    } catch (_) {}

    let activePaneSettingsTarget = null;
    let themeProbeEl = null;

    function getCurrentThemeId() {
      return currentThemeId;
    }

    function hasTheme(id) {
      if (typeof id !== 'string') return false;
      const clean = id.trim().toLowerCase();
      return Boolean(clean && (themeMeta[clean] || themesMap.has(clean)));
    }

    function getActiveThemeManifest() {
      return themesMap.has(currentThemeId) ? themesMap.get(currentThemeId) : null;
    }

    function persistBootThemeCssCache(themeId) {
      try {
        if (!themeId || themeId === DEFAULT_THEME_ID) {
          window.localStorage.removeItem(OMNI_THEME_CSS_CACHE_KEY);
          return;
        }
        const manifest = themesMap.get(themeId);
        if (!manifest) return;
        const css = buildDynamicThemeCss(manifest);
        if (!css) return;
        window.localStorage.setItem(
          OMNI_THEME_CSS_CACHE_KEY,
          JSON.stringify({
            id: themeId,
            colorScheme: manifest.colorScheme === 'light' ? 'light' : 'dark',
            css: css
          })
        );
      } catch (_) {}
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
      if (!manifest.isBuiltin) {
        btn.setAttribute('data-theme-external', '1');
      }
      const label =
        activeLocale === 'zh'
          ? manifest.name || manifest.nameEn || manifest.id
          : manifest.nameEn || manifest.name || manifest.id;
      btn.title = label;
      btn.setAttribute('aria-label', label);
      btn.setAttribute('aria-pressed', manifest.id === currentThemeId ? 'true' : 'false');

      const bar = document.createElement('div');
      const sw = manifest.swatch || {};
      if (manifest.id === DEFAULT_THEME_ID) {
        bar.className = 'theme-swatch-bar ts-rimworld';
      } else {
        bar.className = 'theme-swatch-bar';
        if (sw.bg) bar.style.background = sw.bg;
        if (sw.border) bar.style.borderColor = sw.border;
        bar.style.borderRadius = sw.barRadius || sw.btnRadius || '2px';
      }

      const dotsWrap = document.createElement('span');
      dotsWrap.className = 'ts-dots';
      const dotColors =
        Array.isArray(sw.dots) && sw.dots.length > 0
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
      if (manifest.id !== DEFAULT_THEME_ID) {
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
      }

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

    function rebuildDynamicThemeDefsStyle() {
      const id = 'omni-dynamic-theme-defs';
      let styleEl = document.getElementById(id);
      const chunks = [];
      themesMap.forEach(function (manifest) {
        if (!manifest || !manifest.id || manifest.id === DEFAULT_THEME_ID) return;
        const css = buildDynamicThemeCss(manifest);
        if (css) {
          chunks.push(css);
        }
      });
      if (chunks.length === 0) {
        if (styleEl) styleEl.remove();
      } else {
        if (!styleEl) {
          styleEl = document.createElement('style');
          styleEl.id = id;
          document.head.appendChild(styleEl);
        }
        styleEl.textContent = chunks.join('\n\n');
      }
      const bootCacheStyle = document.getElementById('omni-boot-theme-cache');
      if (bootCacheStyle) {
        bootCacheStyle.remove();
      }
    }

    function syncExtThemesScrollState() {
      if (!themeExtGroupsEl || themeExtGroupsEl.hidden) return;
      const isScrollable = themeExtGroupsEl.scrollHeight > themeExtGroupsEl.clientHeight + 1;
      themeExtGroupsEl.classList.toggle('is-scrollable', isScrollable);
    }

    function renderThemeCards() {
      hydrateBuiltinModIcon();

      if (themeGridEl) {
        const builtins = [];
        themesMap.forEach(function (manifest) {
          if (manifest && manifest.id && manifest.isBuiltin) {
            builtins.push(manifest);
          }
        });
        if (builtins.length > 0) {
          themeGridEl.textContent = '';
          const frag = document.createDocumentFragment();
          builtins.forEach(function (manifest) {
            frag.appendChild(createThemeSwatchCard(manifest));
          });
          themeGridEl.appendChild(frag);
        }
      }

      if (themeExtGroupsEl) {
        themeExtGroupsEl.textContent = '';
        const groups = groupExternalThemes(themesMap, activeLocale);
        const hasExternal = groups.length > 0;
        if (themeExtDividerEl) themeExtDividerEl.hidden = !hasExternal;
        themeExtGroupsEl.hidden = !hasExternal;

        if (hasExternal) {
          const frag = document.createDocumentFragment();
          groups.forEach(function (group) {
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
      }

      syncThemeCardsUI();
      window.requestAnimationFrame(syncExtThemesScrollState);
      if (paneSettingsPopover && paneSettingsPopover.classList.contains('open') && activePaneSettingsTarget) {
        rebuildPaneSettingsPaletteClone();
        syncPaneSettingsPopoverUI();
      }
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

    function closeIfTargetMatchesFrame(frameId, idsInFrame) {
      if (!activePaneSettingsTarget) return;
      if (
        (activePaneSettingsTarget.kind === 'frame' && activePaneSettingsTarget.id === frameId) ||
        (activePaneSettingsTarget.kind === 'pane' &&
          Array.isArray(idsInFrame) &&
          idsInFrame.indexOf(activePaneSettingsTarget.id) >= 0)
      ) {
        closePaneSettingsPopover();
      }
    }

    function closeIfTargetMatchesPane(panelId) {
      if (
        activePaneSettingsTarget &&
        activePaneSettingsTarget.kind === 'pane' &&
        activePaneSettingsTarget.id === panelId
      ) {
        closePaneSettingsPopover();
      }
    }

    function isEventInsidePaneAnchor(targetNode) {
      return Boolean(
        activePaneSettingsTarget &&
          activePaneSettingsTarget.anchorEl &&
          activePaneSettingsTarget.anchorEl.contains(targetNode)
      );
    }

    function resolvePaneSettingsTargetPanes(target) {
      if (!target) return [];
      const panesMap = getPanesMap();
      if (target.kind === 'pane') {
        const p = panesMap.get(target.id);
        return p ? [p] : [];
      }
      if (target.kind === 'frame') {
        const f = getFramesMap().get(target.id);
        const dockTree = getDockTree();
        if (!f || !dockTree) return [];
        const out = [];
        dockTree.collectPanelIds(f.tree).forEach(function (pid) {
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
        const p = getPanesMap().get(target.id);
        return (p && p.title) || target.id;
      }
      if (target.kind === 'frame') {
        const f = getFramesMap().get(target.id);
        return f ? computeFrameDisplayTitle(f) : target.id;
      }
      return '';
    }

    function syncAllPaneSettingsButtons() {
      const panesMap = getPanesMap();
      const framesMap = getFramesMap();
      const dockTree = getDockTree();
      document.querySelectorAll('.omni-win-btn.is-pane-settings').forEach(function (btn) {
        const pid = btn.dataset.settingsPaneId || '';
        const fid = btn.dataset.settingsFrameId || '';
        let hasCustom = false;
        if (pid) {
          const p = panesMap.get(pid);
          hasCustom = Boolean(p && (p.themeOverride || p.styleInject === false));
        } else if (fid) {
          const f = framesMap.get(fid);
          if (f && dockTree) {
            hasCustom = dockTree.collectPanelIds(f.tree).some(function (id) {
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

    function getEffectiveThemeIdForPane(pane) {
      const rawOverride =
        pane && typeof pane.themeOverride === 'string' ? pane.themeOverride.trim().toLowerCase() : '';
      if (rawOverride && (themeMeta[rawOverride] || themesMap.has(rawOverride))) {
        return rawOverride;
      }
      return currentThemeId;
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

      if (paneRenameRowEl) {
        const isSinglePane = activePaneSettingsTarget.kind === 'pane' && panes.length === 1;
        paneRenameRowEl.hidden = !isSinglePane;
        if (isSinglePane) {
          const onlyPane = panes[0];
          if (inputPaneRename && document.activeElement !== inputPaneRename) {
            inputPaneRename.value = onlyPane.title || onlyPane.id;
          }
          if (btnPaneEditUrl) {
            btnPaneEditUrl.hidden = !onlyPane.isCustom;
          }
        }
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

    const CORNER_THEME_TOKENS = [
      '--pill-drawer-bg',
      '--pill-drawer-border',
      '--bg-tertiary',
      '--bg-hover',
      '--border-subtle',
      '--text-muted',
      '--text-header',
      '--brand',
      '--red',
      '--btn-primary-bg',
      '--btn-primary-text',
      '--chip-focus-bg',
      '--chip-focus-text'
    ];

    function syncPaneCornerToolsTheme(winRecord) {
      const toolsEl = winRecord && winRecord.cornerToolsEl;
      if (!toolsEl) return;
      const targetThemeId = getEffectiveThemeIdForPane(winRecord);
      const hasOverride = Boolean(winRecord.themeOverride && targetThemeId !== currentThemeId);
      if (!hasOverride) {
        toolsEl.removeAttribute('data-theme');
        toolsEl.removeAttribute('data-color-scheme');
        CORNER_THEME_TOKENS.forEach(function (k) {
          toolsEl.style.removeProperty(k);
        });
        return;
      }
      const scheme = themeMeta[targetThemeId] || 'dark';
      const manifest = themesMap.has(targetThemeId) ? themesMap.get(targetThemeId) : null;
      const effectiveTokens = ensureHoverContrastTokens(collectStandardTokensForTheme(targetThemeId, manifest));
      toolsEl.setAttribute('data-theme', targetThemeId);
      toolsEl.setAttribute('data-color-scheme', scheme === 'light' ? 'light' : 'dark');
      CORNER_THEME_TOKENS.forEach(function (k) {
        let val = effectiveTokens && effectiveTokens[k];
        if (!val && k === '--pill-drawer-bg') {
          val = effectiveTokens && (effectiveTokens['--bg-card'] || effectiveTokens['--bg-secondary']);
        } else if (!val && k === '--pill-drawer-border') {
          val = effectiveTokens && (effectiveTokens['--brand'] || effectiveTokens['--border-subtle']);
        }
        if (typeof val === 'string' && val.trim()) {
          toolsEl.style.setProperty(k, val.trim());
        } else {
          toolsEl.style.removeProperty(k);
        }
      });
    }

    function syncSingleIframeTheme(winOrIframe) {
      if (!winOrIframe) return;
      const winRecord = winOrIframe && winOrIframe.iframe ? winOrIframe : null;
      const iframe = winRecord ? winRecord.iframe : winOrIframe;
      if (!iframe) return;

      if (winRecord) {
        syncPaneCornerToolsTheme(winRecord);
      }

      const winId = winRecord ? winRecord.id : '';
      const hasOverride = Boolean(winRecord && winRecord.themeOverride);
      const allowInject = winRecord
        ? winRecord.styleInject !== false && (hasOverride || syncChildTheme)
        : syncChildTheme;
      const targetThemeId = winRecord ? getEffectiveThemeIdForPane(winRecord) : currentThemeId;
      const scheme = themeMeta[targetThemeId] || 'dark';
      const manifest = themesMap.has(targetThemeId) ? themesMap.get(targetThemeId) : null;
      const effectiveTokens = ensureHoverContrastTokens(collectStandardTokensForTheme(targetThemeId, manifest));
      const effectiveExtraCss =
        manifest && typeof manifest.extraCss === 'string' && manifest.extraCss.trim()
          ? manifest.extraCss
          : '';
      const effectiveManifest = manifest
        ? Object.assign({}, manifest, { tokens: effectiveTokens, extraCss: effectiveExtraCss })
        : { id: targetThemeId, isBuiltin: targetThemeId === DEFAULT_THEME_ID, tokens: effectiveTokens, extraCss: effectiveExtraCss };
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
      getPanesMap().forEach(function (pane) {
        if (pane && pane.iframe) {
          syncSingleIframeTheme(pane);
        }
      });
    }

    function applyTheme(themeId, persist, fromRemoteOrStorage) {
      const normalized = typeof themeId === 'string' ? themeId.trim().toLowerCase() : '';
      const target =
        themeMeta[normalized] || themesMap.has(normalized)
          ? normalized
          : DEFAULT_THEME_ID;
      const scheme = themeMeta[target] || 'dark';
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
        persistBootThemeCssCache(target);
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
          themesMap.clear();
          data.themes.forEach(function (th) {
            if (!th || typeof th !== 'object' || !th.id) return;
            const id = String(th.id).trim().toLowerCase();
            if (!id) return;
            themeMeta[id] = th.colorScheme === 'light' ? 'light' : 'dark';
            themesMap.set(id, Object.assign({}, th, { id: id }));
          });
          rebuildDynamicThemeDefsStyle();
          renderThemeCards();
        }

        const urlHasTheme = new URLSearchParams(window.location.search).has('theme');
        let localTheme = null;
        try {
          localTheme = window.localStorage.getItem(OMNI_THEME_KEY);
        } catch (_) {}

        if (
          !urlHasTheme &&
          !localTheme &&
          typeof data.activeThemeId === 'string' &&
          (themeMeta[data.activeThemeId] || themesMap.has(data.activeThemeId))
        ) {
          applyTheme(data.activeThemeId, false, true);
        } else {
          persistBootThemeCssCache(currentThemeId);
          broadcastThemeToAllIframes();
        }
        return true;
      } catch (err) {
        console.warn('[OmniScreen] 拉取主题注册表失败:', err);
        return false;
      }
    }

    function resetToDefault() {
      syncChildTheme = true;
      if (chkSyncChildTheme) {
        chkSyncChildTheme.checked = true;
      }
      try {
        window.localStorage.setItem(OMNI_SYNC_CHILD_KEY, '1');
      } catch (_) {}
      applyTheme(DEFAULT_THEME_ID, true, false);
      positionUiSettingsPopover();
    }

    function bindEvents() {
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

      if (inputPaneRename) {
        let skipNextBlurCommit = false;
        const commitRename = function () {
          if (skipNextBlurCommit) {
            skipNextBlurCommit = false;
            return;
          }
          if (!activePaneSettingsTarget || activePaneSettingsTarget.kind !== 'pane') return;
          if (typeof renamePanel !== 'function') return;
          const paneId = activePaneSettingsTarget.id;
          renamePanel(paneId, inputPaneRename.value);
          syncPaneSettingsPopoverUI();
        };

        inputPaneRename.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            commitRename();
            inputPaneRename.blur();
          } else if (ev.key === 'Escape') {
            skipNextBlurCommit = true;
            if (activePaneSettingsTarget && activePaneSettingsTarget.kind === 'pane') {
              inputPaneRename.value = resolvePaneSettingsTargetTitle(activePaneSettingsTarget);
            }
            inputPaneRename.blur();
          }
        });

        inputPaneRename.addEventListener('blur', function () {
          commitRename();
        });
      }

      if (btnPaneEditUrl) {
        btnPaneEditUrl.addEventListener('click', function () {
          if (!activePaneSettingsTarget || activePaneSettingsTarget.kind !== 'pane') return;
          const targetId = activePaneSettingsTarget.id;
          closePaneSettingsPopover();
          if (typeof openEditModalForWindowId === 'function') {
            openEditModalForWindowId(targetId);
          }
        });
      }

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

      window.addEventListener('storage', function (ev) {
        if (!ev || !ev.newValue) return;
        if (ev.key === OMNI_THEME_KEY) {
          applyTheme(ev.newValue, false, true);
        }
      });
    }

    return {
      getCurrentThemeId: getCurrentThemeId,
      hasTheme: hasTheme,
      getActiveThemeManifest: getActiveThemeManifest,
      getEffectiveThemeIdForPane: getEffectiveThemeIdForPane,
      applyTheme: applyTheme,
      fetchThemeRegistry: fetchThemeRegistry,
      syncSingleIframeTheme: syncSingleIframeTheme,
      syncPaneCornerToolsTheme: syncPaneCornerToolsTheme,
      broadcastThemeToAllIframes: broadcastThemeToAllIframes,
      positionUiSettingsPopover: positionUiSettingsPopover,
      closeUiSettingsPopover: closeUiSettingsPopover,
      toggleUiSettingsPopover: toggleUiSettingsPopover,
      closePaneSettingsPopover: closePaneSettingsPopover,
      togglePaneSettingsPopover: togglePaneSettingsPopover,
      syncPaneSettingsPopoverUI: syncPaneSettingsPopoverUI,
      syncAllPaneSettingsButtons: syncAllPaneSettingsButtons,
      applyThemeOverrideToTarget: applyThemeOverrideToTarget,
      closeIfTargetMatchesFrame: closeIfTargetMatchesFrame,
      closeIfTargetMatchesPane: closeIfTargetMatchesPane,
      isEventInsidePaneAnchor: isEventInsidePaneAnchor,
      syncThemeCardsUI: syncThemeCardsUI,
      hydrateBuiltinModIcon: hydrateBuiltinModIcon,
      syncExtThemesScrollState: syncExtThemesScrollState,
      renderThemeCards: renderThemeCards,
      resetToDefault: resetToDefault,
      bindEvents: bindEvents
    };
  }

  window.OmniTheme = {
    DEFAULT_THEME_ID: DEFAULT_THEME_ID,
    OMNI_THEME_KEY: OMNI_THEME_KEY,
    OMNI_THEME_SCHEME_KEY: OMNI_THEME_SCHEME_KEY,
    OMNI_THEME_CSS_CACHE_KEY: OMNI_THEME_CSS_CACHE_KEY,
    OMNI_SYNC_CHILD_KEY: OMNI_SYNC_CHILD_KEY,
    STANDARD_32_TOKEN_NAMES: STANDARD_32_TOKEN_NAMES,
    parseSimpleColorRgb: parseSimpleColorRgb,
    relLum: relLum,
    ensureHoverContrastTokens: ensureHoverContrastTokens,
    buildTokensCssDeclarations: buildTokensCssDeclarations,
    buildDynamicThemeCss: buildDynamicThemeCss,
    buildInjectedThemeCss: buildInjectedThemeCss,
    groupExternalThemes: groupExternalThemes,
    createController: createController
  };
})();
