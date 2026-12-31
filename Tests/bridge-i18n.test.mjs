import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../WebUI/sdk/bridge.js', import.meta.url), 'utf8');

function loadBridge({ fetchImpl } = {}) {
  const attrs = new Map();
  const docEl = {
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; }
  };
  const doc = {
    currentScript: null,
    documentElement: docEl,
    head: null,
    body: null,
    addEventListener() {},
    getElementById() { return null; }
  };
  const win = {
    self: null,
    top: null,
    location: { href: 'http://127.0.0.1:8765/api/v1/demo/ui', origin: 'http://127.0.0.1:8765', search: '' },
    localStorage: { getItem() { return null; }, setItem() {} },
    addEventListener() {},
    fetch: fetchImpl
  };
  win.self = win;
  win.top = win;
  new Function('window', 'document', src)(win, doc);
  return win.OmniScreen;
}

describe('OmniScreen bridge.js i18n SDK', () => {
  it('formatString replaces {0}, {1}, repeated placeholders and preserves missing slots', () => {
    const sdk = loadBridge();
    assert.equal(sdk.formatString('Hello {0}, count={1}, again={0}', 'RimWorld', 42), 'Hello RimWorld, count=42, again=RimWorld');
    assert.equal(sdk.formatString('Zero={0}, False={1}, Empty="{2}"', 0, false, ''), 'Zero=0, False=false, Empty=""');
    assert.equal(sdk.formatString('Keep {0} and {2}', 'A'), 'Keep A and {2}');
    assert.equal(sdk.formatString(null, 'X'), '');
    assert.equal(sdk.formatString('Plain text'), 'Plain text');
  });

  it('getTranslations fetches, caches per (prefix, lang), clones results, and supports force refresh', async () => {
    const calls = [];
    const sdk = loadBridge({
      fetchImpl: async (url) => {
        if (url.endsWith('/theme')) {
          return { ok: false, headers: { get: () => 'application/json' } };
        }
        calls.push(url);
        return {
          ok: true,
          headers: { get: () => 'application/json; charset=utf-8' },
          json: async () => ({
            language: 'ChineseSimplified',
            langCode: 'zh-CN',
            prefix: 'Demo_',
            strings: { Title: '测试标题', Count: '共 {0} 项' }
          })
        };
      }
    });

    const first = await sdk.getTranslations('Demo_', { lang: 'zh-CN' });
    assert.deepEqual(first, {
      language: 'ChineseSimplified',
      langCode: 'zh-CN',
      prefix: 'Demo_',
      strings: { Title: '测试标题', Count: '共 {0} 项' }
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0], '/api/v1/omniscreen/i18n?prefix=Demo_&lang=zh-CN');

    // Mutating returned object must not corrupt cache
    first.strings.Title = 'MUTATED';
    const second = await sdk.getTranslations('Demo_', { lang: 'zh-CN' });
    assert.equal(second.strings.Title, '测试标题');
    assert.equal(calls.length, 1);

    // Force refresh triggers a new fetch
    await sdk.getTranslations('Demo_', { lang: 'zh-CN', force: true });
    assert.equal(calls.length, 2);

    // Default prefix falls back to OmniUI_
    await sdk.getTranslations();
    assert.equal(calls[2], '/api/v1/omniscreen/i18n?prefix=OmniUI_');
  });

  it('getTranslations rejects invalid prefix and degrades to null on error or missing fetch', async () => {
    const sdkNoFetch = loadBridge({ fetchImpl: undefined });
    assert.equal(await sdkNoFetch.getTranslations('OmniUI_'), null);

    let called = false;
    const sdkFail = loadBridge({
      fetchImpl: async (url) => {
        if (url.endsWith('/theme')) {
          return { ok: false, headers: { get: () => 'application/json' } };
        }
        called = true;
        throw new Error('offline');
      }
    });

    assert.equal(await sdkFail.getTranslations('../bad'), null);
    assert.equal(called, false);
    assert.equal(await sdkFail.getTranslations('OmniUI_'), null);
    assert.equal(called, true);
  });
});
