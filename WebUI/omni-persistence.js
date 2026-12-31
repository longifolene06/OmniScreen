/**
 * OmniScreen — 纯数据持久化层（URL 校验 + Schema v1~v5 无损迁移与序列化 + 工作区预设解析）
 * Exposes window.OmniPersistence.
 */
(function () {
  'use strict';

  const STORAGE_KEY = 'omniscreen.workspace.v1';
  const PROFILES_KEY = 'omniscreen.profiles.v1';
  const PROFILE_SLOT_COUNT = 3;
  const SCHEMA_VERSION = 5;

  function normalizeAndValidateUrl(rawUrl, errMessages) {
    const msgs = errMessages || {};
    if (typeof rawUrl !== 'string') {
      return { ok: false, error: msgs.invalid || 'Invalid URL' };
    }
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      return { ok: false, error: msgs.empty || 'Empty URL' };
    }

    const lower = trimmed.toLowerCase();
    if (
      lower.startsWith('javascript:') ||
      lower.startsWith('vbscript:') ||
      lower.startsWith('data:')
    ) {
      return { ok: false, error: msgs.blocked || 'Blocked URL scheme' };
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

  function inferTitleFromUrl(url, defaultTitle) {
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
    return defaultTitle || 'Custom Window';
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

  function parseSavedCustomPanels(list, normalizeUrlFn, inferTitleFn) {
    const normUrl = normalizeUrlFn || normalizeAndValidateUrl;
    const inferTitle = inferTitleFn || inferTitleFromUrl;
    const restoredCustom = [];
    const seenCustomIds = new Set();
    if (Array.isArray(list)) {
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        if (!item || typeof item !== 'object') continue;
        const id = typeof item.id === 'string' ? item.id.trim() : '';
        const urlCheck = normUrl(item.url);
        if (!id || !urlCheck.ok || seenCustomIds.has(id)) continue;
        seenCustomIds.add(id);
        restoredCustom.push({
          id: id,
          title:
            typeof item.title === 'string' && item.title.trim()
              ? item.title.trim()
              : inferTitle(urlCheck.url),
          url: urlCheck.url
        });
      }
    }
    return restoredCustom;
  }

  function buildWorkspaceSnapshot(opts) {
    const paneMeta = {};
    if (opts.panesMap) {
      opts.panesMap.forEach(function (p, pid) {
        paneMeta[pid] = {
          id: p.id,
          title: p.title,
          url: p.url,
          isCustom: Boolean(p.isCustom),
          styleInject: p.styleInject !== false,
          themeOverride: p.themeOverride || null,
          homeDock: p.homeDock ? Object.assign({}, p.homeDock) : null
        };
      });
    }

    const dockTree = opts.dockTree;
    const serializedFrames = (opts.frameStack || []).map(function (f) {
      return {
        id: f.id,
        left: f.box.left,
        top: f.box.top,
        width: f.box.width,
        height: f.box.height,
        freeBox: f.freeBox ? Object.assign({}, f.freeBox) : Object.assign({}, f.box),
        snapZone: f.snapZone || null,
        maximized: Boolean(f.maximized),
        minimized: Boolean(f.minimized),
        tree: dockTree ? dockTree.serializeTree(f.tree) : null
      };
    });

    return {
      version: typeof opts.schemaVersion === 'number' ? opts.schemaVersion : SCHEMA_VERSION,
      savedAt: typeof opts.now === 'number' ? opts.now : Date.now(),
      showSlimTitlebar: Boolean(opts.showSlimTitlebar),
      layoutLocked: Boolean(opts.layoutLocked),
      titleOverrides: Object.assign({}, opts.titleOverrides || {}),
      customPanels: (opts.customPanels || []).map(function (p) {
        return { id: p.id, title: p.title, url: p.url };
      }),
      paneMeta: paneMeta,
      frames: serializedFrames
    };
  }

  function planV3FloatingRestore(parsed, opts) {
    const normUrl = (opts && opts.normalizeUrl) || normalizeAndValidateUrl;
    const computeDefaultBox = opts && opts.computeDefaultFloatingBox;
    const windows = [];

    if (
      !parsed ||
      parsed.version !== 3 ||
      !parsed.layout ||
      !parsed.layout.panels ||
      typeof parsed.layout.panels !== 'object'
    ) {
      return windows;
    }

    const panelsObj = parsed.layout.panels;
    const floatArr = Array.isArray(parsed.layout.floatingGroups)
      ? parsed.layout.floatingGroups
      : [];
    const savedZones =
      parsed.snapZones && typeof parsed.snapZones === 'object' ? parsed.snapZones : {};
    const minSet = new Set(
      Array.isArray(parsed.minimizedGroups) ? parsed.minimizedGroups : []
    );

    floatArr.forEach(function (fg) {
      const gid = fg && fg.data && fg.data.id;
      const views = fg && fg.data && Array.isArray(fg.data.views) ? fg.data.views : [];
      const pos = fg && fg.position ? fg.position : null;
      const firstId = views[0];
      const pState = firstId ? panelsObj[firstId] : null;
      const urlCheck = normUrl(pState && pState.params && pState.params.url);
      if (!firstId || !pState || !urlCheck.ok) return;

      const zName = typeof savedZones[gid] === 'string' ? savedZones[gid] : null;
      const box = pos
        ? {
            left: Number.isFinite(pos.left) ? pos.left : 40,
            top: Number.isFinite(pos.top) ? pos.top : 30,
            width: Number.isFinite(pos.width) ? pos.width : 760,
            height: Number.isFinite(pos.height) ? pos.height : 540
          }
        : (typeof computeDefaultBox === 'function'
            ? computeDefaultBox(windows.length)
            : { left: 40, top: 30, width: 760, height: 540 });

      windows.push({
        id: firstId,
        title: pState.title || firstId,
        url: urlCheck.url,
        isCustom: Boolean(pState.params && pState.params.isCustom),
        box: box,
        snapZone: zName && zName !== 'maximized' ? zName : null,
        maximized: zName === 'maximized',
        minimized: Boolean(gid && minSet.has(gid))
      });
    });

    return windows;
  }

  function planV4SnapshotRestore(parsed, opts) {
    const normUrl = (opts && opts.normalizeUrl) || normalizeAndValidateUrl;
    const inferTitle = (opts && opts.inferTitle) || inferTitleFromUrl;
    const hasFetchedPanelCatalog = Boolean(opts && opts.hasFetchedPanelCatalog);
    const getRegisteredPanelById = opts && opts.getRegisteredPanelById;

    const titleOverrides = parseSavedTitleOverrides(parsed.titleOverrides);
    const customPanels = parseSavedCustomPanels(parsed.customPanels, normUrl, inferTitle);
    const customById = new Map(
      customPanels.map(function (cp) {
        return [cp.id, cp];
      })
    );

    const seenWinIds = new Set();
    let prunedStale = false;
    const windows = [];

    for (let i = 0; i < parsed.windows.length; i++) {
      const w = parsed.windows[i];
      if (!w || typeof w !== 'object') {
        throw new Error('Corrupted window entry at index ' + i);
      }
      const id = typeof w.id === 'string' ? w.id.trim() : '';
      const urlCheck = normUrl(w.url);
      if (!id || !urlCheck.ok) {
        throw new Error('Invalid window id or url in saved state');
      }
      if (seenWinIds.has(id)) continue;
      seenWinIds.add(id);

      const isCustom = Boolean(w.isCustom);
      const reg =
        !isCustom && hasFetchedPanelCatalog && typeof getRegisteredPanelById === 'function'
          ? getRegisteredPanelById(id)
          : null;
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

      windows.push({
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

    return {
      showSlimTitlebar: Boolean(parsed.showSlimTitlebar),
      layoutLocked: Boolean(parsed.layoutLocked),
      titleOverrides: titleOverrides,
      customPanels: customPanels,
      windows: windows,
      prunedStale: prunedStale
    };
  }

  function planV5SnapshotRestore(parsed, opts) {
    const dockTree = opts && opts.dockTree;
    const normUrl = (opts && opts.normalizeUrl) || normalizeAndValidateUrl;
    const inferTitle = (opts && opts.inferTitle) || inferTitleFromUrl;
    const hasFetchedPanelCatalog = Boolean(opts && opts.hasFetchedPanelCatalog);
    const getRegisteredPanelById = opts && opts.getRegisteredPanelById;

    const titleOverrides = parseSavedTitleOverrides(parsed.titleOverrides);
    const customPanels = parseSavedCustomPanels(parsed.customPanels, normUrl, inferTitle);
    const customById = new Map(
      customPanels.map(function (cp) {
        return [cp.id, cp];
      })
    );
    const rawMeta =
      parsed.paneMeta && typeof parsed.paneMeta === 'object' ? parsed.paneMeta : {};

    const usedPanelIds = new Set();
    let prunedStale = false;
    const frames = [];

    for (let i = 0; i < parsed.frames.length; i++) {
      const rf = parsed.frames[i];
      if (!rf || typeof rf !== 'object' || !rf.tree) {
        throw new Error('Corrupted frame entry at index ' + i);
      }

      const pendingPanes = [];
      const tree = dockTree.deserializeTree(rf.tree, function (rawId) {
        const meta = rawMeta[rawId];
        const isCustom = Boolean(meta && meta.isCustom) || customById.has(rawId);
        const reg =
          !isCustom && hasFetchedPanelCatalog && typeof getRegisteredPanelById === 'function'
            ? getRegisteredPanelById(rawId)
            : null;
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
        const urlCheck = normUrl(rawUrl);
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

      frames.push({
        tree: tree,
        pendingPanes: pendingPanes,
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
    }

    return {
      showSlimTitlebar: Boolean(parsed.showSlimTitlebar),
      layoutLocked: Boolean(parsed.layoutLocked),
      titleOverrides: titleOverrides,
      customPanels: customPanels,
      frames: frames,
      prunedStale: prunedStale
    };
  }

  function parseProfilesStoreJson(rawJson, rawWorkspaceJson, slotCount, defaultNameFn) {
    const count = typeof slotCount === 'number' && slotCount > 0 ? slotCount : PROFILE_SLOT_COUNT;
    const makeDefaultName = typeof defaultNameFn === 'function' ? defaultNameFn : function (i) { return 'Preset ' + (i + 1); };

    if (rawJson) {
      try {
        const parsed = JSON.parse(rawJson);
        if (parsed && Array.isArray(parsed.slots) && parsed.slots.length === count) {
          const activeSlot = Math.max(0, Math.min(count - 1, Number(parsed.activeSlot) || 0));
          const slots = parsed.slots.map(function (s, i) {
            return {
              name:
                s && typeof s.name === 'string' && s.name.trim()
                  ? s.name.trim().slice(0, 18)
                  : makeDefaultName(i),
              workspaceSnapshot:
                s && s.workspaceSnapshot && typeof s.workspaceSnapshot === 'object'
                  ? s.workspaceSnapshot
                  : null
            };
          });
          return { activeSlot: activeSlot, slots: slots, initialized: false };
        }
      } catch (_) {}
    }

    const slots = [];
    for (let i = 0; i < count; i++) {
      slots.push({ name: makeDefaultName(i), workspaceSnapshot: null });
    }
    if (rawWorkspaceJson) {
      try {
        const ws = JSON.parse(rawWorkspaceJson);
        if (ws && typeof ws === 'object') {
          slots[0].workspaceSnapshot = ws;
        }
      } catch (_) {}
    }
    return { activeSlot: 0, slots: slots, initialized: true };
  }

  function buildExportedProfilePayload(opts) {
    return {
      format: 'omniscreen-profile',
      version: typeof opts.version === 'number' ? opts.version : SCHEMA_VERSION,
      name: opts.name || 'Preset',
      theme: opts.theme || 'rimworld',
      workspace: opts.workspace || null
    };
  }

  function parseImportedProfileJson(rawJson) {
    const parsed = JSON.parse(String(rawJson || ''));
    const ws = parsed && parsed.workspace ? parsed.workspace : parsed;
    if (!ws || (!Array.isArray(ws.frames) && !Array.isArray(ws.windows))) {
      throw new Error('Invalid profile');
    }
    return {
      name:
        parsed && typeof parsed.name === 'string' && parsed.name.trim()
          ? parsed.name.trim().slice(0, 18)
          : null,
      theme:
        parsed && typeof parsed.theme === 'string' && parsed.theme.trim()
          ? parsed.theme.trim()
          : null,
      workspace: ws
    };
  }

  window.OmniPersistence = {
    STORAGE_KEY: STORAGE_KEY,
    PROFILES_KEY: PROFILES_KEY,
    PROFILE_SLOT_COUNT: PROFILE_SLOT_COUNT,
    SCHEMA_VERSION: SCHEMA_VERSION,
    normalizeAndValidateUrl: normalizeAndValidateUrl,
    inferTitleFromUrl: inferTitleFromUrl,
    parseSavedTitleOverrides: parseSavedTitleOverrides,
    parseSavedCustomPanels: parseSavedCustomPanels,
    buildWorkspaceSnapshot: buildWorkspaceSnapshot,
    planV3FloatingRestore: planV3FloatingRestore,
    planV4SnapshotRestore: planV4SnapshotRestore,
    planV5SnapshotRestore: planV5SnapshotRestore,
    parseProfilesStoreJson: parseProfilesStoreJson,
    buildExportedProfilePayload: buildExportedProfilePayload,
    parseImportedProfileJson: parseImportedProfileJson
  };
})();
