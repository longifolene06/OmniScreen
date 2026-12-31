import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../../WebUI/omni-bus.js', import.meta.url), 'utf8');
const win = {};
new Function('window', src)(win);
const Bus = win.OmniBus;

describe('OmniBus pure helpers and child relay logic', () => {
  it('parseBusPayload parses valid JSON strings and objects, rejecting malformed input', () => {
    assert.deepStrictEqual(Bus.parseBusPayload('{"topic":"a","payload":1}'), { topic: 'a', payload: 1 });
    assert.deepStrictEqual(Bus.parseBusPayload({ topic: 'b' }), { topic: 'b' });
    assert.equal(Bus.parseBusPayload('{broken json'), null);
    assert.equal(Bus.parseBusPayload('123'), null);
    assert.equal(Bus.parseBusPayload(null), null);
  });

  it('classifyHealthEvent detects programState updates and saveKey transitions', () => {
    const first = Bus.classifyHealthEvent(
      'connected',
      { programState: 'Entry', saveKey: '' },
      'unknown',
      ''
    );
    assert.deepStrictEqual(first, {
      nextProgramState: 'Entry',
      nextSaveKey: '',
      saveChanged: false
    });

    const enteredMap = Bus.classifyHealthEvent(
      'heartbeat',
      { programState: 'Playing', saveKey: 'ColonyA:123' },
      'Entry',
      ''
    );
    assert.deepStrictEqual(enteredMap, {
      nextProgramState: 'Playing',
      nextSaveKey: 'ColonyA:123',
      saveChanged: false
    });

    const switchedSave = Bus.classifyHealthEvent(
      'heartbeat',
      { programState: 'Playing', saveKey: 'ColonyB:456' },
      'Playing',
      'ColonyA:123'
    );
    assert.deepStrictEqual(switchedSave, {
      nextProgramState: 'Playing',
      nextSaveKey: 'ColonyB:456',
      saveChanged: true
    });

    assert.equal(Bus.classifyHealthEvent('message', { topic: 'foo' }, 'Playing', 'ColonyA'), null);
  });

  it('shouldDeliverTopic matches exact topics and wildcard "*"', () => {
    const exact = new Set(['rimtalk:msg']);
    assert.equal(Bus.shouldDeliverTopic(exact, 'rimtalk:msg'), true);
    assert.equal(Bus.shouldDeliverTopic(exact, 'other'), false);

    const wild = new Set(['*']);
    assert.equal(Bus.shouldDeliverTopic(wild, 'anything'), true);
    assert.equal(Bus.shouldDeliverTopic(null, 'anything'), false);
  });

  it('controller relays subscribed topics to matching iframes and routes remote theme events', () => {
    const postedA = [];
    const postedB = [];
    const remoteThemes = [];
    let saveChangedCalls = 0;

    const fakeWinA = { postMessage: (msg) => postedA.push(msg) };
    const fakeWinB = { postMessage: (msg) => postedB.push(msg) };
    const panesMap = new Map([
      ['paneA', { id: 'paneA', iframe: { contentWindow: fakeWinA } }],
      ['paneB', { id: 'paneB', iframe: { contentWindow: fakeWinB } }]
    ]);

    const ctrl = Bus.createController({
      t: (k, a) => (a !== undefined ? `${k}:${a}` : k),
      btnHealthStatus: null,
      resolveApiBaseUrl: () => '/api/v1/omniscreen',
      getPanesMap: () => panesMap,
      onRemoteTheme: (id) => remoteThemes.push(id),
      onSaveChanged: () => { saveChangedCalls++; }
    });

    ctrl.handleChildSubscribeMessage(fakeWinA, 'colony:tick');
    ctrl.handleChildSubscribeMessage(fakeWinB, '*');

    ctrl.handleIncomingBusEvent('message', JSON.stringify({ topic: 'colony:tick', payload: { tick: 42 }, ts: 100 }));
    assert.equal(postedA.length, 1);
    assert.equal(postedA[0].topic, 'colony:tick');
    assert.equal(postedB.length, 1);

    ctrl.handleIncomingBusEvent('message', JSON.stringify({ topic: 'other:evt', payload: {} }));
    assert.equal(postedA.length, 1);
    assert.equal(postedB.length, 2);

    ctrl.handleIncomingBusEvent('message', JSON.stringify({ topic: 'omniscreen:theme', payload: { id: 'cyberpunk' } }));
    assert.deepStrictEqual(remoteThemes, ['cyberpunk']);

    ctrl.handleIncomingBusEvent('connected', JSON.stringify({ programState: 'Playing', saveKey: 'S1' }));
    ctrl.handleIncomingBusEvent('heartbeat', JSON.stringify({ programState: 'Playing', saveKey: 'S2' }));
    assert.equal(saveChangedCalls, 1);

    ctrl.unsubscribeChild('paneA');
    ctrl.handleIncomingBusEvent('message', JSON.stringify({ topic: 'colony:tick', payload: {} }));
    assert.equal(postedA.length, 1);
    assert.equal(postedB.length, 3);
  });
});
