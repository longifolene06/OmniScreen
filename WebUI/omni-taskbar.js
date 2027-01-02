/**
 * OmniScreen — 顶栏任务栏分组与抽屉目录纯逻辑模块
 * 负责同 Mod 多面板的公共前缀剥离、分段胶囊分组与面板抽屉分组。
 * Exposes window.OmniTaskbar.
 */
(function () {
  'use strict';

  var SEP_RE = /^[\s\-–—·|:/\\]+/;
  var TRAIL_SEP_RE = /[\s\-–—·|:/\\]+$/;

  function isCjkChar(ch) {
    if (!ch) return false;
    var code = ch.charCodeAt(0);
    return (
      (code >= 0x4e00 && code <= 0x9fff) ||
      (code >= 0x3400 && code <= 0x4dbf) ||
      (code >= 0x3040 && code <= 0x30ff) ||
      (code >= 0xac00 && code <= 0xd7af)
    );
  }

  function isBoundaryChar(ch) {
    return /[\s\-–—·|:/\\]/.test(ch);
  }

  function stripPrefixFromTitle(title, prefix) {
    var t = String(title || '').trim();
    var p = String(prefix || '').trim();
    if (!t || !p || t.length <= p.length) return t;
    if (t.toLowerCase().indexOf(p.toLowerCase()) !== 0) return t;
    var rest = t.slice(p.length);
    var firstRest = rest.charAt(0);
    var lastPref = p.charAt(p.length - 1);
    // Require either a separator char or Latin/digit -> CJK transition
    if (!isBoundaryChar(firstRest) && !(!isCjkChar(lastPref) && isCjkChar(firstRest))) {
      return t;
    }
    var cleaned = rest.replace(SEP_RE, '').trim();
    return cleaned || t;
  }

  function extractCommonPrefix(titles) {
    if (!Array.isArray(titles) || titles.length < 2) return '';
    var cleaned = titles
      .map(function (t) {
        return String(t || '').trim();
      })
      .filter(Boolean);
    if (cleaned.length < 2) return '';

    var first = cleaned[0];
    var maxLen = first.length;
    for (var i = 1; i < cleaned.length; i++) {
      var cur = cleaned[i];
      var limit = Math.min(maxLen, cur.length);
      var k = 0;
      while (k < limit && first.charAt(k).toLowerCase() === cur.charAt(k).toLowerCase()) {
        k++;
      }
      maxLen = k;
      if (maxLen < 2) return '';
    }

    var raw = first.slice(0, maxLen);
    // Trim back to a clean boundary unless every title transitions cleanly right at maxLen
    var allCleanAtEnd = cleaned.every(function (t) {
      if (t.length === maxLen) return true;
      var nextCh = t.charAt(maxLen);
      var prevCh = maxLen > 0 ? t.charAt(maxLen - 1) : '';
      return isBoundaryChar(nextCh) || (!isCjkChar(prevCh) && isCjkChar(nextCh));
    });

    var candidate = '';
    if (allCleanAtEnd) {
      candidate = raw.replace(TRAIL_SEP_RE, '').trim();
    } else {
      // Backtrack to the last separator inside raw
      var lastSep = -1;
      for (var j = raw.length - 1; j >= 0; j--) {
        if (isBoundaryChar(raw.charAt(j))) {
          lastSep = j;
          break;
        }
      }
      if (lastSep >= 2) {
        candidate = raw.slice(0, lastSep).replace(TRAIL_SEP_RE, '').trim();
      }
    }

    if (candidate.length < 2) return '';
    // Ensure at least two items actually shorten to non-empty distinct suffixes
    var validStrips = 0;
    for (var m = 0; m < cleaned.length; m++) {
      var shortOne = stripPrefixFromTitle(cleaned[m], candidate);
      if (shortOne && shortOne !== cleaned[m]) {
        validStrips++;
      }
    }
    return validStrips >= 2 ? candidate : '';
  }

  function resolveGroupKey(item) {
    if (!item || item.isCustom) return '';
    if (typeof item.groupId === 'string' && item.groupId.trim()) {
      return 'gid:' + item.groupId.trim().toLowerCase();
    }
    if (typeof item.sourceMod === 'string' && item.sourceMod.trim()) {
      return 'mod:' + item.sourceMod.trim().toLowerCase();
    }
    return '';
  }

  function fallbackGroupLabel(items) {
    for (var i = 0; i < items.length; i++) {
      if (typeof items[i].groupTitle === 'string' && items[i].groupTitle.trim()) {
        return items[i].groupTitle.trim();
      }
    }
    var common = extractCommonPrefix(
      items.map(function (it) {
        return it.title;
      })
    );
    if (common) return common;

    for (var j = 0; j < items.length; j++) {
      var sm = typeof items[j].sourceMod === 'string' ? items[j].sourceMod.trim() : '';
      if (sm) {
        var dot = sm.lastIndexOf('.');
        return dot >= 0 && dot < sm.length - 1 ? sm.slice(dot + 1) : sm;
      }
    }
    return '';
  }

  function buildTaskbarEntries(openItems) {
    if (!Array.isArray(openItems) || openItems.length === 0) return [];

    var groupBuckets = new Map();
    for (var i = 0; i < openItems.length; i++) {
      var item = openItems[i];
      var gKey = resolveGroupKey(item);
      if (!gKey) continue;
      if (!groupBuckets.has(gKey)) {
        groupBuckets.set(gKey, []);
      }
      groupBuckets.get(gKey).push(item);
    }

    var emittedGroups = new Set();
    var entries = [];

    for (var idx = 0; idx < openItems.length; idx++) {
      var cur = openItems[idx];
      var key = resolveGroupKey(cur);
      var bucket = key ? groupBuckets.get(key) : null;

      if (bucket && bucket.length >= 2) {
        if (emittedGroups.has(key)) continue;
        emittedGroups.add(key);

        var label = fallbackGroupLabel(bucket);
        var members = bucket.map(function (member) {
          var shortTitle = label ? stripPrefixFromTitle(member.title, label) : member.title;
          return Object.assign({}, member, { shortTitle: shortTitle || member.title });
        });

        entries.push({
          kind: 'group',
          groupKey: key,
          label: label || members[0].title,
          items: members
        });
      } else {
        entries.push({
          kind: 'single',
          item: cur
        });
      }
    }

    return entries;
  }

  function buildDrawerSections(catalogItems) {
    if (!Array.isArray(catalogItems) || catalogItems.length === 0) {
      return { registered: [], custom: [] };
    }
    var regItems = [];
    var customItems = [];
    for (var i = 0; i < catalogItems.length; i++) {
      if (catalogItems[i] && catalogItems[i].isCustom) {
        customItems.push(catalogItems[i]);
      } else if (catalogItems[i]) {
        regItems.push(catalogItems[i]);
      }
    }
    return {
      registered: buildTaskbarEntries(regItems),
      custom: customItems
    };
  }

  var ORDER_STORAGE_KEY = 'omniscreen_taskbar_order_v1';

  function getEntryKey(entry) {
    if (!entry) return '';
    if (entry.kind === 'group') return 'group:' + entry.groupKey;
    return entry.item && entry.item.id ? 'single:' + entry.item.id : '';
  }

  function getEntryIds(entry) {
    if (!entry) return [];
    if (entry.kind === 'group') {
      return entry.items.map(function (it) {
        return it.id;
      });
    }
    return entry.item && entry.item.id ? [entry.item.id] : [];
  }

  function applyPanelOrder(items, orderList) {
    if (!Array.isArray(items) || items.length <= 1) return Array.isArray(items) ? items.slice() : [];
    if (!Array.isArray(orderList) || orderList.length === 0) return items.slice();

    var rank = new Map();
    for (var i = 0; i < orderList.length; i++) {
      var id = orderList[i];
      if (typeof id === 'string' && id && !rank.has(id)) {
        rank.set(id, i);
      }
    }

    return items
      .map(function (item, idx) {
        return { item: item, idx: idx, r: rank.has(item.id) ? rank.get(item.id) : Number.MAX_SAFE_INTEGER };
      })
      .sort(function (a, b) {
        if (a.r !== b.r) return a.r - b.r;
        return a.idx - b.idx;
      })
      .map(function (wrap) {
        return wrap.item;
      });
  }

  function mergeOrderWithVisible(existingOrder, visibleOrderedIds) {
    var vis = Array.isArray(visibleOrderedIds)
      ? visibleOrderedIds.filter(function (id) {
          return typeof id === 'string' && id;
        })
      : [];
    var visSet = new Set(vis);
    var prev = Array.isArray(existingOrder) ? existingOrder : [];
    var result = [];
    var seen = new Set();
    var visIdx = 0;

    // Replace visible slots in-place while keeping closed panel positions stable
    for (var i = 0; i < prev.length; i++) {
      var id = prev[i];
      if (typeof id !== 'string' || !id || seen.has(id)) continue;
      if (visSet.has(id)) {
        while (visIdx < vis.length && seen.has(vis[visIdx])) {
          visIdx++;
        }
        if (visIdx < vis.length) {
          result.push(vis[visIdx]);
          seen.add(vis[visIdx]);
          visIdx++;
        }
      } else {
        result.push(id);
        seen.add(id);
      }
    }

    while (visIdx < vis.length) {
      var rem = vis[visIdx++];
      if (!seen.has(rem)) {
        result.push(rem);
        seen.add(rem);
      }
    }

    return result;
  }

  function reorderEntries(entries, draggedEntryKey, targetEntryKey, placeAfter) {
    if (!Array.isArray(entries) || entries.length < 2) return null;
    if (!draggedEntryKey || !targetEntryKey || draggedEntryKey === targetEntryKey) return null;

    var fromIdx = -1;
    var toIdx = -1;
    for (var i = 0; i < entries.length; i++) {
      var k = getEntryKey(entries[i]);
      if (k === draggedEntryKey) fromIdx = i;
      if (k === targetEntryKey) toIdx = i;
    }
    if (fromIdx < 0 || toIdx < 0) return null;

    var next = entries.slice();
    var moved = next.splice(fromIdx, 1)[0];
    var insertIdx = next.findIndex(function (e) {
      return getEntryKey(e) === targetEntryKey;
    });
    if (insertIdx < 0) return null;
    if (placeAfter) insertIdx += 1;
    next.splice(insertIdx, 0, moved);

    var ids = [];
    for (var j = 0; j < next.length; j++) {
      var entryIds = getEntryIds(next[j]);
      for (var m = 0; m < entryIds.length; m++) {
        ids.push(entryIds[m]);
      }
    }
    return ids;
  }

  function reorderGroupMembers(entries, groupKey, draggedId, targetId, placeAfter) {
    if (!Array.isArray(entries) || !groupKey || !draggedId || !targetId || draggedId === targetId) {
      return null;
    }
    var changed = false;
    var ids = [];

    for (var i = 0; i < entries.length; i++) {
      var entry = entries[i];
      if (entry.kind === 'group' && entry.groupKey === groupKey) {
        var list = entry.items.map(function (it) {
          return it.id;
        });
        var fromIdx = list.indexOf(draggedId);
        var toIdx = list.indexOf(targetId);
        if (fromIdx >= 0 && toIdx >= 0) {
          var moved = list.splice(fromIdx, 1)[0];
          var insertIdx = list.indexOf(targetId) + (placeAfter ? 1 : 0);
          list.splice(insertIdx, 0, moved);
          changed = true;
        }
        for (var k = 0; k < list.length; k++) {
          ids.push(list[k]);
        }
      } else {
        var entryIds = getEntryIds(entry);
        for (var m = 0; m < entryIds.length; m++) {
          ids.push(entryIds[m]);
        }
      }
    }
    return changed ? ids : null;
  }

  function loadTaskbarOrder() {
    try {
      var raw = window.localStorage.getItem(ORDER_STORAGE_KEY);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(function (id) {
        return typeof id === 'string' && id.trim().length > 0;
      });
    } catch (_) {
      return [];
    }
  }

  function saveTaskbarOrder(orderList) {
    try {
      if (!Array.isArray(orderList) || orderList.length === 0) {
        window.localStorage.removeItem(ORDER_STORAGE_KEY);
      } else {
        window.localStorage.setItem(ORDER_STORAGE_KEY, JSON.stringify(orderList));
      }
    } catch (_) {}
  }

  function clearTaskbarOrder() {
    try {
      window.localStorage.removeItem(ORDER_STORAGE_KEY);
    } catch (_) {}
  }

  window.OmniTaskbar = {
    extractCommonPrefix: extractCommonPrefix,
    stripPrefixFromTitle: stripPrefixFromTitle,
    buildTaskbarEntries: buildTaskbarEntries,
    buildDrawerSections: buildDrawerSections,
    getEntryKey: getEntryKey,
    getEntryIds: getEntryIds,
    applyPanelOrder: applyPanelOrder,
    mergeOrderWithVisible: mergeOrderWithVisible,
    reorderEntries: reorderEntries,
    reorderGroupMembers: reorderGroupMembers,
    loadTaskbarOrder: loadTaskbarOrder,
    saveTaskbarOrder: saveTaskbarOrder,
    clearTaskbarOrder: clearTaskbarOrder
  };
})();
