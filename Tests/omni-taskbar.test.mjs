import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../WebUI/omni-taskbar.js', import.meta.url), 'utf8');
const win = {};
new Function('window', src)(win);
const TB = win.OmniTaskbar;

describe('OmniTaskbar grouping and prefix stripping', () => {
  it('extracts common prefixes for CJK and English multi-panel mods', () => {
    assert.equal(TB.extractCommonPrefix(['RimTuber 弹幕窗', 'RimTuber 动态墙']), 'RimTuber');
    assert.equal(TB.extractCommonPrefix(['Phinix Workspace', 'Phinix Sidebar']), 'Phinix');
    assert.equal(TB.extractCommonPrefix(['RimTalk - Chat', 'RimTalk - Status']), 'RimTalk');
    assert.equal(TB.extractCommonPrefix(['Mint Minimap', 'RimTalk']), '');
  });

  it('strips group prefix cleanly without mangling partial word matches', () => {
    assert.equal(TB.stripPrefixFromTitle('RimTuber 弹幕窗', 'RimTuber'), '弹幕窗');
    assert.equal(TB.stripPrefixFromTitle('RimTuber弹幕窗', 'RimTuber'), '弹幕窗');
    assert.equal(TB.stripPrefixFromTitle('Phinix Workspace', 'Phinix'), 'Workspace');
    assert.equal(TB.stripPrefixFromTitle('PhinixExtra', 'Phinix'), 'PhinixExtra');
    assert.equal(TB.stripPrefixFromTitle('RimTuber', 'RimTuber'), 'RimTuber');
  });

  it('groups 2+ open panels sharing groupId or sourceMod into segmented entries and keeps singles standalone', () => {
    const entries = TB.buildTaskbarEntries([
      { id: 'dubs-mint-minimap', title: 'Mint Minimap', sourceMod: 'Longifolene.OmniScreenDubsMintMinimap' },
      { id: 'rimtuber-chat', title: 'RimTuber 弹幕窗', sourceMod: 'maiya.rimtuber', groupId: 'rimtuber' },
      { id: 'rimtalk', title: 'RimTalk', sourceMod: 'Longifolene.RimTalkWebUI' },
      { id: 'rimtuber-feed', title: 'RimTuber 动态墙', sourceMod: 'maiya.rimtuber', groupId: 'rimtuber' },
      { id: 'custom-1', title: 'Wiki', isCustom: true }
    ]);

    assert.equal(entries.length, 4);
    assert.equal(entries[0].kind, 'single');
    assert.equal(entries[0].item.id, 'dubs-mint-minimap');

    assert.equal(entries[1].kind, 'group');
    assert.equal(entries[1].label, 'RimTuber');
    assert.deepEqual(
      entries[1].items.map((x) => [x.id, x.shortTitle]),
      [
        ['rimtuber-chat', '弹幕窗'],
        ['rimtuber-feed', '动态墙']
      ]
    );

    assert.equal(entries[2].kind, 'single');
    assert.equal(entries[2].item.id, 'rimtalk');

    assert.equal(entries[3].kind, 'single');
    assert.equal(entries[3].item.id, 'custom-1');
  });

  it('uses explicit groupTitle when provided and falls back to sourceMod grouping without groupId', () => {
    const entries = TB.buildTaskbarEntries([
      { id: 'phinix-ws', title: 'Phinix Workspace', sourceMod: 'Phinix.Client' },
      { id: 'phinix-sb', title: 'Phinix Sidebar', sourceMod: 'Phinix.Client' },
      { id: 'g1', title: 'Alpha — Map', groupId: 'alpha', groupTitle: 'Alpha' },
      { id: 'g2', title: 'Alpha — Log', groupId: 'alpha', groupTitle: 'Alpha' }
    ]);

    assert.equal(entries.length, 2);
    assert.equal(entries[0].label, 'Phinix');
    assert.deepEqual(
      entries[0].items.map((x) => x.shortTitle),
      ['Workspace', 'Sidebar']
    );
    assert.equal(entries[1].label, 'Alpha');
    assert.deepEqual(
      entries[1].items.map((x) => x.shortTitle),
      ['Map', 'Log']
    );
  });

  it('separates registered grouped entries from custom pages for the launcher drawer', () => {
    const sections = TB.buildDrawerSections([
      { id: 'a', title: 'RimTuber 弹幕窗', sourceMod: 'maiya.rimtuber' },
      { id: 'b', title: 'RimTuber 动态墙', sourceMod: 'maiya.rimtuber' },
      { id: 'c', title: 'RimTalk', sourceMod: 'Longifolene.RimTalkWebUI' },
      { id: 'custom-1', title: 'My Notes', isCustom: true }
    ]);
    assert.equal(sections.registered.length, 2);
    assert.equal(sections.registered[0].kind, 'group');
    assert.equal(sections.registered[1].kind, 'single');
    assert.equal(sections.custom.length, 1);
    assert.equal(sections.custom[0].id, 'custom-1');
  });

  it('applies saved panel order and reorders top-level entries and group segments cleanly', () => {
    const items = [
      { id: 'minimap', title: 'Mint Minimap', sourceMod: 'Longifolene.DMM' },
      { id: 'rimtalk', title: 'RimTalk', sourceMod: 'Longifolene.RT' },
      { id: 'rt-chat', title: 'RimTuber 弹幕窗', sourceMod: 'maiya.rimtuber' },
      { id: 'rt-feed', title: 'RimTuber 动态墙', sourceMod: 'maiya.rimtuber' }
    ];

    const entries = TB.buildTaskbarEntries(items);
    // Move RimTuber group before Mint Minimap
    const movedGroupIds = TB.reorderEntries(entries, 'group:mod:maiya.rimtuber', 'single:minimap', false);
    assert.deepEqual(movedGroupIds, ['rt-chat', 'rt-feed', 'minimap', 'rimtalk']);

    // Re-apply saved order -> group now renders first
    const orderedItems = TB.applyPanelOrder(items, movedGroupIds);
    const orderedEntries = TB.buildTaskbarEntries(orderedItems);
    assert.equal(orderedEntries[0].kind, 'group');
    assert.equal(orderedEntries[1].item.id, 'minimap');
    assert.equal(orderedEntries[2].item.id, 'rimtalk');

    // Reorder segments inside RimTuber group (move 动态墙 before 弹幕窗)
    const swappedSegIds = TB.reorderGroupMembers(orderedEntries, 'mod:maiya.rimtuber', 'rt-feed', 'rt-chat', false);
    assert.deepEqual(swappedSegIds, ['rt-feed', 'rt-chat', 'minimap', 'rimtalk']);

    // Merge with an existing order that includes a closed panel ('closed-x')
    const merged = TB.mergeOrderWithVisible(['minimap', 'closed-x', 'rimtalk'], ['rimtalk', 'minimap']);
    assert.deepEqual(merged, ['rimtalk', 'closed-x', 'minimap']);
  });
});
