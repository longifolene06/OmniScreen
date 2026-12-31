import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../../WebUI/dock-tree.js', import.meta.url), 'utf8');
const win = {};
new Function('window', src)(win);
const T = win.OmniDockTree;

function stripNodeIds(node) {
  if (!node) return null;
  if (node.type === 'tabs') {
    return {
      type: 'tabs',
      tabs: node.tabs.slice(),
      activeTabId: node.activeTabId,
      collapsed: node.collapsed
    };
  }
  if (node.type === 'split') {
    return {
      type: 'split',
      direction: node.direction,
      ratio: node.ratio,
      first: stripNodeIds(node.first),
      second: stripNodeIds(node.second)
    };
  }
  return node;
}

describe('OmniDockTree characterization tests', () => {
  describe('clampRatio', () => {
    it('falls back to 0.5 or provided numeric fallback on non-finite values', () => {
      assert.equal(T.clampRatio(NaN), 0.5);
      assert.equal(T.clampRatio(undefined), 0.5);
      assert.equal(T.clampRatio('abc'), 0.5);
      assert.equal(T.clampRatio(Infinity), 0.5);
      assert.equal(T.clampRatio(-Infinity, 0.3), 0.3);
      assert.equal(T.clampRatio('bad', 0.42), 0.42);
      assert.equal(T.clampRatio('bad', 'not-a-number'), 0.5);
    });

    it('clamps finite values to [0.15, 0.85]', () => {
      assert.equal(T.clampRatio(0), 0.15);
      assert.equal(T.clampRatio(-1), 0.15);
      assert.equal(T.clampRatio(0.149), 0.15);
      assert.equal(T.clampRatio(0.15), 0.15);
      assert.equal(T.clampRatio(0.5), 0.5);
      assert.equal(T.clampRatio(0.85), 0.85);
      assert.equal(T.clampRatio(0.851), 0.85);
      assert.equal(T.clampRatio(1), 0.85);
      assert.equal(T.clampRatio('0.6'), 0.6);
      assert.equal(T.clampRatio(null), 0.15);
    });
  });

  describe('normalizeSide', () => {
    it('normalizes valid sides ignoring case and surrounding whitespace', () => {
      assert.equal(T.normalizeSide('left'), 'left');
      assert.equal(T.normalizeSide('  LEFT '), 'left');
      assert.equal(T.normalizeSide('Right'), 'right');
      assert.equal(T.normalizeSide('\ttop\n'), 'top');
      assert.equal(T.normalizeSide('BOTTOM'), 'bottom');
      assert.equal(T.normalizeSide(' TaB '), 'tab');
    });

    it('falls back to "right" for invalid or non-string values', () => {
      assert.equal(T.normalizeSide(''), 'right');
      assert.equal(T.normalizeSide('center'), 'right');
      assert.equal(T.normalizeSide(null), 'right');
      assert.equal(T.normalizeSide(undefined), 'right');
      assert.equal(T.normalizeSide(42), 'right');
    });
  });

  describe('makeLeaf', () => {
    it('deduplicates, trims whitespace, and ignores empty or non-string entries', () => {
      const leaf = T.makeLeaf([' a ', 'b', 'a', '', '   ', null, 123, ' b '], 'b');
      assert.equal(leaf.type, 'tabs');
      assert.match(leaf.nodeId, /^leaf-\d+$/);
      assert.deepStrictEqual(leaf.tabs, ['a', 'b']);
      assert.equal(leaf.activeTabId, 'b');
      assert.equal(leaf.collapsed, false);
    });

    it('accepts a single panelId and falls back activeTabId to first tab when missing', () => {
      const single = T.makeLeaf('panel-1', 'non-existent');
      assert.deepStrictEqual(single.tabs, ['panel-1']);
      assert.equal(single.activeTabId, 'panel-1');

      const empty = T.makeLeaf([], 'x', { collapsed: true });
      assert.deepStrictEqual(empty.tabs, []);
      assert.equal(empty.activeTabId, '');
      assert.equal(empty.collapsed, true);
    });
  });

  describe('makeSplit and tree queries', () => {
    it('constructs splits and supports collect/count/find/isComposite helpers', () => {
      const a = T.makeLeaf(['a'], 'a');
      const b = T.makeLeaf(['b', 'c'], 'c');
      const root = T.makeSplit('horizontal', 0.4, a, b);

      assert.equal(root.type, 'split');
      assert.equal(root.direction, 'horizontal');
      assert.equal(root.ratio, 0.4);
      assert.deepStrictEqual(T.collectPanelIds(root), ['a', 'b', 'c']);
      assert.equal(T.collectLeaves(root).length, 2);
      assert.equal(T.countPanels(root), 3);
      assert.equal(T.isCompositeTree(root), true);
      assert.equal(T.isCompositeTree(a), false);
      assert.equal(T.isCompositeTree(b), true);
      assert.equal(T.isCompositeTree(null), false);

      assert.equal(T.findLeafByPanelId(root, 'c'), b);
      assert.equal(T.findLeafByPanelId(root, 'missing'), null);
      assert.equal(T.findNodeById(root, a.nodeId), a);
      assert.deepStrictEqual(T.findParentOfNode(root, b.nodeId), {
        parent: root,
        branch: 'second',
        sibling: a
      });
    });

    it('defaults non-vertical split direction to horizontal', () => {
      const s = T.makeSplit('diagonal', 0.99, T.makeLeaf('a'), T.makeLeaf('b'));
      assert.equal(s.direction, 'horizontal');
      assert.equal(s.ratio, 0.85);
    });
  });

  describe('dockPanelIntoTree', () => {
    it('docks into left, right, top, bottom, and tab positions', () => {
      const leftTree = T.dockPanelIntoTree(T.makeLeaf('a'), 'a', 'b', 'left', 0.3);
      assert.deepStrictEqual(stripNodeIds(leftTree), {
        type: 'split',
        direction: 'horizontal',
        ratio: 0.3,
        first: { type: 'tabs', tabs: ['b'], activeTabId: 'b', collapsed: false },
        second: { type: 'tabs', tabs: ['a'], activeTabId: 'a', collapsed: false }
      });

      const rightTree = T.dockPanelIntoTree(T.makeLeaf('a'), 'a', 'b', 'right', 0.3);
      assert.deepStrictEqual(stripNodeIds(rightTree), {
        type: 'split',
        direction: 'horizontal',
        ratio: 0.7,
        first: { type: 'tabs', tabs: ['a'], activeTabId: 'a', collapsed: false },
        second: { type: 'tabs', tabs: ['b'], activeTabId: 'b', collapsed: false }
      });

      const topTree = T.dockPanelIntoTree(T.makeLeaf('a'), 'a', 'b', 'top', 0.4);
      assert.deepStrictEqual(stripNodeIds(topTree), {
        type: 'split',
        direction: 'vertical',
        ratio: 0.4,
        first: { type: 'tabs', tabs: ['b'], activeTabId: 'b', collapsed: false },
        second: { type: 'tabs', tabs: ['a'], activeTabId: 'a', collapsed: false }
      });

      const bottomTree = T.dockPanelIntoTree(T.makeLeaf('a'), 'a', 'b', 'bottom', 0.4);
      assert.deepStrictEqual(stripNodeIds(bottomTree), {
        type: 'split',
        direction: 'vertical',
        ratio: 0.6,
        first: { type: 'tabs', tabs: ['a'], activeTabId: 'a', collapsed: false },
        second: { type: 'tabs', tabs: ['b'], activeTabId: 'b', collapsed: false }
      });

      const tabTree = T.dockPanelIntoTree(
        T.makeLeaf('a', 'a', { collapsed: true }),
        'a',
        'b',
        'tab'
      );
      assert.deepStrictEqual(stripNodeIds(tabTree), {
        type: 'tabs',
        tabs: ['a', 'b'],
        activeTabId: 'b',
        collapsed: false
      });
    });

    it('removes existing duplicate panelId before re-docking', () => {
      let tree = T.makeLeaf('a');
      tree = T.dockPanelIntoTree(tree, 'a', 'b', 'right', 0.5);
      tree = T.dockPanelIntoTree(tree, 'a', 'b', 'tab');
      assert.deepStrictEqual(stripNodeIds(tree), {
        type: 'tabs',
        tabs: ['a', 'b'],
        activeTabId: 'b',
        collapsed: false
      });
    });
  });

  describe('removePanelFromTree', () => {
    it('collapses a split into the remaining subtree and uncollapses a promoted leaf', () => {
      const a = T.makeLeaf('a', 'a', { collapsed: true });
      const b = T.makeLeaf('b');
      const root = T.makeSplit('horizontal', 0.5, a, b);

      const after = T.removePanelFromTree(root, 'b');
      assert.deepStrictEqual(stripNodeIds(after), {
        type: 'tabs',
        tabs: ['a'],
        activeTabId: 'a',
        collapsed: false
      });
    });

    it('updates activeTabId when removing the active tab from a multi-tab leaf', () => {
      const leaf = T.makeLeaf(['a', 'b', 'c'], 'b');
      const after = T.removePanelFromTree(leaf, 'b');
      assert.deepStrictEqual(after.tabs, ['a', 'c']);
      assert.equal(after.activeTabId, 'c');

      const afterLast = T.removePanelFromTree(T.makeLeaf('only'), 'only');
      assert.equal(afterLast, null);
    });
  });

  describe('serializeTree and deserializeTree', () => {
    it('roundtrips nested split/tab structures without nodeId', () => {
      let tree = T.makeLeaf('a');
      tree = T.dockPanelIntoTree(tree, 'a', 'b', 'tab');
      tree = T.dockPanelIntoTree(tree, 'a', 'c', 'bottom', 0.35, { collapsed: true });

      const serialized = T.serializeTree(tree);
      assert.equal('nodeId' in serialized, false);

      const restored = T.deserializeTree(serialized);
      assert.deepStrictEqual(T.serializeTree(restored), serialized);
      assert.deepStrictEqual(stripNodeIds(restored), stripNodeIds(tree));
    });

    it('supports filterPanelId mapping and dropping, returning null if all dropped', () => {
      const raw = {
        type: 'tabs',
        tabs: ['a', 'b', 'c'],
        activeTabId: 'b',
        collapsed: false
      };

      const filtered = T.deserializeTree(raw, (id) => {
        if (id === 'a') return 'a_mapped';
        if (id === 'b') return 'b';
        return null;
      });
      assert.deepStrictEqual(stripNodeIds(filtered), {
        type: 'tabs',
        tabs: ['a_mapped', 'b'],
        activeTabId: 'b',
        collapsed: false
      });

      const allDropped = T.deserializeTree(raw, () => null);
      assert.equal(allDropped, null);
    });

    it('promotes the surviving side of a split and resets collapsed to false', () => {
      const raw = {
        type: 'split',
        direction: 'horizontal',
        ratio: 0.5,
        first: { type: 'tabs', tabs: ['drop-me'], activeTabId: 'drop-me', collapsed: false },
        second: { type: 'tabs', tabs: ['keep-me'], activeTabId: 'keep-me', collapsed: true }
      };

      const restored = T.deserializeTree(raw, (id) => (id === 'keep-me' ? id : null));
      assert.deepStrictEqual(stripNodeIds(restored), {
        type: 'tabs',
        tabs: ['keep-me'],
        activeTabId: 'keep-me',
        collapsed: false
      });
    });
  });

  describe('resolveDockDropZone', () => {
    const rect = { left: 100, top: 200, right: 500, bottom: 500, width: 400, height: 300 };

    it('returns null when rect is too small or point is outside', () => {
      assert.equal(T.resolveDockDropZone(10, 10, null), null);
      assert.equal(
        T.resolveDockDropZone(30, 30, { left: 0, top: 0, right: 59, bottom: 100, width: 59, height: 100 }),
        null
      );
      assert.equal(
        T.resolveDockDropZone(30, 30, { left: 0, top: 0, right: 100, bottom: 59, width: 100, height: 59 }),
        null
      );
      assert.equal(T.resolveDockDropZone(99, 300, rect), null);
      assert.equal(T.resolveDockDropZone(501, 300, rect), null);
      assert.equal(T.resolveDockDropZone(200, 199, rect), null);
      assert.equal(T.resolveDockDropZone(200, 501, rect), null);
    });

    it('resolves all five drop zones with expected previewRect', () => {
      const left = T.resolveDockDropZone(120, 350, rect);
      assert.equal(left.side, 'left');
      assert.deepStrictEqual(left.previewRect, { left: 100, top: 200, width: 200, height: 300 });

      const right = T.resolveDockDropZone(480, 350, rect);
      assert.equal(right.side, 'right');
      assert.deepStrictEqual(right.previewRect, { left: 300, top: 200, width: 200, height: 300 });

      const top = T.resolveDockDropZone(300, 220, rect);
      assert.equal(top.side, 'top');
      assert.deepStrictEqual(top.previewRect, { left: 100, top: 200, width: 400, height: 150 });

      const bottom = T.resolveDockDropZone(300, 480, rect);
      assert.equal(bottom.side, 'bottom');
      assert.deepStrictEqual(bottom.previewRect, { left: 100, top: 350, width: 400, height: 150 });

      const tab = T.resolveDockDropZone(300, 350, rect);
      assert.equal(tab.side, 'tab');
      assert.deepStrictEqual(tab.previewRect, { left: 106, top: 206, width: 388, height: 288 });
    });
  });

  describe('detach hint, dock mode, visibility, and active tab switching', () => {
    it('findDetachDockHint returns tab hint for multi-tab leaf and directional hints for splits', () => {
      const tabLeaf = T.makeLeaf(['a', 'b'], 'a');
      assert.deepStrictEqual(T.findDetachDockHint(tabLeaf, 'a'), {
        targetId: 'b',
        side: 'tab',
        ratio: 0.5
      });

      const hSplit = T.makeSplit('horizontal', 0.35, T.makeLeaf('a'), T.makeLeaf('b'));
      assert.deepStrictEqual(T.findDetachDockHint(hSplit, 'a'), {
        targetId: 'b',
        side: 'left',
        ratio: 0.35
      });
      assert.deepStrictEqual(T.findDetachDockHint(hSplit, 'b'), {
        targetId: 'a',
        side: 'right',
        ratio: 0.65
      });

      const vSplit = T.makeSplit('vertical', 0.4, T.makeLeaf('top'), T.makeLeaf('bot'));
      assert.deepStrictEqual(T.findDetachDockHint(vSplit, 'top'), {
        targetId: 'bot',
        side: 'top',
        ratio: 0.4
      });
      assert.deepStrictEqual(T.findDetachDockHint(vSplit, 'bot'), {
        targetId: 'top',
        side: 'bottom',
        ratio: 0.6
      });

      assert.equal(T.findDetachDockHint(T.makeLeaf('solo'), 'solo'), null);
    });

    it('getPanelDockModeInTree distinguishes standalone, tab, and split', () => {
      const solo = T.makeLeaf('a');
      assert.equal(T.getPanelDockModeInTree(solo, 'a'), 'standalone');
      assert.equal(T.getPanelDockModeInTree(solo, 'missing'), 'standalone');

      const splitWithTabs = T.makeSplit('horizontal', 0.5, T.makeLeaf(['a', 'b'], 'a'), T.makeLeaf('c'));
      assert.equal(T.getPanelDockModeInTree(splitWithTabs, 'a'), 'tab');
      assert.equal(T.getPanelDockModeInTree(splitWithTabs, 'c'), 'split');
    });

    it('isPanelVisibleInTree and setActivePanelInTree reflect active and collapsed state', () => {
      const leaf = T.makeLeaf(['a', 'b'], 'a', { collapsed: true });
      assert.equal(T.isPanelVisibleInTree(leaf, 'a'), false);
      assert.equal(T.isPanelVisibleInTree(leaf, 'b'), false);

      assert.equal(T.setActivePanelInTree(leaf, 'missing'), false);
      assert.equal(T.setActivePanelInTree(leaf, 'b'), true);
      assert.equal(leaf.collapsed, false);
      assert.equal(T.isPanelVisibleInTree(leaf, 'b'), true);
      assert.equal(T.isPanelVisibleInTree(leaf, 'a'), false);
    });
  });
});
