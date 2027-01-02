#!/usr/bin/env node
/**
 * OmniScreen Adaptation Automated Verifier (Zero External Dependencies, Node 18+)
 *
 * Usage:
 *   node verify-adaptation.mjs --mod "<ModRoot>" [--url "http://127.0.0.1:8767"] [--live] [--sse-ms 3500] [--screenshot "<outDir>"] [--player-log "<path>"]
 *
 * Gates:
 *   Gate 1 (Always): Static files, JSON/UTF-8, 32 CSS tokens, WCAG >= 4.5:1 contrast,
 *                    C# .csproj/.cs/.dll RIMAPI 1.7 ABI & EventBus casing hazard,
 *                    JS syntax, bridge.js API misuse, anti-coupling red lines.
 *   Gate 2 (--live): Live RIMAPI/OmniScreen HTTP probes, panel registration, real JSON/SSE
 *                    wire-format key casing cross-check, RimWorld Player.log error scan.
 *   Gate 3 (--screenshot <dir>): Headless Chrome/Edge render, 0 console/page/HTTP errors,
 *                    DOM placeholder/blank-colon anomaly detection, dark/light screenshots.
 */

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const STANDARD_32_TOKENS = [
  '--bg-primary', '--bg-header', '--bg-secondary', '--bg-card', '--bg-canvas', '--bg-log', '--bg-tertiary',
  '--border-subtle', '--border-strong', '--border-divider',
  '--text-normal', '--text-header', '--text-muted',
  '--brand', '--brand-hover', '--brand-text',
  '--green', '--yellow', '--red',
  '--btn-bg', '--btn-bg-hover', '--btn-border', '--btn-border-hover', '--btn-text',
  '--btn-primary-bg', '--btn-primary-bg-hover', '--btn-primary-border', '--btn-primary-text',
  '--radius-btn', '--radius-panel', '--radius-badge', '--radius-card'
];

const ALLOWED_STATIC_EXTS = new Set([
  '.html', '.htm', '.css', '.js', '.mjs', '.json', '.map',
  '.svg', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico',
  '.woff', '.woff2', '.ttf', '.txt', '.md'
]);

const FOREIGN_COUPLED_PATTERNS = [
  { re: /rimtalk_webui_theme/i, label: 'hardcoded RimTalk localStorage key (rimtalk_webui_theme)' },
  { re: /Longifolene\.RimTalkWebUI/i, label: 'hardcoded foreign packageId (Longifolene.RimTalkWebUI)' },
  { re: /\.contentWindow\.applyTheme\b/, label: 'hardcoded RimTalk private JS function (applyTheme)' }
];

const results = [];
function record(gate, level, code, message, detail = '') {
  results.push({ gate, level, code, message, detail });
  const tag = level === 'FAIL' ? '[FAIL]' : level === 'WARN' ? '[WARN]' : level === 'SKIP' ? '[SKIP]' : '[PASS]';
  const suffix = detail ? `\n       -> ${detail}` : '';
  console.log(`${tag} [${gate}] ${code}: ${message}${suffix}`);
}

function parseArgs(argv) {
  const args = {
    mod: '',
    url: 'http://127.0.0.1:8767',
    live: false,
    envCheck: false,
    sseMs: 3500,
    screenshot: '',
    playerLog: '',
    json: false
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--mod' && argv[i + 1]) args.mod = argv[++i];
    else if (a === '--url' && argv[i + 1]) args.url = argv[++i].replace(/\/+$/, '');
    else if (a === '--live') args.live = true;
    else if (a === '--env-check') args.envCheck = true;
    else if (a === '--sse-ms' && argv[i + 1]) args.sseMs = Math.max(1000, Number(argv[++i]) || 3500);
    else if (a === '--screenshot' && argv[i + 1]) args.screenshot = argv[++i];
    else if (a === '--player-log' && argv[i + 1]) args.playerLog = argv[++i];
    else if (a === '--json') args.json = true;
    else if (a === '--help' || a === '-h') {
      console.log('Usage: node verify-adaptation.mjs --env-check [--url http://127.0.0.1:8767]');
      console.log('       node verify-adaptation.mjs --mod "<ModRoot>" [--url http://127.0.0.1:8767] [--live] [--sse-ms 3500] [--screenshot "<outDir>"] [--player-log "<path>"]');
      process.exit(0);
    }
  }
  return args;
}

function walkFiles(dir, opts = {}) {
  const out = [];
  if (!dir || !fs.existsSync(dir)) return out;
  const ignoreDirs = new Set(opts.ignoreDirs || ['obj', 'bin', '.git', 'node_modules', 'devkit']);
  const stack = [dir];
  while (stack.length > 0) {
    const cur = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      const full = path.join(cur, ent.name);
      if (ent.isDirectory()) {
        if (!ignoreDirs.has(ent.name.toLowerCase())) {
          stack.push(full);
        }
      } else if (ent.isFile()) {
        out.push(full);
      }
    }
  }
  return out;
}

function findDirCaseInsensitive(parent, targetName) {
  if (!parent || !fs.existsSync(parent)) return null;
  const lower = targetName.toLowerCase();
  for (const ent of fs.readdirSync(parent, { withFileTypes: true })) {
    if (ent.isDirectory() && ent.name.toLowerCase() === lower) {
      return path.join(parent, ent.name);
    }
  }
  return null;
}

function findFileCaseInsensitive(parent, targetName) {
  if (!parent || !fs.existsSync(parent)) return null;
  const lower = targetName.toLowerCase();
  for (const ent of fs.readdirSync(parent, { withFileTypes: true })) {
    if (ent.isFile() && ent.name.toLowerCase() === lower) {
      return path.join(parent, ent.name);
    }
  }
  return null;
}

function readJsonStrict(filePath) {
  const buf = fs.readFileSync(filePath);
  const hasBom = buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;
  const text = buf.toString('utf8').replace(/^\uFEFF/, '');
  const data = JSON.parse(text);
  return { data, hasBom, text };
}

function parseColor(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().toLowerCase();
  let m = s.match(/^#([0-9a-f]{3})$/);
  if (m) {
    const h = m[1];
    return {
      r: parseInt(h[0] + h[0], 16),
      g: parseInt(h[1] + h[1], 16),
      b: parseInt(h[2] + h[2], 16),
      a: 1
    };
  }
  m = s.match(/^#([0-9a-f]{6})$/);
  if (m) {
    const h = m[1];
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      a: 1
    };
  }
  m = s.match(/^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*(\d+(?:\.\d+)?))?\s*\)$/);
  if (m) {
    return {
      r: Number(m[1]),
      g: Number(m[2]),
      b: Number(m[3]),
      a: m[4] === undefined ? 1 : Number(m[4])
    };
  }
  return null;
}

function relLuminance({ r, g, b }) {
  const chan = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * chan[0] + 0.7152 * chan[1] + 0.0722 * chan[2];
}

function contrastRatio(fgStr, bgStr) {
  const fg = parseColor(fgStr);
  const bg = parseColor(bgStr);
  if (!fg || !bg || fg.a < 0.99 || bg.a < 0.99) return null;
  const l1 = relLuminance(fg);
  const l2 = relLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function detectOmniScreenEventBusCamelCase() {
  const candidates = [
    path.resolve(__dirname, '..', '..', 'Source', 'EventBus.cs'),
    path.resolve(__dirname, '..', 'Source', 'EventBus.cs')
  ];
  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue;
    const text = fs.readFileSync(candidate, 'utf8');
    const hasCamel = /PropertyNamingPolicy\s*=\s*JsonNamingPolicy\.CamelCase/.test(text);
    return { found: true, camelCase: hasCamel, path: candidate };
  }
  return { found: false, camelCase: null, path: candidates[0] };
}

function toCamelCase(name) {
  if (!name) return name;
  if (name.includes('_')) {
    return name.replace(/_([a-zA-Z0-9])/g, (_, c) => c.toUpperCase());
  }
  return name[0].toLowerCase() + name.slice(1);
}

function analyzeKeyCasingMismatch(sampleObj, jsConsumedProps, contextLabel) {
  if (!sampleObj || typeof sampleObj !== 'object' || Array.isArray(sampleObj)) return [];
  const actualKeys = Object.keys(sampleObj);
  if (actualKeys.length === 0) return [];
  const actualSet = new Set(actualKeys);
  const mismatches = [];

  for (const k of actualKeys) {
    const camel = toCamelCase(k);
    if (camel !== k && !actualSet.has(camel) && jsConsumedProps.has(camel)) {
      mismatches.push({ actual: k, expectedByJs: camel, context: contextLabel });
    }
  }
  return mismatches;
}

function httpRequest(rawUrl, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const u = new URL(rawUrl);
    const lib = u.protocol === 'https:' ? https : http;
    const req = lib.request(u, { method: 'GET', headers: { Accept: '*/*' } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        resolve({
          status: res.statusCode || 0,
          headers: res.headers,
          body: Buffer.concat(chunks).toString('utf8')
        });
      });
    });
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`Timeout after ${timeoutMs}ms`));
    });
    req.on('error', reject);
    req.end();
  });
}

function captureSseEvents(rawUrl, durationMs) {
  return new Promise((resolve) => {
    const u = new URL(rawUrl);
    const lib = u.protocol === 'https:' ? https : http;
    const events = [];
    let buffer = '';
    let settled = false;
    let status = 0;

    const finish = (err = null) => {
      if (settled) return;
      settled = true;
      resolve({ status, events, error: err ? err.message : null });
    };

    const req = lib.request(u, { method: 'GET', headers: { Accept: 'text/event-stream' } }, (res) => {
      status = res.statusCode || 0;
      if (status < 200 || status >= 300) {
        res.resume();
        finish(new Error(`HTTP ${status}`));
        return;
      }
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        buffer += chunk.replace(/\r\n/g, '\n');
        let idx;
        while ((idx = buffer.indexOf('\n\n')) !== -1) {
          const block = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          let evType = 'message';
          const dataLines = [];
          for (const line of block.split('\n')) {
            if (line.startsWith('event:')) evType = line.slice(6).trim();
            else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
          }
          if (dataLines.length > 0) {
            const rawData = dataLines.join('\n');
            let parsed = null;
            try {
              parsed = JSON.parse(rawData);
            } catch {
              // ignore non-json
            }
            events.push({ event: evType, raw: rawData, data: parsed });
          }
        }
      });
      res.on('end', () => finish(null));
      res.on('error', (err) => finish(err));
    });

    req.on('error', (err) => finish(err));
    req.end();

    setTimeout(() => {
      try { req.destroy(); } catch {}
      finish(null);
    }, durationMs);
  });
}

function runGate1(modRoot) {
  const ctx = {
    packageId: '',
    panels: [],
    themes: [],
    discoveredApiEndpoints: new Set(),
    csGetRoutes: new Set(),
    csWriteRoutes: new Set(),
    discoveredTopics: new Set(),
    jsConsumedProps: new Set(),
    assemblyNames: new Set(),
    extensionIds: new Set()
  };

  if (!fs.existsSync(modRoot)) {
    record('Gate1', 'FAIL', 'MOD_ROOT_MISSING', `Mod directory does not exist: ${modRoot}`);
    return ctx;
  }

  // 1.1 About/About.xml
  const aboutDir = findDirCaseInsensitive(modRoot, 'About');
  const aboutXmlPath = aboutDir ? findFileCaseInsensitive(aboutDir, 'About.xml') : null;
  if (!aboutXmlPath) {
    record('Gate1', 'FAIL', 'ABOUT_XML_MISSING', 'Missing About/About.xml');
  } else {
    const aboutText = fs.readFileSync(aboutXmlPath, 'utf8');
    const pkgMatch = aboutText.match(/<packageId>\s*([^<]+?)\s*<\/packageId>/i);
    if (pkgMatch) {
      ctx.packageId = pkgMatch[1].trim();
      record('Gate1', 'PASS', 'ABOUT_PACKAGE_ID', `Detected packageId = ${ctx.packageId}`);
    } else {
      record('Gate1', 'FAIL', 'ABOUT_PACKAGE_ID', 'Could not parse <packageId> from About/About.xml');
    }

    const depsMatch = aboutText.match(/<modDependencies>([\s\S]*?)<\/modDependencies>/i);
    if (depsMatch && /Longifolene\.Omniscreen/i.test(depsMatch[1])) {
      record('Gate1', 'FAIL', 'HARD_DEP_ABOUT', 'About.xml lists Longifolene.Omniscreen in <modDependencies>; must be zero hard dependency (only optional <loadAfter>).');
    } else {
      record('Gate1', 'PASS', 'ABOUT_ZERO_HARD_DEP', 'About.xml has no hard dependency on Longifolene.Omniscreen');
    }
  }

  // Warn if a temporary DevKit/ copy sits inside a non-OmniScreen target mod
  const tempDevKitDir = findDirCaseInsensitive(modRoot, 'DevKit');
  if (tempDevKitDir && ctx.packageId.toLowerCase() !== 'longifolene.omniscreen') {
    record(
      'Gate1',
      'WARN',
      'TEMP_DEVKIT_COPY',
      'Found DevKit/ inside target mod directory (ignored during scan); remember to remove this temporary copy before committing or uploading to Steam Workshop.'
    );
  }

  // 1.2 OmniScreen/ declarative folder
  const omniDir = findDirCaseInsensitive(modRoot, 'OmniScreen');
  if (!omniDir) {
    record('Gate1', 'WARN', 'OMNISCREEN_DIR_MISSING', 'No OmniScreen/ declarative directory found in mod root.');
  } else {
    // panels.json
    const panelsJsonPath = findFileCaseInsensitive(omniDir, 'panels.json');
    if (panelsJsonPath) {
      try {
        const { data, hasBom, text } = readJsonStrict(panelsJsonPath);
        if (hasBom) {
          record('Gate1', 'FAIL', 'PANELS_BOM', 'OmniScreen/panels.json contains a UTF-8 BOM; save as UTF-8 without BOM.');
        }
        if (/data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]{2048,}/i.test(text)) {
          record('Gate1', 'FAIL', 'PANELS_BASE64', 'OmniScreen/panels.json embeds a large Base64 image blob.');
        }
        if (!Array.isArray(data) || data.length === 0) {
          record('Gate1', 'FAIL', 'PANELS_SCHEMA', 'OmniScreen/panels.json must be a non-empty JSON array.');
        } else {
          let ok = true;
          for (const p of data) {
            if (!p || typeof p.id !== 'string' || !p.id.trim() || typeof p.title !== 'string' || !p.title.trim() || typeof p.url !== 'string' || !p.url.trim()) {
              record('Gate1', 'FAIL', 'PANEL_ENTRY_INVALID', `Invalid panel entry in panels.json: ${JSON.stringify(p)}`);
              ok = false;
              continue;
            }
            ctx.panels.push(p);
            const assetMatch = p.url.match(/^\/api\/v1\/omniscreen\/assets\/([^/?#]+)\/([^?#]+)/i);
            if (assetMatch) {
              const urlPkg = decodeURIComponent(assetMatch[1]);
              const rel = decodeURIComponent(assetMatch[2]);
              if (ctx.packageId && urlPkg.toLowerCase() !== ctx.packageId.toLowerCase()) {
                record('Gate1', 'FAIL', 'PANEL_ASSET_PKG_MISMATCH', `Panel "${p.id}" asset URL uses packageId "${urlPkg}" but About.xml has "${ctx.packageId}".`);
                ok = false;
              }
              const targetFile = path.join(omniDir, ...rel.split('/'));
              const ext = path.extname(targetFile).toLowerCase();
              if (!ALLOWED_STATIC_EXTS.has(ext)) {
                record('Gate1', 'FAIL', 'PANEL_ASSET_EXT', `Panel "${p.id}" points to unsupported extension "${ext}".`);
                ok = false;
              } else if (!fs.existsSync(targetFile)) {
                record('Gate1', 'FAIL', 'PANEL_ASSET_MISSING', `Panel "${p.id}" static target file does not exist: ${targetFile}`);
                ok = false;
              }
            }
          }
          if (ok) {
            record('Gate1', 'PASS', 'PANELS_JSON', `Validated ${ctx.panels.length} panel(s) in OmniScreen/panels.json`);
          }
          // v1.3.0: Validate optional defaultDock declarations
          const panelIdSet = new Set(ctx.panels.map((p) => p.id.trim().toLowerCase()));
          const validDockSides = new Set(['left', 'right', 'top', 'bottom', 'tab']);
          for (const p of ctx.panels) {
            if (!p.defaultDock) continue;
            const d = p.defaultDock;
            if (typeof d !== 'object' || Array.isArray(d) || typeof d.target !== 'string' || !d.target.trim()) {
              record('Gate1', 'FAIL', 'PANEL_DOCK_SCHEMA', `Panel "${p.id}" has invalid defaultDock (missing non-empty string "target").`);
              continue;
            }
            if (d.target.trim().toLowerCase() === p.id.trim().toLowerCase()) {
              record('Gate1', 'FAIL', 'PANEL_DOCK_SELF', `Panel "${p.id}" defaultDock.target cannot reference itself.`);
            }
            if (d.side !== undefined && !validDockSides.has(String(d.side).trim().toLowerCase())) {
              record('Gate1', 'FAIL', 'PANEL_DOCK_SIDE', `Panel "${p.id}" defaultDock.side "${d.side}" must be one of left|right|top|bottom|tab.`);
            }
            if (d.ratio !== undefined) {
              const r = Number(d.ratio);
              if (!Number.isFinite(r) || r < 0.15 || r > 0.85) {
                record('Gate1', 'FAIL', 'PANEL_DOCK_RATIO', `Panel "${p.id}" defaultDock.ratio (${d.ratio}) must be within [0.15, 0.85].`);
              }
            }
            if (!panelIdSet.has(d.target.trim().toLowerCase())) {
              record('Gate1', 'WARN', 'PANEL_DOCK_TARGET_EXTERNAL', `Panel "${p.id}" defaultDock.target "${d.target}" is not defined in this panels.json (verify target panel ID exists at runtime).`);
            } else {
              record('Gate1', 'PASS', 'PANEL_DOCK_SCHEMA', `Panel "${p.id}" defaultDock -> "${d.target}" (${d.side || 'right'}, ratio=${d.ratio ?? 0.45})`);
            }
          }
          if (ctx.panels.length > 3) {
            record('Gate1', 'WARN', 'PANELS_BLOAT', `panels.json registers ${ctx.panels.length} panels; keep toolbar focused on 1-2 high-value persistent panels unless genuinely needed.`);
          }
        }
      } catch (err) {
        record('Gate1', 'FAIL', 'PANELS_JSON_PARSE', `Invalid JSON in OmniScreen/panels.json: ${err.message}`);
      }
    }

    // themes/*.json
    const themesDir = findDirCaseInsensitive(omniDir, 'themes');
    if (themesDir) {
      const themeFiles = fs.readdirSync(themesDir).filter((f) => f.toLowerCase().endsWith('.json'));
      for (const tf of themeFiles) {
        const full = path.join(themesDir, tf);
        try {
          const { data, hasBom, text } = readJsonStrict(full);
          if (hasBom) {
            record('Gate1', 'FAIL', 'THEME_BOM', `${tf} contains a UTF-8 BOM.`);
          }
          if (/data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]{2048,}/i.test(text)) {
            record('Gate1', 'FAIL', 'THEME_BASE64', `${tf} embeds a large Base64 image blob; use OmniScreen/assets/ URL instead.`);
          }
          const missingMeta = ['id', 'name', 'colorScheme', 'tokens'].filter((k) => !data[k]);
          if (missingMeta.length > 0) {
            record('Gate1', 'FAIL', 'THEME_META', `${tf} missing required fields: ${missingMeta.join(', ')}`);
            continue;
          }
          if (data.colorScheme !== 'dark' && data.colorScheme !== 'light') {
            record('Gate1', 'FAIL', 'THEME_SCHEME', `${tf} colorScheme must be "dark" or "light", got "${data.colorScheme}"`);
          }
          const tokens = data.tokens || {};
          const missingTokens = STANDARD_32_TOKENS.filter((tk) => typeof tokens[tk] !== 'string' || !tokens[tk].trim());
          if (missingTokens.length > 0) {
            record('Gate1', 'FAIL', 'THEME_TOKENS', `${tf} missing ${missingTokens.length} of 32 standard tokens`, missingTokens.join(', '));
          } else {
            record('Gate1', 'PASS', 'THEME_TOKENS', `${tf} defines all 32 standard CSS semantic tokens`);
          }

          // WCAG 2.1 contrast checks (including hover polarity safety for --btn-bg-hover & --btn-primary-bg-hover)
          const effectiveHoverText = tokens['--btn-text-hover'] || tokens['--btn-text'];
          const effectivePriHoverText = tokens['--btn-primary-text-hover'] || tokens['--btn-primary-text'];
          const pairs = [
            ['--text-normal', tokens['--text-normal'], '--bg-primary', tokens['--bg-primary'], 4.5, 'FAIL'],
            ['--text-normal', tokens['--text-normal'], '--bg-secondary', tokens['--bg-secondary'], 4.5, 'FAIL'],
            ['--text-header', tokens['--text-header'], '--bg-header', tokens['--bg-header'], 4.5, 'FAIL'],
            ['--text-muted', tokens['--text-muted'], '--bg-primary', tokens['--bg-primary'], 4.5, 'FAIL'],
            ['--text-muted', tokens['--text-muted'], '--bg-secondary', tokens['--bg-secondary'], 4.5, 'FAIL'],
            ['--btn-text', tokens['--btn-text'], '--btn-bg', tokens['--btn-bg'], 4.5, 'WARN'],
            [tokens['--btn-text-hover'] ? '--btn-text-hover' : '--btn-text(hover)', effectiveHoverText, '--btn-bg-hover', tokens['--btn-bg-hover'], 4.5, 'FAIL'],
            ['--btn-primary-text', tokens['--btn-primary-text'], '--btn-primary-bg', tokens['--btn-primary-bg'], 4.5, 'WARN'],
            [tokens['--btn-primary-text-hover'] ? '--btn-primary-text-hover' : '--btn-primary-text(hover)', effectivePriHoverText, '--btn-primary-bg-hover', tokens['--btn-primary-bg-hover'], 4.5, 'FAIL'],
            ['--brand-text', tokens['--brand-text'], '--brand', tokens['--brand'], 4.5, 'WARN']
          ];
          const contrastIssues = [];
          for (const [fgK, fgV, bgK, bgV, minRatio, sev] of pairs) {
            const ratio = contrastRatio(fgV, bgV);
            if (ratio !== null && ratio < minRatio) {
              contrastIssues.push({ fgK, bgK, ratio: ratio.toFixed(2), minRatio, sev });
            }
          }
          if (contrastIssues.length > 0) {
            const hasFail = contrastIssues.some((x) => x.sev === 'FAIL');
            record(
              'Gate1',
              hasFail ? 'FAIL' : 'WARN',
              'THEME_WCAG',
              `${tf} has ${contrastIssues.length} WCAG contrast issue(s)`,
              contrastIssues.map((x) => `${x.fgK} on ${x.bgK} = ${x.ratio}:1 (< ${x.minRatio}:1)`).join('; ')
            );
          } else {
            record('Gate1', 'PASS', 'THEME_WCAG', `${tf} passes WCAG >= 4.5:1 text contrast checks`);
          }

          // btnImageUrl existence
          const btnImg = data.swatch && data.swatch.btnImageUrl;
          if (typeof btnImg === 'string' && btnImg.trim()) {
            const m = btnImg.match(/^\/api\/v1\/omniscreen\/assets\/([^/?#]+)\/([^?#]+)/i);
            if (m) {
              const target = path.join(omniDir, ...decodeURIComponent(m[2]).split('/'));
              if (!fs.existsSync(target)) {
                record('Gate1', 'FAIL', 'THEME_BTN_IMAGE_MISSING', `${tf} swatch.btnImageUrl points to missing asset: ${target}`);
              }
            }
          }

          ctx.themes.push(data);
        } catch (err) {
          record('Gate1', 'FAIL', 'THEME_JSON_PARSE', `Invalid JSON in ${tf}: ${err.message}`);
        }
      }
    }
  }

  // 1.3 C# (.csproj, .cs) & compiled DLL ABI checks
  const allFiles = walkFiles(modRoot);
  const csprojFiles = allFiles.filter((f) => f.toLowerCase().endsWith('.csproj'));
  const csFiles = allFiles.filter((f) => f.toLowerCase().endsWith('.cs'));
  const dllFiles = allFiles.filter((f) => f.toLowerCase().endsWith('.dll'));

  for (const proj of csprojFiles) {
    const rel = path.relative(modRoot, proj);
    const xml = fs.readFileSync(proj, 'utf8');
    const asmMatch = xml.match(/<AssemblyName>\s*([^<]+?)\s*<\/AssemblyName>/i);
    if (asmMatch) ctx.assemblyNames.add(asmMatch[1].trim());
    else ctx.assemblyNames.add(path.basename(proj, '.csproj'));

    if (/Omniscreen\.dll/i.test(xml) || /<Reference\s+Include="Omniscreen"/i.test(xml)) {
      record('Gate1', 'FAIL', 'CSPROJ_HARD_REF_OMNISCREEN', `${rel} has a hard reference to Omniscreen.dll (violates zero-hard-dependency red line).`);
    } else {
      record('Gate1', 'PASS', 'CSPROJ_NO_OMNISCREEN_REF', `${rel} does not hard-reference Omniscreen.dll`);
    }

    if (/RIMAPI[\\/]1\.[56][\\/]/i.test(xml)) {
      record(
        'Gate1',
        'FAIL',
        'CSPROJ_RIMAPI_16_MISMATCH',
        `${rel} references legacy RIMAPI 1.5/1.6 DLL instead of RimWorld 1.7 RIMAPI 2.0!`,
        'RimWorld 1.7 runs RIMAPI 2.0 (RIMAPI.Http.RimApiContext) from Workshop 3593423732\\1.7\\Assemblies\\RIMAPI.dll or Mods\\RIMAPI\\1.7\\Assemblies\\RIMAPI.dll.'
      );
    } else if (/RIMAPI/i.test(xml)) {
      record('Gate1', 'PASS', 'CSPROJ_RIMAPI_17', `${rel} references 1.7-compatible RIMAPI path`);
    }
  }

  let usesEventBusPublish = false;
  const pascalDtoProps = new Set();
  const csUsingSendRawJson = [];
  const csUsingBuilderSuccess = [];

  for (const cs of csFiles) {
    const rel = path.relative(modRoot, cs);
    const text = fs.readFileSync(cs, 'utf8');
    const isRimApiExt = /:\s*[^{]*\bIRimApiExtension\b/.test(text);

    if (isRimApiExt) {
      const extIdMatch = text.match(/ExtensionId\s*(?:=>|=)\s*"([^"]+)"/);
      const extId = extIdMatch ? extIdMatch[1].trim() : '';
      if (extId) ctx.extensionIds.add(extId);

      // Inventory declared RIMAPI GET and write routes (POST/PUT/DELETE/PATCH)
      if (extId) {
        const prefix = `/api/v1/${extId.replace(/^\/+|\/+$/g, '')}`;
        for (const m of text.matchAll(/\brouter\.Get\s*\(\s*"([^"]+)"/g)) {
          const sub = m[1].replace(/^\/+/, '');
          const fullEp = `${prefix}/${sub}`;
          ctx.csGetRoutes.add(fullEp);
          ctx.discoveredApiEndpoints.add(fullEp);
        }
        for (const m of text.matchAll(/\brouter\.(Post|Put|Delete|Patch)\s*\(\s*"([^"]+)"/g)) {
          const verb = m[1].toUpperCase();
          const sub = m[2].replace(/^\/+/, '');
          ctx.csWriteRoutes.add(`${verb} ${prefix}/${sub}`);
        }
      }

      if (/\bHttpListenerContext\b|\bHttpListenerResponse\b/.test(text)) {
        record(
          'Gate1',
          'FAIL',
          'RIMAPI_16_SIGNATURE',
          `${rel} implements IRimApiExtension using RIMAPI 1.6 HttpListenerContext/HttpListenerResponse!`,
          'RimWorld 1.7 RIMAPI 2.0 requires RIMAPI.Http.RimApiContext and RimApiResponse. Compiling against 1.6 produces a false-green build that fails at runtime.'
        );
      } else if (/\bRimApiContext\b/.test(text)) {
        record('Gate1', 'PASS', 'RIMAPI_17_SIGNATURE', `${rel} uses RIMAPI 2.0 RimApiContext`);
      }

      if (/ResponseBuilder\.Success\s*\(/.test(text)) {
        csUsingBuilderSuccess.push(rel);
      }
      if (/ResponseBuilder\.SendRawJson\s*\(/.test(text)) {
        csUsingSendRawJson.push(rel);
      }

      // Detect silent remote http(s) image drop (e.g. !post.texPath.StartsWith("http") with no http passthrough branch)
      const httpDropMatch = text.match(/!\s*[A-Za-z0-9_.]*(?:texPath|photo|image|img|banner|preview|thumb|icon|media|url)[A-Za-z0-9_.]*\.StartsWith\s*\(\s*"https?:?"/i);
      if (httpDropMatch) {
        const idx = httpDropMatch.index || 0;
        const nearbyWindow = text.slice(Math.max(0, idx - 200), Math.min(text.length, idx + 900));
        const hasHttpPassthrough =
          /else\s+if\s*\([^)]*StartsWith\s*\(\s*"http/i.test(nearbyWindow) ||
          /Uri\.TryCreate\s*\([^)]*UriSchemeHttp/i.test(nearbyWindow) ||
          /photoUrl\s*=\s*[A-Za-z0-9_.]*texPath/i.test(nearbyWindow);
        if (!hasHttpPassthrough) {
          record(
            'Gate1',
            'WARN',
            'CS_SILENT_HTTP_MEDIA_DROP',
            `${rel} excludes remote http(s):// media via "${httpDropMatch[0]}" with no visible http(s) passthrough/proxy branch!`,
            'In-game renderers (e.g. UnityWebRequest remote banners/Steam UGC previews) often store http(s):// URLs in texPath. Pass safe http(s):// URLs through to <img referrerpolicy="no-referrer"> or proxy them instead of silently dropping them to empty strings.'
          );
        }
      }

      if (/\bWindowStack\.IsOpen\b|\bDoWindowContents\b/.test(text)) {
        record(
          'Gate1',
          'WARN',
          'CS_WINDOW_VISIBILITY_GATE',
          `${rel} references WindowStack.IsOpen / DoWindowContents; verify data keeps updating when the in-game window is closed/hidden!`,
          'OmniScreen users typically hide the in-game window while viewing the second screen. Use a WebUI activity lease or GameComponentTick so updates do not stall.'
        );
      }
    }

    if (/Omniscreen\.EventBus|OmniScreenBridge\.Publish|\.Publish\s*\(\s*"[^"]+"/.test(text)) {
      usesEventBusPublish = true;
    }

    // Collect public PascalCase DTO auto-properties without [JsonPropertyName]
    const propRegex = /(?:^|\n)([ \t]*(?:\[[^\]]+\][ \t]*\r?\n)*)[ \t]*public\s+[\w<>\[\]?.,\s]+\s+([A-Z][A-Za-z0-9_]*)\s*\{\s*get;/g;
    let pm;
    while ((pm = propRegex.exec(text)) !== null) {
      const attrs = pm[1] || '';
      const propName = pm[2];
      if (!/JsonPropertyName/.test(attrs) && !['ExtensionId', 'ExtensionName', 'Version', 'IsAvailable', 'IsMainThread'].includes(propName)) {
        pascalDtoProps.add(propName);
      }
    }
  }

  // Standalone runnability checks for C# IRimApiExtension mods declaring panels
  if (ctx.extensionIds.size > 0 && ctx.panels.length > 0) {
    const hasStandaloneUiRoute = Array.from(ctx.csGetRoutes).some((ep) =>
      /\/(?:ui|index\.html|asset\/\{[^}]+\}|ui\/\{[^}]+\})$/i.test(ep)
    );
    if (hasStandaloneUiRoute) {
      record('Gate1', 'PASS', 'STANDALONE_UI_ROUTE', 'IRimApiExtension exposes a standalone UI/asset route for use without OmniScreen');
    } else {
      record(
        'Gate1',
        'WARN',
        'STANDALONE_UI_ROUTE',
        'No standalone /ui route detected on IRimApiExtension; panel may 404 when OmniScreen is uninstalled',
        'Mount GET /api/v1/<ext>/ui (and static assets) on your own IRimApiExtension so the panel works without OmniScreen.'
      );
    }

    const allCsJoined = csFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
    const hasSettingsEntry = /\bDoSettingsWindowContents\b/.test(allCsJoined);
    const hasOpenUrlOrGuide = /\bApplication\.OpenURL\b|\bOpenUrlInBrowser\b|\bsystemCopyBuffer\b/.test(allCsJoined);
    if (hasSettingsEntry && hasOpenUrlOrGuide) {
      record('Gate1', 'PASS', 'STANDALONE_SETTINGS_GUIDE', 'C# ModSettings provides standalone browser open/copy connection entry');
    } else {
      record(
        'Gate1',
        'WARN',
        'STANDALONE_SETTINGS_GUIDE',
        'Missing standalone connection guide (OpenURL / copy URL) in ModSettings for users without OmniScreen',
        'Add a dual-state connection guide in DoSettingsWindowContents: show local/LAN URL + Open/Copy buttons when OmniScreen is inactive, and collapse to a short notice + "Open OmniScreen Settings" button when Longifolene.Omniscreen is active.'
      );
    }
  }

  if (csUsingBuilderSuccess.length > 0) {
    record(
      'Gate1',
      'WARN',
      'RIMAPI_SNAKE_CASE_TRAP',
      `ResponseBuilder.Success() found in ${csUsingBuilderSuccess.join(', ')}`,
      'RIMAPI ResponseBuilder.Success uses Newtonsoft SnakeCaseContractResolver (mangles camelCase to snake_case). Prefer System.Text.Json(CamelCase) + ResponseBuilder.SendRawJson.'
    );
  }

  if (ctx.csGetRoutes.size > 0 || ctx.csWriteRoutes.size > 0) {
    record(
      'Gate1',
      'PASS',
      'CS_ROUTE_INVENTORY',
      `Discovered ${ctx.csGetRoutes.size} GET route(s) and ${ctx.csWriteRoutes.size} write route(s) in IRimApiExtension`
    );
    if (ctx.csWriteRoutes.size > 0) {
      record(
        'Gate1',
        'WARN',
        'WRITE_ENDPOINTS_INVENTORY',
        `${ctx.csWriteRoutes.size} write endpoint(s) are NOT auto-invoked by Gate 2 (side-effect safety); list them for in-game interactive verification`,
        Array.from(ctx.csWriteRoutes).join(', ')
      );
    }
  }

  // Scan compiled 1.7 / Compat DLLs for stale HttpListenerContext reference paired with IRimApiExtension
  for (const dll of dllFiles) {
    const rel = path.relative(modRoot, dll);
    if (!/1\.7|Compat|Bridge|Omni/i.test(rel)) continue;
    try {
      const buf = fs.readFileSync(dll);
      const latin1 = buf.toString('latin1');
      if (latin1.includes('IRimApiExtension') && latin1.includes('HttpListenerContext')) {
        record(
          'Gate1',
          'FAIL',
          'DLL_RIMAPI_16_ABI',
          `Compiled binary ${rel} binds IRimApiExtension to legacy System.Net.HttpListenerContext!`,
          'Rebuild against RimWorld 1.7 RIMAPI 2.0 (RIMAPI.Http.RimApiContext).'
        );
      }
    } catch {
      // ignore unreadable binary
    }
  }

  // 1.4 Frontend files inside OmniScreen/ (and WebUI/ if present)
  const webRoots = [omniDir, findDirCaseInsensitive(modRoot, 'WebUI')].filter(Boolean);
  const jsFiles = [];
  const htmlFiles = [];
  const cssFiles = [];
  for (const wr of webRoots) {
    for (const f of walkFiles(wr)) {
      const ext = path.extname(f).toLowerCase();
      if (ext === '.js' || ext === '.mjs') jsFiles.push(f);
      else if (ext === '.html' || ext === '.htm') htmlFiles.push(f);
      else if (ext === '.css') cssFiles.push(f);
    }
  }

  for (const jf of jsFiles) {
    const rel = path.relative(modRoot, jf);
    const text = fs.readFileSync(jf, 'utf8');

    // Syntax check via node --check
    try {
      execFileSync(process.execPath, ['--check', jf], { stdio: 'pipe' });
      record('Gate1', 'PASS', 'JS_SYNTAX', `${rel} passed node --check`);
    } catch (err) {
      record('Gate1', 'FAIL', 'JS_SYNTAX', `${rel} has JavaScript syntax error`, (err.stderr || err.message).toString().trim());
    }

    // bridge.js API misuse checks
    if (/(?:getTheme\(\)\s*\??\.theme\b|const\s+(\w+)\s*=\s*[^;\n]*getTheme\(\)[\s\S]{0,160}\1\s*\??\.theme\b|onThemeChange\s*\(\s*\(\s*\{\s*[^}]*\btheme\b|onThemeChange\s*\(\s*\(\s*(\w+)\s*\)\s*=>[\s\S]{0,200}\2\s*\??\.theme\b)/.test(text)) {
      record(
        'Gate1',
        'FAIL',
        'SDK_THEME_PROP_MISUSE',
        `${rel} reads ".theme" from OmniScreen.getTheme()/onThemeChange()!`,
        'bridge.js returns { id, colorScheme, tokens } — the theme identifier property is ".id", NOT ".theme".'
      );
    }

    if (/openSharedSse\s*\([^)]*\)[\s\S]{0,120}\.(?:on|off)\s*\(/.test(text)) {
      record(
        'Gate1',
        'FAIL',
        'SDK_SHARED_SSE_MISUSE',
        `${rel} calls .on()/.off() on OmniScreen.openSharedSse() wrapper!`,
        'openSharedSse() returns an EventSource-compatible object with .addEventListener(), .removeEventListener(), and .close().'
      );
    }

    // Foreign coupling checks
    for (const pat of FOREIGN_COUPLED_PATTERNS) {
      if (pat.re.test(text)) {
        record('Gate1', 'FAIL', 'ANTI_COUPLING', `${rel} contains ${pat.label}`);
      }
    }

    // Large inline Base64 check
    if (/data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]{2048,}/i.test(text)) {
      record('Gate1', 'FAIL', 'JS_BASE64', `${rel} embeds a large Base64 image blob.`);
    }

    // Silent fetch catch warning
    if (/fetch\s*\([\s\S]{0,400}catch\s*(?:\(\s*_?\s*\))?\s*\{\s*(?:\/\/[^\n]*\n\s*)?\}/m.test(text)) {
      record('Gate1', 'WARN', 'SILENT_FETCH_CATCH', `${rel} has an empty catch block after fetch(); surface errors explicitly to avoid hiding 404/500 failures.`);
    }

    // Extract /api/v1/... endpoints & subscribe('topic') & consumed properties
    for (const m of text.matchAll(/['"`](\/api\/v1\/[a-zA-Z0-9_\-\/]+)['"`]/g)) {
      const ep = m[1];
      if (!ep.startsWith('/api/v1/omniscreen/')) {
        ctx.discoveredApiEndpoints.add(ep);
      }
    }
    for (const m of text.matchAll(/subscribe\s*\(\s*['"`]([^'"`]+)['"`]/g)) {
      ctx.discoveredTopics.add(m[1]);
    }
    for (const m of text.matchAll(/\b(?:data|msg|payload|item|state|row|entry|m|d)\.([a-z][A-Za-z0-9_]*)\b/g)) {
      ctx.jsConsumedProps.add(m[1]);
    }
  }

  for (const hf of htmlFiles) {
    const rel = path.relative(modRoot, hf);
    const text = fs.readFileSync(hf, 'utf8');
    if (!/\/api\/v1\/omniscreen\/sdk\/bridge\.js/i.test(text)) {
      record('Gate1', 'WARN', 'HTML_NO_BRIDGE_JS', `${rel} does not reference /api/v1/omniscreen/sdk/bridge.js`);
    } else {
      record('Gate1', 'PASS', 'HTML_BRIDGE_JS', `${rel} includes OmniScreen bridge.js SDK`);
    }
  }

  let hasEmbeddedCss = false;
  for (const cf of cssFiles) {
    const rel = path.relative(modRoot, cf);
    const text = fs.readFileSync(cf, 'utf8');
    if (/\.embedded-mode\b/.test(text)) hasEmbeddedCss = true;
    if (/data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]{2048,}/i.test(text)) {
      record('Gate1', 'FAIL', 'CSS_BASE64', `${rel} embeds a large Base64 image blob.`);
    }
    // Check if :hover sets var(--btn-bg-hover) without pairing a foreground color declaration (polarity-flip contrast risk)
    const hoverBlocks = text.match(/:hover[^{]*\{[^}]*var\(--btn-bg-hover[^}]*\}/g) || [];
    const missingHoverColor = hoverBlocks.filter((blk) => !/(?:^|[;{\s])color\s*:/.test(blk));
    if (missingHoverColor.length > 0) {
      record(
        'Gate1',
        'WARN',
        'CSS_HOVER_MISSING_TEXT_TOKEN',
        `${rel} has ${missingHoverColor.length} :hover block(s) using var(--btn-bg-hover) without setting color: var(--btn-text-hover, var(--btn-text))`,
        'Polarity-flip themes (e.g. Monolyn or custom third-party dark/light hover themes) can turn white-on-white unless hover background and text color are paired.'
      );
    }
  }
  if (cssFiles.length > 0 && !hasEmbeddedCss) {
    record('Gate1', 'WARN', 'CSS_NO_EMBEDDED_MODE', 'No .embedded-mode CSS rule found in panel/adapter stylesheets.');
  }

  // Cross-check C# EventBus PascalCase DTO vs OmniScreen EventBus.cs serializer vs JS camelCase reads
  if (usesEventBusPublish && pascalDtoProps.size > 0) {
    const busInfo = detectOmniScreenEventBusCamelCase();
    const overlapping = [];
    for (const p of pascalDtoProps) {
      const camel = toCamelCase(p);
      if (camel !== p && ctx.jsConsumedProps.has(camel)) {
        overlapping.push(`${p} -> ${camel}`);
      }
    }
    if (overlapping.length > 0 && busInfo.found && busInfo.camelCase === false) {
      record(
        'Gate1',
        'FAIL',
        'EVENTBUS_PASCAL_CAMEL_MISMATCH',
        `C# publishes PascalCase DTOs to Omniscreen.EventBus while JS reads camelCase, and OmniScreen EventBus.cs currently has NO CamelCase naming policy!`,
        `Affected fields (${overlapping.length}): ${overlapping.slice(0, 10).join(', ')}${overlapping.length > 10 ? ', ...' : ''}. Add [JsonPropertyName("camel")] / camelCase properties or fix EventBus.cs.`
      );
    } else if (overlapping.length > 0 && !busInfo.found) {
      record(
        'Gate1',
        'WARN',
        'EVENTBUS_CASING_CHECK',
        `C# publishes PascalCase DTOs to EventBus while JS reads camelCase (${overlapping.slice(0, 6).join(', ')}). Verify wire JSON casing via --live!`
      );
    }
  }

  return ctx;
}

async function runGate2(modRoot, args, ctx) {
  const baseUrl = args.url;

  try {
    const parsedUrl = new URL(baseUrl);
    if (parsedUrl.port && parsedUrl.port !== '8767') {
      record(
        'Gate2',
        'WARN',
        'LIVE_NON_DEFAULT_PORT',
        `--live is targeting non-default port ${parsedUrl.port} (${baseUrl})`,
        'Confirm this is a real RimWorld RIMAPI instance (not a local mock server). Do NOT report mock runs as real-game Gate 2 passes!'
      );
    }
  } catch {
    // ignore URL parse error; httpRequest will report it
  }

  // 2.1 OmniScreen health
  let healthRes;
  try {
    healthRes = await httpRequest(`${baseUrl}/api/v1/omniscreen/health`, 3000);
  } catch (err) {
    const code = err && err.code ? String(err.code) : '';
    const isSandboxBlock = /EACCES|EPERM|ENETUNREACH/i.test(code) || /EACCES|EPERM|permission|sandbox/i.test(err.message || '');
    record(
      'Gate2',
      'FAIL',
      isSandboxBlock ? 'LIVE_SANDBOX_BLOCKED' : 'LIVE_SERVER_UNREACHABLE',
      `Cannot reach OmniScreen/RIMAPI at ${baseUrl}: ${err.message}`,
      isSandboxBlock
        ? 'Loopback access appears blocked by a network-restricted sandbox. Re-run this single command outside the sandbox instead of substituting a mock server!'
        : 'RimWorld/RIMAPI is not listening here. Start or restart RimWorld 1.7 into a save with RIMAPI + OmniScreen loaded, then re-run --live.'
    );
    return;
  }

  if (healthRes.status !== 200) {
    record('Gate2', 'FAIL', 'LIVE_HEALTH_STATUS', `GET /api/v1/omniscreen/health returned HTTP ${healthRes.status}`);
    return;
  }
  record('Gate2', 'PASS', 'LIVE_HEALTH', `OmniScreen online: ${healthRes.body.slice(0, 160)}`);

  // 2.2 Check panels registered & reachable
  try {
    const panelsRes = await httpRequest(`${baseUrl}/api/v1/omniscreen/panels`, 3000);
    const livePanels = JSON.parse(panelsRes.body);
    const liveById = new Map(Array.isArray(livePanels) ? livePanels.map((p) => [p.id, p]) : []);
    for (const p of ctx.panels) {
      if (!liveById.has(p.id)) {
        record('Gate2', 'FAIL', 'LIVE_PANEL_NOT_REGISTERED', `Panel "${p.id}" from panels.json was NOT returned by GET /api/v1/omniscreen/panels`);
      } else {
        const panelUrl = p.url.startsWith('http') ? p.url : `${baseUrl}${p.url}`;
        const pageRes = await httpRequest(panelUrl, 3000);
        if (pageRes.status === 200) {
          record('Gate2', 'PASS', 'LIVE_PANEL_HTTP', `Panel "${p.id}" registered and ${p.url} -> 200 OK (${pageRes.body.length} bytes)`);
        } else {
          record('Gate2', 'FAIL', 'LIVE_PANEL_HTTP', `Panel "${p.id}" URL ${p.url} returned HTTP ${pageRes.status}`);
        }
      }
    }
  } catch (err) {
    record('Gate2', 'FAIL', 'LIVE_PANELS_CHECK', `Failed checking /api/v1/omniscreen/panels: ${err.message}`);
  }

  // 2.3 Probe discovered custom GET endpoints & verify JSON key casing
  for (const ep of ctx.discoveredApiEndpoints) {
    // Skip obvious write paths (when discovered from JS literals) and parameterized asset/photo endpoints
    if (!ctx.csGetRoutes.has(ep) && /\/(send|post|update|title|delete|set|toggle|action|submit)\b/i.test(ep)) continue;
    if (/\/(photo|image|texture|frame|file|asset)\b/i.test(ep) && !ep.includes('?')) {
      record('Gate2', 'SKIP', 'LIVE_API_PARAM_BINARY', `Skipped parameterized media GET ${ep} (requires query parameter)`);
      continue;
    }
    try {
      const res = await httpRequest(`${baseUrl}${ep}`, 4000);
      if (res.status < 200 || res.status >= 300) {
        record(
          'Gate2',
          'FAIL',
          'LIVE_API_HTTP_ERROR',
          `GET ${ep} returned HTTP ${res.status}`,
          res.body.slice(0, 200)
        );
        continue;
      }
      const ctype = String(res.headers['content-type'] || '').toLowerCase();
      if (ctype.startsWith('image/') || ctype.startsWith('application/octet-stream')) {
        record('Gate2', 'PASS', 'LIVE_API_BINARY_OK', `GET ${ep} -> 200 OK (${ctype}, ${res.body.length} bytes)`);
        continue;
      }
      let parsed;
      try {
        parsed = JSON.parse(res.body);
      } catch (e) {
        record('Gate2', 'FAIL', 'LIVE_API_BAD_JSON', `GET ${ep} returned non-JSON body: ${e.message}`);
        continue;
      }
      const mismatches = [...analyzeKeyCasingMismatch(parsed, ctx.jsConsumedProps, ep)];
      for (const [k, v] of Object.entries(parsed || {})) {
        if (Array.isArray(v) && v.length > 0 && v[0] && typeof v[0] === 'object') {
          mismatches.push(...analyzeKeyCasingMismatch(v[0], ctx.jsConsumedProps, `${ep}.${k}[0]`));
        }
      }
      if (mismatches.length > 0) {
        record(
          'Gate2',
          'FAIL',
          'LIVE_API_CASING_MISMATCH',
          `GET ${ep} returned JSON keys whose casing disagrees with frontend JS!`,
          mismatches.slice(0, 8).map((m) => `${m.context}: server="${m.actual}" vs js="${m.expectedByJs}"`).join('; ')
        );
      } else {
        const keys = Object.keys(parsed || {}).slice(0, 10).join(', ');
        record('Gate2', 'PASS', 'LIVE_API_OK', `GET ${ep} -> 200 OK (keys: ${keys})`);
      }
    } catch (err) {
      record('Gate2', 'FAIL', 'LIVE_API_REQUEST_FAILED', `GET ${ep} failed: ${err.message}`);
    }
  }

  // 2.4 Live SSE EventBus capture & wire-format key casing cross-check
  if (ctx.discoveredTopics.size > 0) {
    const topicsParam = Array.from(ctx.discoveredTopics).join(',');
    const sseUrl = `${baseUrl}/api/v1/omniscreen/stream?topics=${encodeURIComponent(topicsParam)}`;
    const sseResult = await captureSseEvents(sseUrl, args.sseMs);
    const msgEvents = sseResult.events.filter((e) => e.event === 'message' && e.data && typeof e.data === 'object');
    if (sseResult.status !== 200) {
      record('Gate2', 'FAIL', 'LIVE_SSE_CONNECT', `GET ${sseUrl} failed (status=${sseResult.status}, error=${sseResult.error || 'none'})`);
    } else if (msgEvents.length === 0) {
      record('Gate2', 'WARN', 'LIVE_SSE_NO_EVENTS', `Connected to EventBus (${topicsParam}) for ${args.sseMs}ms but received 0 topic events (game may be paused/idle).`);
    } else {
      const allMismatches = [];
      for (const ev of msgEvents) {
        const topic = ev.data.topic || 'unknown';
        const payload = ev.data.payload;
        if (payload && typeof payload === 'object') {
          allMismatches.push(...analyzeKeyCasingMismatch(payload, ctx.jsConsumedProps, `SSE:${topic}`));
        }
      }
      if (allMismatches.length > 0) {
        const uniq = new Map();
        for (const m of allMismatches) uniq.set(`${m.context}:${m.actual}`, m);
        record(
          'Gate2',
          'FAIL',
          'LIVE_SSE_CASING_MISMATCH',
          `Live EventBus SSE payload keys DO NOT match frontend JS casing!`,
          Array.from(uniq.values()).slice(0, 10).map((m) => `${m.context}: wire="${m.actual}" vs js="${m.expectedByJs}"`).join('; ')
        );
      } else {
        record('Gate2', 'PASS', 'LIVE_SSE_CONTRACT', `Captured ${msgEvents.length} live EventBus event(s); payload keys match frontend JS casing`);
      }
    }
  }

  // 2.5 RimWorld Player.log scan (RimWorld 1.7 uses Logs\Player.log; 1.6 used root Player.log)
  const logProbe = resolvePlayerLog(args.playerLog);
  if (logProbe.status === 'ok') {
    try {
      const stat = fs.statSync(logProbe.path);
      const readSize = Math.min(stat.size, 512 * 1024);
      const fd = fs.openSync(logProbe.path, 'r');
      const buf = Buffer.alloc(readSize);
      fs.readSync(fd, buf, 0, readSize, stat.size - readSize);
      fs.closeSync(fd);
      const tail = buf.toString('utf8');
      const markers = [
        ...Array.from(ctx.assemblyNames),
        ...Array.from(ctx.extensionIds),
        ctx.packageId
      ].filter((x) => x && x.length >= 4);

      const errorLines = [];
      for (const line of tail.split(/\r?\n/)) {
        if (!/(TypeLoadException|MissingMethodException|ReflectionTypeLoadException|Could not load type|Error|Exception|Failed to register)/i.test(line)) continue;
        if (markers.some((m) => line.toLowerCase().includes(m.toLowerCase()))) {
          errorLines.push(line.trim().slice(0, 220));
        }
      }
      if (errorLines.length > 0) {
        record(
          'Gate2',
          'FAIL',
          'PLAYER_LOG_ERRORS',
          `Found ${errorLines.length} runtime error line(s) in ${path.basename(path.dirname(logProbe.path))}\\Player.log mentioning this mod/assembly`,
          errorLines.slice(0, 5).join(' | ')
        );
      } else {
        record('Gate2', 'PASS', 'PLAYER_LOG_CLEAN', `No runtime loader/reflection errors found for mod markers in ${logProbe.path}`);
      }
    } catch (err) {
      record('Gate2', 'WARN', 'PLAYER_LOG_READ', `Could not read Player.log: ${err.message}`);
    }
  } else if (logProbe.status === 'denied') {
    record('Gate2', 'SKIP', 'PLAYER_LOG_SANDBOX_DENIED', `Cannot access RimWorld Logs\\Player.log (sandbox permission denied): ${logProbe.path}`);
  } else {
    record('Gate2', 'SKIP', 'PLAYER_LOG_MISSING', `Player.log not found at RimWorld 1.7 (Logs\\Player.log) or 1.6 (Player.log) locations.`);
  }
}

function resolvePlayerLog(overridePath) {
  const baseDir = path.join(os.homedir(), 'AppData', 'LocalLow', 'Ludeon Studios', 'RimWorld by Ludeon Studios');
  const candidates = overridePath
    ? [overridePath]
    : [path.join(baseDir, 'Logs', 'Player.log'), path.join(baseDir, 'Player.log')];

  let sawDenied = '';
  for (const p of candidates) {
    try {
      fs.accessSync(p, fs.constants.R_OK);
      return { status: 'ok', path: p };
    } catch (err) {
      if (err && (err.code === 'EACCES' || err.code === 'EPERM')) {
        sawDenied = p;
      }
    }
  }
  if (sawDenied) return { status: 'denied', path: sawDenied };
  return { status: 'missing', path: candidates[0] };
}

async function runEnvCheck(args) {
  console.log('=== OmniScreen Verification Environment Check ===');
  console.log(`Node.js     : ${process.version} (WebSocket=${typeof WebSocket === 'function' ? 'yes' : 'no'})`);

  const browserPath = findBrowserExecutable();
  console.log(`Browser     : ${browserPath || 'NOT FOUND (Gate 3 unavailable)'}`);

  const logProbe = resolvePlayerLog(args.playerLog);
  console.log(`Player.log  : ${logProbe.status.toUpperCase()} (${logProbe.path})`);

  let liveStatus = 'UNKNOWN';
  let liveDetail = '';
  try {
    const res = await httpRequest(`${args.url}/api/v1/omniscreen/health`, 2500);
    if (res.status === 200) {
      liveStatus = 'OK';
      liveDetail = res.body.slice(0, 140);
    } else {
      liveStatus = `HTTP_${res.status}`;
    }
  } catch (err) {
    const code = err && err.code ? String(err.code) : '';
    const isSandbox = /EACCES|EPERM|ENETUNREACH/i.test(code) || /EACCES|EPERM|permission|sandbox/i.test(err.message || '');
    liveStatus = isSandbox ? 'SANDBOX_BLOCKED' : 'UNREACHABLE';
    liveDetail = err.message || code;
  }
  console.log(`Live Server : ${liveStatus} (${args.url})${liveDetail ? ' -> ' + liveDetail : ''}`);

  console.log('');
  console.log('Available Gates in Current Shell:');
  console.log('  Gate 1 (Static / ABI / WCAG / Routes) : READY');
  console.log(`  Gate 2 (--live HTTP / SSE / Log)      : ${liveStatus === 'OK' ? 'READY' : `BLOCKED (${liveStatus})`}`);
  console.log(`  Gate 3 (--screenshot Headless Render) : ${liveStatus === 'OK' && browserPath && typeof WebSocket === 'function' ? 'READY' : 'BLOCKED (needs Live Server + Chrome/Edge + Node WebSocket)'}`);
  if (liveStatus === 'SANDBOX_BLOCKED') {
    console.log('');
    console.log('Hint: Loopback 127.0.0.1 is blocked by the sandbox.');
    console.log('      Run Gate 2/3 outside the sandbox if supported, OR skip to in-game user check without creating a fake mock server.');
  } else if (logProbe.status === 'denied') {
    console.log('');
    console.log('Note: Gate 1/2/3 can run directly in this shell; only RimWorld Logs\\Player.log inspection will be skipped unless run outside the sandbox.');
  }
}

function findBrowserExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

async function runGate3(args, ctx) {
  if (!args.screenshot) return;
  const browserPath = findBrowserExecutable();
  if (!browserPath) {
    record('Gate3', 'FAIL', 'BROWSER_NOT_FOUND', 'No Chrome/Edge executable found for headless verification.');
    return;
  }
  if (typeof WebSocket !== 'function') {
    record('Gate3', 'FAIL', 'NO_WEBSOCKET', 'Node.js WebSocket global not available (requires Node 21+ or Chrome CDP client).');
    return;
  }

  fs.mkdirSync(args.screenshot, { recursive: true });
  const profileDir = path.join(args.screenshot, '.cdp-profile');
  fs.mkdirSync(profileDir, { recursive: true });

  const child = spawn(browserPath, [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-crash-reporter',
    '--disable-breakpad',
    '--window-size=1024,720',
    '--remote-debugging-port=0',
    `--user-data-dir=${profileDir}`,
    'about:blank'
  ], { stdio: ['ignore', 'pipe', 'pipe'] });

  let wsEndpoint = '';
  const waitWs = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out waiting for Chrome DevTools WebSocket')), 10000);
    const onData = (chunk) => {
      const m = chunk.toString('utf8').match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    };
    child.stderr.on('data', onData);
    child.stdout.on('data', onData);
    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Browser exited early with code ${code}`));
    });
  });

  try {
    wsEndpoint = await waitWs;
    const u = new URL(wsEndpoint);
    const listRes = await httpRequest(`http://127.0.0.1:${u.port}/json/list`, 3000);
    const targets = JSON.parse(listRes.body);
    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    if (!pageTarget || !pageTarget.webSocketDebuggerUrl) {
      throw new Error('No page target available in headless browser');
    }

    const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', rej, { once: true });
    });

    let msgId = 0;
    const pending = new Map();
    const listeners = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method) {
        for (const fn of listeners) fn(msg);
      }
    });

    const cdp = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++msgId;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });

    await cdp('Page.enable');
    await cdp('Runtime.enable');
    await cdp('Network.enable');
    const viewports = [
      { label: 'rimworld', theme: 'rimworld', width: 960, height: 680, checkOverflow: false },
      { label: 'ratkin', theme: 'ratkin', width: 960, height: 680, checkOverflow: false },
      { label: 'narrow', theme: 'rimworld', width: 420, height: 640, checkOverflow: true }
    ];

    for (const p of ctx.panels) {
      const panelBase = p.url.startsWith('http') ? p.url : `${args.url}${p.url}`;
      for (const vp of viewports) {
        await cdp('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: false });
        const sep = panelBase.includes('?') ? '&' : '?';
        const targetUrl = `${panelBase}${sep}theme=${vp.theme}`;

        const consoleErrors = [];
        const pageErrors = [];
        const httpFailures = [];

        const handler = (m) => {
          if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
            const txt = (m.params.args || []).map((a) => a.value || a.description || '').join(' ');
            consoleErrors.push(txt);
          } else if (m.method === 'Runtime.exceptionThrown') {
            pageErrors.push(m.params.exceptionDetails?.text || 'Uncaught exception');
          } else if (m.method === 'Network.responseReceived' && m.params.response?.status >= 400) {
            httpFailures.push(`${m.params.response.status} ${m.params.response.url}`);
          } else if (m.method === 'Network.loadingFailed' && !m.params.canceled) {
            httpFailures.push(`NET_FAIL ${m.params.errorText || ''}`);
          }
        };
        listeners.push(handler);

        await cdp('Page.navigate', { url: targetUrl });
        await new Promise((r) => setTimeout(r, 2500));

        const evalRes = await cdp('Runtime.evaluate', {
          returnByValue: true,
          expression: `(() => {
            const text = (document.body && document.body.innerText) ? document.body.innerText.trim() : '';
            const lines = text.split(/\\r?\\n/).map(s => s.trim()).filter(Boolean);
            const badTokenLines = lines.filter(l => /\\bundefined\\b|\\[object Object\\]|\\bNaN\\b/.test(l)).length;
            const overflowPx = Math.max(0, (document.documentElement ? document.documentElement.scrollWidth : 0) - window.innerWidth);
            const imgs = Array.from(document.querySelectorAll('img')).filter((im) => {
              const st = window.getComputedStyle(im);
              return st && st.display !== 'none' && st.visibility !== 'hidden';
            });
            const brokenImgs = imgs
              .filter((im) => im.complete && im.naturalWidth === 0)
              .map((im) => im.getAttribute('src') || '(no src)');
            const loadedImgCount = imgs.filter((im) => im.complete && im.naturalWidth > 0).length;
            return {
              title: document.title,
              textLen: text.length,
              lineCount: lines.length,
              badTokenLines,
              overflowPx,
              imgCount: imgs.length,
              loadedImgCount,
              brokenImgs: brokenImgs.slice(0, 6)
            };
          })()`
        });
        const dom = evalRes?.result?.value || {};

        const shot = await cdp('Page.captureScreenshot', { format: 'png' });
        const outPng = path.join(args.screenshot, `${p.id}-${vp.label}.png`);
        fs.writeFileSync(outPng, Buffer.from(shot.data, 'base64'));

        listeners.splice(listeners.indexOf(handler), 1);

        if (consoleErrors.length > 0 || pageErrors.length > 0) {
          record('Gate3', 'FAIL', 'RENDER_CONSOLE_ERROR', `${p.id} (${vp.label}) threw console/page errors`, [...consoleErrors, ...pageErrors].slice(0, 4).join(' | '));
        } else if (httpFailures.length > 0) {
          record('Gate3', 'FAIL', 'RENDER_HTTP_ERROR', `${p.id} (${vp.label}) had ${httpFailures.length} failed network request(s)`, httpFailures.slice(0, 4).join(' | '));
        } else if (dom.textLen === 0 || dom.badTokenLines >= 1) {
          record(
            'Gate3',
            'FAIL',
            'RENDER_DOM_ANOMALY',
            `${p.id} (${vp.label}) rendered empty or corrupted DOM (textLen=${dom.textLen}, undefined/NaN=${dom.badTokenLines})!`,
            `Screenshot saved for inspection: ${outPng}`
          );
        } else if (Array.isArray(dom.brokenImgs) && dom.brokenImgs.length > 0) {
          record(
            'Gate3',
            'FAIL',
            'RENDER_BROKEN_IMAGES',
            `${p.id} (${vp.label}) has ${dom.brokenImgs.length} broken <img> element(s) (naturalWidth === 0)`,
            `${dom.brokenImgs.join(', ')} | Screenshot: ${outPng}`
          );
        } else if (vp.checkOverflow && dom.overflowPx > 4) {
          record(
            'Gate3',
            'WARN',
            'RENDER_NARROW_OVERFLOW',
            `${p.id} (${vp.width}x${vp.height}) overflows horizontally by ${dom.overflowPx}px`,
            `Screenshot: ${outPng}`
          );
        } else {
          record('Gate3', 'PASS', 'RENDER_OK', `${p.id} (${vp.label} ${vp.width}x${vp.height}) rendered cleanly (0 errors, textLen=${dom.textLen}, imgs=${dom.loadedImgCount || 0}/${dom.imgCount || 0})`, `Screenshot: ${outPng}`);
        }
      }
    }

    ws.close();
  } catch (err) {
    record('Gate3', 'FAIL', 'BROWSER_ERROR', `Headless render failed: ${err.message}`);
  } finally {
    try { child.kill(); } catch {}
  }
}

async function main() {
  const args = parseArgs(process.argv);
  if (args.envCheck) {
    await runEnvCheck(args);
    process.exit(0);
  }
  if (!args.mod) {
    console.error('Error: --mod "<ModRoot>" (or --env-check) is required.');
    process.exit(2);
  }
  const modRoot = path.resolve(args.mod);
  console.log(`=== OmniScreen Adaptation Verifier ===`);
  console.log(`Target Mod : ${modRoot}`);
  console.log(`Live Mode  : ${args.live ? `ON (${args.url})` : 'OFF (Gate 1 static only)'}`);
  console.log(`Screenshot : ${args.screenshot || 'OFF'}`);
  console.log('');

  const ctx = runGate1(modRoot);
  if (args.live) {
    await runGate2(modRoot, args, ctx);
  } else {
    record('Gate2', 'SKIP', 'LIVE_SKIPPED', 'Skipped Gate 2 (--live not specified). Do NOT claim runtime verification until --live passes!');
  }
  if (args.screenshot) {
    await runGate3(args, ctx);
  }

  const fails = results.filter((r) => r.level === 'FAIL').length;
  const warns = results.filter((r) => r.level === 'WARN').length;
  const passes = results.filter((r) => r.level === 'PASS').length;
  const skips = results.filter((r) => r.level === 'SKIP').length;

  console.log('');
  console.log(`=== Summary: PASS=${passes} WARN=${warns} FAIL=${fails} SKIP=${skips} ===`);
  if (args.json) {
    console.log(JSON.stringify({ modRoot, passes, warns, fails, skips, results }, null, 2));
  }
  process.exit(fails > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
