import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const dockSrc = readFileSync(new URL('../../WebUI/dock-tree.js', import.meta.url), 'utf8');
const persistSrc = readFileSync(new URL('../../WebUI/omni-persistence.js', import.meta.url), 'utf8');
const win = {};
new Function('window', dockSrc)(win);
new Function('window', persistSrc)(win);
const T = win.OmniDockTree;
const P = win.OmniPersistence;

describe('OmniPersistence URL, schema migration & profile tests', () => {
  describe('normalizeAndValidateUrl & inferTitleFromUrl', () => {
    it('blocks unsafe schemes and normalizes relative, host:port, and bare paths', () => {
      assert.equal(P.normalizeAndValidateUrl('javascript:alert(1)').ok, false);
      assert.equal(P.normalizeAndValidateUrl('DATA:text/html,x').ok, false);
      assert.equal(P.normalizeAndValidateUrl('vbscript:foo').ok, false);
      assert.equal(P.normalizeAndValidateUrl('   ').ok, false);
      assert.deepStrictEqual(P.normalizeAndValidateUrl('/api/v1/rimtalk/ui'), { ok: true, url: '/api/v1/rimtalk/ui' });
      assert.deepStrictEqual(P.normalizeAndValidateUrl('localhost:8767/ui'), { ok: true, url: 'http://localhost:8767/ui' });
      assert.deepStrictEqual(P.normalizeAndValidateUrl('custom/path'), { ok: true, url: '/custom/path' });
    });

    it('infers readable title from /mod/ui and generic URLs', () => {
      assert.equal(P.inferTitleFromUrl('/api/v1/rimtalk/ui?lang=zh', 'Default'), 'rimtalk');
      assert.equal(P.inferTitleFromUrl('/api/v1/omniscreen/health', 'Default'), 'health');
      assert.equal(P.inferTitleFromUrl('/', 'Fallback'), 'Fallback');
    });
  });

  describe('parseSavedTitleOverrides & parseSavedCustomPanels', () => {
    it('trims, truncates title overrides, and deduplicates valid custom panels', () => {
      const overrides = P.parseSavedTitleOverrides({
        ' rimtalk ': '  My RimTalk  ',
        empty: '   ',
        long: 'a'.repeat(80)
      });
      assert.equal(overrides.rimtalk, 'My RimTalk');
      assert.equal('empty' in overrides, false);
      assert.equal(overrides.long.length, 48);

      const custom = P.parseSavedCustomPanels([
        { id: 'c1', title: 'Monitor', url: '/api/v1/omniscreen/health' },
        { id: 'c1', title: 'Dup', url: '/api/v1/omniscreen/health' },
        { id: 'bad', title: 'Bad', url: 'javascript:void(0)' },
        { id: 'c2', title: '', url: '/api/v1/demo/ui' }
      ]);
      assert.deepStrictEqual(custom, [
        { id: 'c1', title: 'Monitor', url: '/api/v1/omniscreen/health' },
        { id: 'c2', title: 'demo', url: '/api/v1/demo/ui' }
      ]);
    });
  });

  describe('Schema v3, v4, and v5 restore planners', () => {
    it('migrates v3 Dockview floatingGroups cleanly', () => {
      const v3 = {
        version: 3,
        layout: {
          panels: {
            rimtalk: { title: 'RimTalk', params: { url: '/api/v1/rimtalk/ui', isCustom: false } },
            bad: { title: 'Bad', params: { url: 'javascript:evil()' } }
          },
          floatingGroups: [
            { data: { id: 'g1', views: ['rimtalk'] }, position: { left: 10, top: 20, width: 600, height: 400 } },
            { data: { id: 'g2', views: ['bad'] }, position: { left: 0, top: 0, width: 400, height: 300 } }
          ]
        },
        snapZones: { g1: 'left' },
        minimizedGroups: ['g1']
      };
      const wins = P.planV3FloatingRestore(v3);
      assert.equal(wins.length, 1);
      assert.deepStrictEqual(wins[0], {
        id: 'rimtalk',
        title: 'RimTalk',
        url: '/api/v1/rimtalk/ui',
        isCustom: false,
        box: { left: 10, top: 20, width: 600, height: 400 },
        snapZone: 'left',
        maximized: false,
        minimized: true
      });
    });

    it('restores v4 flat windows and prunes stale unregistered non-custom panels', () => {
      const regMap = { rimtalk: { id: 'rimtalk', title: 'RimTalk New', url: '/api/v1/rimtalk/ui', allowStyleInjection: true } };
      const v4 = {
        version: 4,
        showSlimTitlebar: true,
        layoutLocked: false,
        titleOverrides: {},
        customPanels: [{ id: 'c1', title: 'Health', url: '/api/v1/omniscreen/health' }],
        windows: [
          { id: 'rimtalk', title: 'Old', url: '/api/v1/rimtalk/ui', isCustom: false, left: 0, top: 0, width: 500, height: 400 },
          { id: 'removed_mod', title: 'Gone', url: '/api/v1/gone/ui', isCustom: false, left: 0, top: 0, width: 400, height: 300 },
          { id: 'c1', title: 'Health', url: '/api/v1/omniscreen/health', isCustom: true, left: 10, top: 10, width: 300, height: 250 }
        ]
      };
      const plan = P.planV4SnapshotRestore(v4, {
        hasFetchedPanelCatalog: true,
        getRegisteredPanelById: (id) => regMap[id] || null
      });
      assert.equal(plan.prunedStale, true);
      assert.equal(plan.showSlimTitlebar, true);
      assert.deepStrictEqual(plan.windows.map((w) => w.id), ['rimtalk', 'c1']);
      assert.equal(plan.windows[0].title, 'RimTalk New');
    });

    it('roundtrips v5 snapshot build -> restore, preserving split tree, themeOverride, and pruning stale panes', () => {
      let tree = T.makeLeaf('rimtalk');
      tree = T.dockPanelIntoTree(tree, 'rimtalk', 'c1', 'right', 0.4);
      tree = T.dockPanelIntoTree(tree, 'c1', 'stale', 'tab');

      const panesMap = new Map([
        ['rimtalk', { id: 'rimtalk', title: 'RimTalk', url: '/api/v1/rimtalk/ui', isCustom: false, styleInject: true, themeOverride: 'cyberpunk', homeDock: null }],
        ['c1', { id: 'c1', title: 'Health', url: '/api/v1/omniscreen/health', isCustom: true, styleInject: false, themeOverride: null, homeDock: { targetId: 'rimtalk', side: 'right', ratio: 0.4 } }],
        ['stale', { id: 'stale', title: 'Stale', url: '/api/v1/stale/ui', isCustom: false, styleInject: true, themeOverride: null, homeDock: null }]
      ]);
      const frameStack = [
        {
          id: 'frame-1',
          box: { left: 20, top: 30, width: 900, height: 600 },
          freeBox: { left: 20, top: 30, width: 900, height: 600 },
          snapZone: null,
          maximized: false,
          minimized: false,
          tree
        }
      ];

      const snap = P.buildWorkspaceSnapshot({
        showSlimTitlebar: false,
        layoutLocked: true,
        titleOverrides: { rimtalk: 'Custom RT' },
        customPanels: [{ id: 'c1', title: 'Health', url: '/api/v1/omniscreen/health' }],
        panesMap,
        frameStack,
        dockTree: T,
        now: 1700000000000
      });

      assert.equal(snap.version, 5);
      assert.equal(snap.layoutLocked, true);

      const plan = P.planV5SnapshotRestore(snap, {
        dockTree: T,
        hasFetchedPanelCatalog: true,
        getRegisteredPanelById: (id) => (id === 'rimtalk' ? { id: 'rimtalk', title: 'RimTalk', url: '/api/v1/rimtalk/ui', allowStyleInjection: true } : null)
      });

      assert.equal(plan.prunedStale, true);
      assert.equal(plan.frames.length, 1);
      assert.deepStrictEqual(T.collectPanelIds(plan.frames[0].tree), ['rimtalk', 'c1']);
      const rtPane = plan.frames[0].pendingPanes.find((p) => p.id === 'rimtalk');
      const c1Pane = plan.frames[0].pendingPanes.find((p) => p.id === 'c1');
      assert.equal(rtPane.title, 'Custom RT');
      assert.equal(rtPane.themeOverride, 'cyberpunk');
      assert.equal(c1Pane.styleInject, false);
      assert.deepStrictEqual(c1Pane.homeDock, { targetId: 'rimtalk', side: 'right', ratio: 0.4 });
    });
  });

  describe('Profiles store & export/import helpers', () => {
    it('initializes default slots from raw workspace when profiles key is missing or corrupt', () => {
      const wsJson = JSON.stringify({ version: 5, frames: [] });
      const loaded = P.parseProfilesStoreJson('{bad', wsJson, 3, (i) => `Slot${i}`);
      assert.equal(loaded.initialized, true);
      assert.equal(loaded.activeSlot, 0);
      assert.equal(loaded.slots.length, 3);
      assert.deepStrictEqual(loaded.slots[0], { name: 'Slot0', workspaceSnapshot: { version: 5, frames: [] } });
      assert.equal(loaded.slots[1].workspaceSnapshot, null);
    });

    it('exports and imports profile payloads, rejecting invalid JSON structures', () => {
      const payload = P.buildExportedProfilePayload({
        version: 5,
        name: '  Combat Preset  ',
        theme: 'cyberpunk',
        workspace: { version: 5, frames: [] }
      });
      const parsed = P.parseImportedProfileJson(JSON.stringify(payload));
      assert.equal(parsed.name, 'Combat Preset');
      assert.equal(parsed.theme, 'cyberpunk');
      assert.deepStrictEqual(parsed.workspace, { version: 5, frames: [] });

      assert.throws(() => P.parseImportedProfileJson('{"foo":1}'));
      assert.throws(() => P.parseImportedProfileJson('not json'));
    });
  });
});
