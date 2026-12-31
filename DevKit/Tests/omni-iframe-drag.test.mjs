import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../../WebUI/omni-iframe-drag.js', import.meta.url), 'utf8');
const win = {};
new Function('window', src)(win);
const Drag = win.OmniIframeDrag;

function makeEl({
  tagName = 'DIV',
  id = '',
  className = '',
  attrs = {},
  rect = { left: 0, top: 0, right: 800, bottom: 40, width: 800, height: 40 },
  style = {},
  parentElement = null,
  scrollHeight = 40,
  clientHeight = 40,
  scrollWidth = 800,
  clientWidth = 800,
  isContentEditable = false
} = {}) {
  const attrMap = Object.assign({}, attrs);
  const el = {
    nodeType: 1,
    tagName,
    id,
    className,
    parentElement,
    scrollHeight,
    clientHeight,
    scrollWidth,
    clientWidth,
    isContentEditable,
    _style: style,
    hasAttribute: (k) => Object.prototype.hasOwnProperty.call(attrMap, k),
    getAttribute: (k) => (Object.prototype.hasOwnProperty.call(attrMap, k) ? attrMap[k] : null),
    setAttribute: (k, v) => { attrMap[k] = String(v); },
    getBoundingClientRect: () => rect,
    closest: () => null
  };
  return el;
}

function makeFakeWindow({ width = 800, height = 600 } = {}) {
  const html = makeEl({ tagName: 'HTML', rect: { left: 0, top: 0, right: width, bottom: height, width, height } });
  const body = makeEl({ tagName: 'BODY', parentElement: html, rect: { left: 0, top: 0, right: width, bottom: height, width, height } });
  const doc = {
    documentElement: html,
    body,
    scrollingElement: html
  };
  const cw = {
    innerWidth: width,
    innerHeight: height,
    document: doc,
    getComputedStyle: (el) => Object.assign({
      overflowX: 'visible',
      overflowY: 'visible',
      cursor: 'default',
      userSelect: 'auto',
      flexShrink: '1',
      borderBottomWidth: '0px',
      position: 'static'
    }, el._style || {})
  };
  return { cw, html, body };
}

describe('OmniIframeDrag classification & header detection', () => {
  it('detects semantic <header>, [data-omni-drag], and named header bars while rejecting excluded tags', () => {
    const { cw, body } = makeFakeWindow();

    const header = makeEl({ tagName: 'HEADER', parentElement: body, rect: { left: 0, top: 0, right: 800, bottom: 44, width: 800, height: 44 } });
    assert.equal(Drag.isLikelyPanelHeaderContainer(cw, header), true);

    const namedDiv = makeEl({ tagName: 'DIV', className: 'studio-head', parentElement: body, rect: { left: 0, top: 0, right: 700, bottom: 36, width: 700, height: 36 } });
    assert.equal(Drag.isLikelyPanelHeaderContainer(cw, namedDiv), true);

    const canvas = makeEl({ tagName: 'CANVAS', className: 'topbar', parentElement: body, rect: { left: 0, top: 0, right: 800, bottom: 40, width: 800, height: 40 } });
    assert.equal(Drag.isLikelyPanelHeaderContainer(cw, canvas), false);

    const blocked = makeEl({ tagName: 'HEADER', attrs: { 'data-omni-no-drag': '' }, parentElement: body });
    assert.equal(Drag.isLikelyPanelHeaderContainer(cw, blocked), false);
  });

  it('classifies header, explicit drag, blank area, and rejects interactive controls', () => {
    const { cw, body } = makeFakeWindow();

    const header = makeEl({ tagName: 'HEADER', parentElement: body });
    const btn = makeEl({ tagName: 'BUTTON', parentElement: header });
    const tabDiv = makeEl({ tagName: 'DIV', attrs: { role: 'tab' }, parentElement: header });
    const pointerDiv = makeEl({ tagName: 'DIV', style: { cursor: 'pointer' }, parentElement: body });
    const explicit = makeEl({ tagName: 'DIV', attrs: { 'data-omni-drag': '' }, parentElement: body, rect: { left: 0, top: 100, right: 200, bottom: 140, width: 200, height: 40 } });
    const noDrag = makeEl({ tagName: 'DIV', attrs: { 'data-omni-no-drag': '' }, parentElement: header });
    const blankDiv = makeEl({ tagName: 'DIV', parentElement: body, rect: { left: 0, top: 100, right: 800, bottom: 500, width: 800, height: 400 } });

    assert.equal(Drag.classifyIframeDragCandidate(cw, { target: header, clientX: 100, clientY: 20 }), 'header');
    assert.equal(Drag.classifyIframeDragCandidate(cw, { target: btn, clientX: 100, clientY: 20 }), null);
    assert.equal(Drag.classifyIframeDragCandidate(cw, { target: tabDiv, clientX: 100, clientY: 20 }), null);
    assert.equal(Drag.classifyIframeDragCandidate(cw, { target: pointerDiv, clientX: 100, clientY: 200 }), null);
    assert.equal(Drag.classifyIframeDragCandidate(cw, { target: noDrag, clientX: 100, clientY: 20 }), null);
    assert.equal(Drag.classifyIframeDragCandidate(cw, { target: explicit, clientX: 50, clientY: 120 }), 'explicit');
    assert.equal(Drag.classifyIframeDragCandidate(cw, { target: blankDiv, clientX: 300, clientY: 300 }), 'blank');
  });

  it('rejects clicks near active scrollbar edges', () => {
    const { cw, body } = makeFakeWindow({ width: 500, height: 400 });
    body.scrollHeight = 1200;
    body.clientHeight = 400;
    assert.equal(Drag.isPointOnScrollbar(cw, body, 492, 100), true);
    assert.equal(Drag.isPointOnScrollbar(cw, body, 250, 100), false);
  });
});
