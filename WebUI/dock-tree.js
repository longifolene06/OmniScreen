/**
 * OmniScreen v1.3.0 — Pure Vanilla Split/Tab Layout Tree Engine (Zero Dependencies)
 * Exposes window.OmniDockTree for deterministic split/tab/detach/dock-back/prune operations.
 */
(function () {
  'use strict';

  var nodeSeq = 1;

  function nextNodeId(prefix) {
    return (prefix || 'node') + '-' + String(nodeSeq++);
  }

  function clampRatio(value, fallback) {
    var num = Number(value);
    if (!Number.isFinite(num)) {
      return typeof fallback === 'number' ? fallback : 0.5;
    }
    return Math.max(0.15, Math.min(0.85, num));
  }

  function normalizeSide(rawSide) {
    var s = typeof rawSide === 'string' ? rawSide.trim().toLowerCase() : '';
    if (s === 'left' || s === 'right' || s === 'top' || s === 'bottom' || s === 'tab') {
      return s;
    }
    return 'right';
  }

  function makeLeaf(panelIds, activeId, opts) {
    var tabs = [];
    var seen = new Set();
    (Array.isArray(panelIds) ? panelIds : [panelIds]).forEach(function (id) {
      if (typeof id === 'string' && id.trim() && !seen.has(id.trim())) {
        seen.add(id.trim());
        tabs.push(id.trim());
      }
    });
    var chosenActive =
      typeof activeId === 'string' && tabs.indexOf(activeId) >= 0
        ? activeId
        : tabs[0] || '';
    var extra = opts && typeof opts === 'object' ? opts : {};
    return {
      type: 'tabs',
      nodeId: extra.nodeId || nextNodeId('leaf'),
      tabs: tabs,
      activeTabId: chosenActive,
      collapsed: Boolean(extra.collapsed)
    };
  }

  function makeSplit(direction, ratio, first, second, opts) {
    var extra = opts && typeof opts === 'object' ? opts : {};
    return {
      type: 'split',
      nodeId: extra.nodeId || nextNodeId('split'),
      direction: direction === 'vertical' ? 'vertical' : 'horizontal',
      ratio: clampRatio(ratio, 0.5),
      first: first,
      second: second
    };
  }

  function collectPanelIds(node, out) {
    var list = out || [];
    if (!node) return list;
    if (node.type === 'tabs') {
      for (var i = 0; i < node.tabs.length; i++) {
        list.push(node.tabs[i]);
      }
    } else if (node.type === 'split') {
      collectPanelIds(node.first, list);
      collectPanelIds(node.second, list);
    }
    return list;
  }

  function collectLeaves(node, out) {
    var list = out || [];
    if (!node) return list;
    if (node.type === 'tabs') {
      list.push(node);
    } else if (node.type === 'split') {
      collectLeaves(node.first, list);
      collectLeaves(node.second, list);
    }
    return list;
  }

  function countPanels(node) {
    return collectPanelIds(node).length;
  }

  function isCompositeTree(node) {
    if (!node) return false;
    if (node.type === 'split') return true;
    return node.type === 'tabs' && node.tabs.length > 1;
  }

  function findLeafByPanelId(node, panelId) {
    if (!node || !panelId) return null;
    if (node.type === 'tabs') {
      return node.tabs.indexOf(panelId) >= 0 ? node : null;
    }
    if (node.type === 'split') {
      return findLeafByPanelId(node.first, panelId) || findLeafByPanelId(node.second, panelId);
    }
    return null;
  }

  function findNodeById(node, nodeId) {
    if (!node || !nodeId) return null;
    if (node.nodeId === nodeId) return node;
    if (node.type === 'split') {
      return findNodeById(node.first, nodeId) || findNodeById(node.second, nodeId);
    }
    return null;
  }

  function findParentOfNode(root, targetNodeId) {
    if (!root || root.type !== 'split' || !targetNodeId) return null;
    if (root.first && root.first.nodeId === targetNodeId) {
      return { parent: root, branch: 'first', sibling: root.second };
    }
    if (root.second && root.second.nodeId === targetNodeId) {
      return { parent: root, branch: 'second', sibling: root.first };
    }
    return (
      findParentOfNode(root.first, targetNodeId) ||
      findParentOfNode(root.second, targetNodeId)
    );
  }

  function replaceNode(root, targetNodeId, replacement) {
    if (!root) return replacement;
    if (root.nodeId === targetNodeId) return replacement;
    if (root.type === 'split') {
      var nextFirst = replaceNode(root.first, targetNodeId, replacement);
      var nextSecond = replaceNode(root.second, targetNodeId, replacement);
      if (nextFirst !== root.first || nextSecond !== root.second) {
        root.first = nextFirst;
        root.second = nextSecond;
      }
    }
    return root;
  }

  function findDetachDockHint(root, panelId) {
    var leaf = findLeafByPanelId(root, panelId);
    if (!leaf) return null;

    if (leaf.tabs.length > 1) {
      var peerId = leaf.tabs.find(function (id) {
        return id !== panelId;
      });
      if (peerId) {
        return { targetId: peerId, side: 'tab', ratio: 0.5 };
      }
    }

    var parentInfo = findParentOfNode(root, leaf.nodeId);
    if (!parentInfo || !parentInfo.sibling) return null;

    var sibIds = collectPanelIds(parentInfo.sibling);
    var targetId = sibIds[0] || '';
    if (!targetId) return null;

    var side;
    var ratio;
    if (parentInfo.parent.direction === 'horizontal') {
      if (parentInfo.branch === 'first') {
        side = 'left';
        ratio = clampRatio(parentInfo.parent.ratio, 0.5);
      } else {
        side = 'right';
        ratio = clampRatio(1 - parentInfo.parent.ratio, 0.5);
      }
    } else {
      if (parentInfo.branch === 'first') {
        side = 'top';
        ratio = clampRatio(parentInfo.parent.ratio, 0.5);
      } else {
        side = 'bottom';
        ratio = clampRatio(1 - parentInfo.parent.ratio, 0.5);
      }
    }

    return { targetId: targetId, side: side, ratio: ratio };
  }

  function dockPanelIntoTree(root, targetPanelId, newPanelId, rawSide, rawRatio, opts) {
    if (!root || !targetPanelId || !newPanelId || targetPanelId === newPanelId) {
      return root;
    }

    // Ensure newPanelId is not duplicated if already in tree
    var cleanRoot = removePanelFromTree(root, newPanelId);
    if (!cleanRoot) {
      return makeLeaf([newPanelId], newPanelId, opts);
    }

    var targetLeaf = findLeafByPanelId(cleanRoot, targetPanelId);
    if (!targetLeaf) {
      var leaves = collectLeaves(cleanRoot);
      targetLeaf = leaves[0] || null;
    }
    if (!targetLeaf) {
      return makeLeaf([newPanelId], newPanelId, opts);
    }

    var side = normalizeSide(rawSide);
    if (side === 'tab') {
      if (targetLeaf.tabs.indexOf(newPanelId) < 0) {
        targetLeaf.tabs.push(newPanelId);
      }
      targetLeaf.activeTabId = newPanelId;
      targetLeaf.collapsed = false;
      return cleanRoot;
    }

    var direction = side === 'left' || side === 'right' ? 'horizontal' : 'vertical';
    var paneShare = clampRatio(rawRatio, 0.5);
    var newLeaf = makeLeaf([newPanelId], newPanelId, {
      collapsed: Boolean(opts && opts.collapsed)
    });

    var splitNode;
    if (side === 'left' || side === 'top') {
      splitNode = makeSplit(direction, paneShare, newLeaf, targetLeaf);
    } else {
      splitNode = makeSplit(direction, clampRatio(1 - paneShare, 0.5), targetLeaf, newLeaf);
    }

    return replaceNode(cleanRoot, targetLeaf.nodeId, splitNode);
  }

  function removePanelFromTree(root, panelId) {
    if (!root || !panelId) return root;
    if (root.type === 'tabs') {
      var idx = root.tabs.indexOf(panelId);
      if (idx < 0) return root;
      root.tabs.splice(idx, 1);
      if (root.tabs.length === 0) return null;
      if (root.activeTabId === panelId || root.tabs.indexOf(root.activeTabId) < 0) {
        root.activeTabId = root.tabs[Math.min(idx, root.tabs.length - 1)] || root.tabs[0];
      }
      return root;
    }

    if (root.type === 'split') {
      var nextFirst = removePanelFromTree(root.first, panelId);
      var nextSecond = removePanelFromTree(root.second, panelId);
      if (!nextFirst && !nextSecond) return null;
      if (!nextFirst) {
        if (nextSecond.type === 'tabs') nextSecond.collapsed = false;
        return nextSecond;
      }
      if (!nextSecond) {
        if (nextFirst.type === 'tabs') nextFirst.collapsed = false;
        return nextFirst;
      }
      root.first = nextFirst;
      root.second = nextSecond;
      return root;
    }

    return root;
  }

  function setActivePanelInTree(root, panelId) {
    var leaf = findLeafByPanelId(root, panelId);
    if (!leaf) return false;
    leaf.activeTabId = panelId;
    leaf.collapsed = false;
    return true;
  }

  function isPanelVisibleInTree(root, panelId) {
    var leaf = findLeafByPanelId(root, panelId);
    if (!leaf) return false;
    if (leaf.collapsed) return false;
    return leaf.activeTabId === panelId;
  }

  function getPanelDockModeInTree(root, panelId) {
    var leaf = findLeafByPanelId(root, panelId);
    if (!leaf) return 'standalone';
    if (leaf.tabs.length > 1) return 'tab';
    if (root && root.type === 'split') return 'split';
    return 'standalone';
  }

  function serializeTree(node) {
    if (!node) return null;
    if (node.type === 'tabs') {
      return {
        type: 'tabs',
        tabs: node.tabs.slice(),
        activeTabId: node.activeTabId,
        collapsed: Boolean(node.collapsed)
      };
    }
    if (node.type === 'split') {
      return {
        type: 'split',
        direction: node.direction === 'vertical' ? 'vertical' : 'horizontal',
        ratio: clampRatio(node.ratio, 0.5),
        first: serializeTree(node.first),
        second: serializeTree(node.second)
      };
    }
    return null;
  }

  function deserializeTree(raw, filterPanelId) {
    if (!raw || typeof raw !== 'object') return null;

    if (raw.type === 'tabs' || Array.isArray(raw.tabs)) {
      var validTabs = [];
      var seen = new Set();
      (Array.isArray(raw.tabs) ? raw.tabs : []).forEach(function (id) {
        if (typeof id !== 'string' || !id.trim()) return;
        var clean = id.trim();
        var mapped = typeof filterPanelId === 'function' ? filterPanelId(clean) : clean;
        if (!mapped || seen.has(mapped)) return;
        seen.add(mapped);
        validTabs.push(mapped);
      });
      if (validTabs.length === 0) return null;
      var active =
        typeof raw.activeTabId === 'string' && validTabs.indexOf(raw.activeTabId) >= 0
          ? raw.activeTabId
          : validTabs[0];
      return makeLeaf(validTabs, active, { collapsed: Boolean(raw.collapsed) });
    }

    if (raw.type === 'split') {
      var first = deserializeTree(raw.first, filterPanelId);
      var second = deserializeTree(raw.second, filterPanelId);
      if (!first && !second) return null;
      if (!first) {
        if (second.type === 'tabs') second.collapsed = false;
        return second;
      }
      if (!second) {
        if (first.type === 'tabs') first.collapsed = false;
        return first;
      }
      return makeSplit(raw.direction, raw.ratio, first, second);
    }

    return null;
  }

  function resolveDockDropZone(clientX, clientY, leafRect) {
    if (!leafRect || leafRect.width < 60 || leafRect.height < 60) return null;
    if (
      clientX < leafRect.left ||
      clientX > leafRect.right ||
      clientY < leafRect.top ||
      clientY > leafRect.bottom
    ) {
      return null;
    }

    var nx = (clientX - leafRect.left) / leafRect.width;
    var ny = (clientY - leafRect.top) / leafRect.height;

    var side = 'tab';
    if (nx < 0.27 && nx <= ny && nx <= 1 - ny) {
      side = 'left';
    } else if (nx > 0.73 && 1 - nx <= ny && 1 - nx <= 1 - ny) {
      side = 'right';
    } else if (ny < 0.25) {
      side = 'top';
    } else if (ny > 0.75) {
      side = 'bottom';
    } else {
      side = 'tab';
    }

    var halfW = Math.round(leafRect.width / 2);
    var halfH = Math.round(leafRect.height / 2);
    var previewRect;
    if (side === 'left') {
      previewRect = { left: leafRect.left, top: leafRect.top, width: halfW, height: leafRect.height };
    } else if (side === 'right') {
      previewRect = { left: leafRect.left + halfW, top: leafRect.top, width: leafRect.width - halfW, height: leafRect.height };
    } else if (side === 'top') {
      previewRect = { left: leafRect.left, top: leafRect.top, width: leafRect.width, height: halfH };
    } else if (side === 'bottom') {
      previewRect = { left: leafRect.left, top: leafRect.top + halfH, width: leafRect.width, height: leafRect.height - halfH };
    } else {
      previewRect = {
        left: leafRect.left + 6,
        top: leafRect.top + 6,
        width: Math.max(40, leafRect.width - 12),
        height: Math.max(40, leafRect.height - 12)
      };
    }

    return { side: side, previewRect: previewRect };
  }

  window.OmniDockTree = {
    clampRatio: clampRatio,
    normalizeSide: normalizeSide,
    makeLeaf: makeLeaf,
    makeSplit: makeSplit,
    collectPanelIds: collectPanelIds,
    collectLeaves: collectLeaves,
    countPanels: countPanels,
    isCompositeTree: isCompositeTree,
    findLeafByPanelId: findLeafByPanelId,
    findNodeById: findNodeById,
    findParentOfNode: findParentOfNode,
    findDetachDockHint: findDetachDockHint,
    dockPanelIntoTree: dockPanelIntoTree,
    removePanelFromTree: removePanelFromTree,
    setActivePanelInTree: setActivePanelInTree,
    isPanelVisibleInTree: isPanelVisibleInTree,
    getPanelDockModeInTree: getPanelDockModeInTree,
    serializeTree: serializeTree,
    deserializeTree: deserializeTree,
    resolveDockDropZone: resolveDockDropZone
  };
})();
