import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../../WebUI/omni-i18n.js', import.meta.url), 'utf8');

function loadI18n({ search = '', languages = [], language = 'en-US' } = {}) {
  const win = {
    location: { search }
  };
  const nav = { languages, language };
  new Function('window', 'navigator', src)(win, nav);
  return win.OmniI18n;
}

describe('OmniI18n tests', () => {
  it('selects locale from ?lang= query parameter before navigator', () => {
    const enMod = loadI18n({ search: '?lang=en', languages: ['zh-CN'], language: 'zh-CN' });
    assert.equal(enMod.locale, 'en');
    assert.equal(enMod.t('settingsBtn'), 'Settings');

    const zhTwMod = loadI18n({ search: '?lang=zh-TW', languages: ['en-US'], language: 'en-US' });
    assert.equal(zhTwMod.locale, 'zh');
    assert.equal(zhTwMod.t('settingsBtn'), '设置');
  });

  it('falls back to navigator.languages and navigator.language when ?lang= is absent', () => {
    const zhNav = loadI18n({ languages: ['zh-Hans', 'en-US'], language: 'en-US' });
    assert.equal(zhNav.locale, 'zh');

    const enNav = loadI18n({ languages: ['fr-FR'], language: 'fr-FR' });
    assert.equal(enNav.locale, 'en');

    const fallbackLang = loadI18n({ languages: [], language: 'zh-CN' });
    assert.equal(fallbackLang.locale, 'zh');
  });

  it('substitutes {0} placeholder and falls back to key when missing', () => {
    const zhMod = loadI18n({ search: '?lang=zh' });
    assert.equal(zhMod.t('syncedPanelsToast', 7), '已同步注册面板列表（共 7 项）');
    assert.equal(zhMod.t('nonExistentKeyForTest'), 'nonExistentKeyForTest');

    const enMod = loadI18n({ search: '?lang=en' });
    assert.equal(enMod.t('syncedPanelsToast', 3), 'Synced panel registry (3 panels)');
    assert.equal(enMod.t('nonExistentKeyForTest'), 'nonExistentKeyForTest');
  });
});
