import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const src = readFileSync(new URL('../../WebUI/omni-theme.js', import.meta.url), 'utf8');
const win = {};
new Function('window', src)(win);
const Th = win.OmniTheme;

describe('OmniTheme pure utilities & theme file integrity', () => {
  describe('parseSimpleColorRgb & relLum', () => {
    it('parses 3-digit hex, 6-digit hex, and rgb() colors', () => {
      assert.deepStrictEqual(Th.parseSimpleColorRgb('#fff'), { r: 255, g: 255, b: 255 });
      assert.deepStrictEqual(Th.parseSimpleColorRgb('#050507'), { r: 5, g: 5, b: 7 });
      assert.deepStrictEqual(Th.parseSimpleColorRgb('rgb(10, 20, 30)'), { r: 10, g: 20, b: 30 });
      assert.equal(Th.parseSimpleColorRgb('rgba(1,2,3,0.5)'), null);
      assert.equal(Th.parseSimpleColorRgb('not-a-color'), null);
      assert.equal(Th.parseSimpleColorRgb(null), null);
    });

    it('computes WCAG relative luminance for black and white', () => {
      assert.equal(Th.relLum({ r: 0, g: 0, b: 0 }), 0);
      assert.ok(Math.abs(Th.relLum({ r: 255, g: 255, b: 255 }) - 1) < 1e-9);
    });
  });

  describe('ensureHoverContrastTokens', () => {
    it('flips low-contrast hover text on light hover background to dark', () => {
      const fixed = Th.ensureHoverContrastTokens({
        '--btn-bg-hover': '#ffffff',
        '--btn-text': '#ffffff'
      });
      assert.equal(fixed['--btn-text-hover'], '#050507');
    });

    it('flips low-contrast hover text on dark hover background to light', () => {
      const fixed = Th.ensureHoverContrastTokens({
        '--btn-primary-bg-hover': '#111111',
        '--btn-primary-text': '#151515'
      });
      assert.equal(fixed['--btn-primary-text-hover'], '#f5f5f5');
    });

    it('preserves hover text when contrast ratio is already >= 4.5', () => {
      const fixed = Th.ensureHoverContrastTokens({
        '--btn-bg-hover': '#6a512e',
        '--btn-text': '#f2eee6',
        '--btn-text-hover': '#fff8e6'
      });
      assert.equal(fixed['--btn-text-hover'], '#fff8e6');
    });
  });

  describe('buildTokensCssDeclarations & buildDynamicThemeCss', () => {
    it('filters invalid token names and values containing semicolons or braces', () => {
      const css = Th.buildTokensCssDeclarations({
        '--bg-primary': '#111111',
        'bad-key': '#222222',
        '--inject': '#fff; color: red',
        '--brace': '#fff } body {}',
        '--valid_1': 'rgba(0, 0, 0, 0.5)'
      });
      assert.equal(css, '  --bg-primary: #111111;\n  --valid_1: rgba(0, 0, 0, 0.5);');
    });

    it('builds high-specificity :root[data-theme] rules plus extraCss', () => {
      const out = Th.buildDynamicThemeCss({
        id: 'cyberpunk',
        tokens: { '--bg-primary': '#0b0c10' },
        extraCss: '[data-theme="cyberpunk"] .x { color: #f3e600; }'
      });
      assert.ok(out.includes(':root[data-theme="cyberpunk"],\n[data-theme="cyberpunk"] {'));
      assert.ok(out.includes('--bg-primary: #0b0c10;'));
      assert.ok(out.includes('[data-theme="cyberpunk"] .x { color: #f3e600; }'));
    });
  });

  describe('buildInjectedThemeCss', () => {
    it('adds body fallback only for non-builtin themes and preserves adapterCss', () => {
      const builtinCss = Th.buildInjectedThemeCss(
        'discord',
        {
          id: 'discord',
          isBuiltin: true,
          tokens: { '--bg-primary': '#313338', '--text-normal': '#dbdee1' }
        },
        '.custom-adapter { color: red; }'
      );
      assert.equal(builtinCss.includes('body { background-color:'), false);
      assert.ok(builtinCss.includes('.custom-adapter { color: red; }'));

      const externalCss = Th.buildInjectedThemeCss(
        'my-mod-theme',
        {
          id: 'my-mod-theme',
          isBuiltin: false,
          tokens: {
            '--bg-primary': '#101010',
            '--text-normal': '#eeeeee',
            '--btn-bg-hover': '#ffffff',
            '--btn-text': '#ffffff'
          }
        },
        ''
      );
      assert.ok(externalCss.includes('body { background-color: #101010; color: #eeeeee; }'));
      assert.ok(externalCss.includes('color: var(--btn-text-hover) !important;'));
    });
  });

  describe('groupExternalThemes', () => {
    it('ignores builtin themes and groups ingame-live separately from sourceMod themes', () => {
      const groups = Th.groupExternalThemes(
        [
          { id: 'rimworld', isBuiltin: true, sourceMod: 'OmniScreen' },
          { id: 'ingame-live', isBuiltin: false, sourceMod: 'RimWorld Live', name: 'Live' },
          { id: 't1', isBuiltin: false, sourceMod: 'Author.ModA', sourceModName: 'Mod A' },
          { id: 't2', isBuiltin: false, sourceMod: 'author.moda', sourceModName: 'Mod A' }
        ],
        'zh'
      );
      assert.equal(groups.length, 2);
      assert.equal(groups[0].key, 'ingame-live');
      assert.equal(groups[0].label, '实机 UI 皮肤');
      assert.equal(groups[1].label, 'Mod A');
      assert.equal(groups[1].themes.length, 2);
    });
  });

  describe('OmniScreen/themes/*.json built-in theme files', () => {
    it('contains all 7 expected built-in themes with valid tokens and order 1..7', () => {
      const themesDir = new URL('../../OmniScreen/themes/', import.meta.url);
      const files = readdirSync(themesDir).filter((f) => f.endsWith('.json'));
      const manifests = files
        .map((f) => JSON.parse(readFileSync(new URL(f, themesDir), 'utf8')))
        .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));

      assert.deepStrictEqual(
        manifests.map((m) => m.id),
        ['rimworld', 'discord', 'monolyn', 'cyberpunk', 'ratkin', 'milira', 'kurin']
      );

      for (const m of manifests) {
        assert.ok(m.name && m.nameEn, `${m.id} missing localized names`);
        assert.ok(m.colorScheme === 'dark' || m.colorScheme === 'light', `${m.id} invalid colorScheme`);
        assert.ok(m.swatch && Array.isArray(m.swatch.dots) && m.swatch.dots.length >= 2, `${m.id} invalid swatch`);
        for (const reqToken of Th.STANDARD_32_TOKEN_NAMES) {
          if (reqToken === '--btn-text-hover' || reqToken === '--btn-primary-text-hover') continue;
          assert.ok(m.tokens[reqToken], `${m.id} missing required token ${reqToken}`);
        }
        const css = Th.buildDynamicThemeCss(m);
        assert.ok(css.includes('[data-theme="' + m.id + '"]'), `${m.id} failed dynamic CSS build`);

        // Close button rest (--btn-primary-bg vs --btn-primary-text) and hover (--red vs #050507/#ffffff) must both meet WCAG >= 4.5:1
        const primBgRgb = Th.parseSimpleColorRgb(m.tokens['--btn-primary-bg']);
        const primTextRgb = Th.parseSimpleColorRgb(m.tokens['--btn-primary-text']);
        assert.ok(primBgRgb && primTextRgb, `${m.id} primary button tokens must be valid colors`);
        const pl1 = Th.relLum(primBgRgb);
        const pl2 = Th.relLum(primTextRgb);
        const restRatio = (Math.max(pl1, pl2) + 0.05) / (Math.min(pl1, pl2) + 0.05);
        assert.ok(restRatio >= 4.5, `${m.id} close button rest contrast ${restRatio.toFixed(2)}:1 < 4.5:1`);

        const redRgb = Th.parseSimpleColorRgb(m.tokens['--red']);
        assert.ok(redRgb, `${m.id} --red must be a valid hex/rgb color`);
        const iconRgb = m.colorScheme === 'light' ? { r: 255, g: 255, b: 255 } : { r: 5, g: 5, b: 7 };
        const l1 = Th.relLum(redRgb);
        const l2 = Th.relLum(iconRgb);
        const hoverRatio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        assert.ok(hoverRatio >= 4.5, `${m.id} close button hover contrast ${hoverRatio.toFixed(2)}:1 < 4.5:1`);
      }
    });
  });
});
