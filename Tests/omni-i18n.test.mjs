import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const src = readFileSync(new URL('../WebUI/omni-i18n.js', import.meta.url), 'utf8');
const enXmlPath = new URL('../Languages/English/Keyed/Omniscreen_WebUI.xml', import.meta.url);
const zhXmlPath = new URL('../Languages/ChineseSimplified/Keyed/Omniscreen_WebUI.xml', import.meta.url);
const ALL_WEBUI_LOCALES = [
  'English',
  'ChineseSimplified',
  'ChineseTraditional',
  'Japanese',
  'Korean',
  'Russian',
  'French'
];

function loadI18n({ search = '', href = '', languages = [], language = 'en-US', injected = undefined } = {}) {
  const docEl = { lang: '' };
  const doc = {
    documentElement: docEl,
    querySelectorAll() {
      return [];
    }
  };
  const win = {
    location: {
      search,
      href: href || ('http://localhost:8767/api/v1/omniscreen/ui' + search)
    }
  };
  if (injected !== undefined) {
    win.__OMNI_I18N__ = injected;
  }
  const nav = { languages, language };
  new Function('window', 'navigator', 'document', src)(win, nav, doc);
  return { mod: win.OmniI18n, docEl };
}

function parseKeyedXml(xmlText) {
  assert.ok(!xmlText.startsWith('\uFEFF'), 'XML must be UTF-8 without BOM');
  assert.ok(!xmlText.includes('\r'), 'XML must use LF line endings');
  assert.match(xmlText, /^<\?xml version="1\.0" encoding="utf-8" \?>\n<LanguageData>/);
  assert.match(xmlText, /<\/LanguageData>\n?$/);

  const map = new Map();
  const re = /<(OmniUI_[A-Za-z0-9_]+)>([\s\S]*?)<\/\1>/g;
  let m;
  while ((m = re.exec(xmlText)) !== null) {
    const fullKey = m[1];
    const key = fullKey.slice('OmniUI_'.length);
    assert.ok(!map.has(key), `Duplicate key in XML: ${fullKey}`);
    const rawValue = m[2];
    assert.ok(
      !/&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)/.test(rawValue),
      `Unescaped ampersand in ${fullKey}: ${rawValue}`
    );
    assert.ok(!/[<>]/.test(rawValue), `Unescaped angle bracket in ${fullKey}: ${rawValue}`);
    const unescaped = rawValue
      .replace(/&apos;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');
    map.set(key, unescaped);
  }
  return map;
}

describe('OmniI18n tests', () => {
  it('prioritizes window.__OMNI_I18N__ injection, sets html lang, and falls back on missing keys', () => {
    const { mod: jaMod, docEl: jaDoc } = loadI18n({
      search: '?lang=en',
      languages: ['en-US'],
      language: 'en-US',
      injected: {
        language: 'Japanese (日本語)',
        langCode: 'ja',
        prefix: 'OmniUI_',
        strings: {
          settingsBtn: '設定',
          syncedPanelsToast: 'パネル同期完了（{0}件）'
        }
      }
    });
    assert.equal(jaMod.locale, 'ja');
    assert.equal(jaMod.t('settingsBtn'), '設定');
    assert.equal(jaMod.t('syncedPanelsToast', 4), 'パネル同期完了（4件）');
    // Missing key falls back to built-in English fallback, not bare key
    assert.equal(jaMod.t('cancelBtn'), 'Cancel');
    jaMod.applyStaticDomTranslations();
    assert.equal(jaDoc.lang, 'ja');

    const { mod: zhTwMod, docEl: zhTwDoc } = loadI18n({
      injected: {
        language: 'ChineseTraditional (繁體中文)',
        langCode: 'zh-TW',
        prefix: 'OmniUI_',
        strings: {
          settingsBtn: '設定'
        }
      }
    });
    assert.equal(zhTwMod.locale, 'zh');
    assert.equal(zhTwMod.t('settingsBtn'), '設定');
    zhTwMod.applyStaticDomTranslations();
    assert.equal(zhTwDoc.lang, 'zh-TW');
  });

  it('selects locale from ?lang= query parameter before navigator when offline', () => {
    const { mod: enMod, docEl: enDoc } = loadI18n({ search: '?lang=en', languages: ['zh-CN'], language: 'zh-CN' });
    assert.equal(enMod.locale, 'en');
    assert.equal(enMod.t('settingsBtn'), 'Settings');
    enMod.applyStaticDomTranslations();
    assert.equal(enDoc.lang, 'en');

    const { mod: zhTwMod, docEl: zhDoc } = loadI18n({ search: '?lang=zh-TW', languages: ['en-US'], language: 'en-US' });
    assert.equal(zhTwMod.locale, 'zh');
    assert.equal(zhTwMod.t('settingsBtn'), '设置');
    zhTwMod.applyStaticDomTranslations();
    assert.equal(zhDoc.lang, 'zh-CN');
  });

  it('falls back to navigator.languages and navigator.language when ?lang= is absent', () => {
    const { mod: zhNav } = loadI18n({ languages: ['zh-Hans', 'en-US'], language: 'en-US' });
    assert.equal(zhNav.locale, 'zh');

    const { mod: enNav } = loadI18n({ languages: ['fr-FR'], language: 'fr-FR' });
    assert.equal(enNav.locale, 'en');

    const { mod: fallbackLang } = loadI18n({ languages: [], language: 'zh-CN' });
    assert.equal(fallbackLang.locale, 'zh');
  });

  it('substitutes {0} placeholder and falls back to key when missing', () => {
    const { mod: zhMod } = loadI18n({ search: '?lang=zh' });
    assert.equal(zhMod.t('syncedPanelsToast', 7), '已同步注册面板列表（共 7 项）');
    assert.equal(zhMod.t('nonExistentKeyForTest'), 'nonExistentKeyForTest');

    const { mod: enMod } = loadI18n({ search: '?lang=en' });
    assert.equal(enMod.t('syncedPanelsToast', 3), 'Synced panel registry (3 panels)');
    assert.equal(enMod.t('nonExistentKeyForTest'), 'nonExistentKeyForTest');
  });

  it('propagates explicit ?lang= override to same-origin child URLs without touching cross-origin or explicit child lang', () => {
    const { mod: noLang } = loadI18n({ search: '' });
    assert.equal(noLang.explicitLang, '');
    assert.equal(noLang.resolveChildUrl('/api/v1/rimtalk/ui'), '/api/v1/rimtalk/ui');

    const { mod: zhMod } = loadI18n({ search: '?lang=zh' });
    assert.equal(zhMod.explicitLang, 'zh');
    assert.equal(zhMod.resolveChildUrl('/api/v1/rimtalk/ui'), '/api/v1/rimtalk/ui?lang=zh');
    assert.equal(
      zhMod.resolveChildUrl('/api/v1/dubs-minimap/ui?foo=1#map'),
      '/api/v1/dubs-minimap/ui?foo=1&lang=zh#map'
    );
    assert.equal(
      zhMod.resolveChildUrl('http://localhost:8767/api/v1/rimtalk/ui'),
      'http://localhost:8767/api/v1/rimtalk/ui?lang=zh'
    );
    assert.equal(zhMod.resolveChildUrl('/api/v1/rimtalk/ui?lang=ja'), '/api/v1/rimtalk/ui?lang=ja');
    assert.equal(zhMod.resolveChildUrl('https://example.com/page'), 'https://example.com/page');
    assert.equal(zhMod.resolveChildUrl('about:blank'), 'about:blank');
  });

  it('keeps English and ChineseSimplified Keyed XMLs valid, identical in keys, and 1:1 with all 143 entries', () => {
    const m = src.match(/const FALLBACK_I18N = (\{[\s\S]*?\n  \});/);
    assert.ok(m, 'FALLBACK_I18N block must exist in WebUI/omni-i18n.js');
    const fallback = new Function('return ' + m[1])();

    const enXml = parseKeyedXml(readFileSync(enXmlPath, 'utf8'));
    const zhXml = parseKeyedXml(readFileSync(zhXmlPath, 'utf8'));

    const enKeys = Array.from(enXml.keys());
    const zhKeys = Array.from(zhXml.keys());
    assert.equal(enKeys.length, 148, 'English XML must have 148 OmniUI_ keys');
    assert.equal(zhKeys.length, 148, 'ChineseSimplified XML must have 148 OmniUI_ keys');
    assert.deepEqual(enKeys, zhKeys, 'English and ChineseSimplified XML key sets/order must match');

    for (const key of enKeys) {
      assert.equal(enXml.get(key), fallback.en[key], `English XML mismatch for ${key}`);
      assert.equal(zhXml.get(key), fallback.zh[key], `ChineseSimplified XML mismatch for ${key}`);
    }
  });

  it('validates all 7 Languages/*/Keyed/Omniscreen_WebUI.xml files against English keys and {0} placeholders', () => {
    const enMap = parseKeyedXml(readFileSync(enXmlPath, 'utf8'));
    const enKeys = Array.from(enMap.keys());
    const placeholderKeys = enKeys.filter((k) => enMap.get(k).includes('{0}'));
    assert.ok(placeholderKeys.length > 0, 'Expected at least one {0} placeholder key in English XML');

    for (const locale of ALL_WEBUI_LOCALES) {
      const xmlUrl = new URL(`../Languages/${locale}/Keyed/Omniscreen_WebUI.xml`, import.meta.url);
      assert.ok(existsSync(xmlUrl), `Missing WebUI XML for locale: ${locale}`);
      const xmlText = readFileSync(xmlUrl, 'utf8');
      const map = parseKeyedXml(xmlText);
      const keys = Array.from(map.keys());
      assert.deepEqual(keys, enKeys, `Key set mismatch in ${locale}/Keyed/Omniscreen_WebUI.xml`);

      for (const k of keys) {
        assert.ok(map.get(k).length > 0, `Empty translation for ${k} in ${locale}`);
      }
      for (const k of placeholderKeys) {
        assert.ok(
          map.get(k).includes('{0}'),
          `Missing {0} placeholder for ${k} in ${locale}: "${map.get(k)}"`
        );
      }
    }
  });
});
