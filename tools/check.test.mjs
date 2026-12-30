import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkCss, checkLines, checkSite } from './check.mjs';
import { syncHugo } from './sync-hugo.mjs';

const css = (s) => checkCss(s).length;

test('erlaubte Werte gehen durch', () => {
  assert.deepEqual(checkCss(`
    .a { color: var(--ink); padding: var(--space-2) calc(var(--space-3) + env(safe-area-inset-left)); margin: 0 auto; gap: 2px; }
    .a:hover { font-size: var(--text-sm); z-index: var(--z-header); border-radius: 50%; white-space: nowrap; }
    @media (min-width: 961px) { .b { width: 340px; border: 1px solid var(--line); } }
    /* padding: 13px; color: #fff */`), []);
});

test('jeder Verstoß wird erkannt', () => {
  for (const bad of ['color: #fff', 'background: rgba(0,0,0,.5)', 'color: white', 'padding: 13px', 'margin: 0 -10px', 'gap: 0.5rem',
    'font-size: 14px', 'font: 700 14px Arial', 'font-family: Arial', 'z-index: 9999', 'border-radius: 12px', 'display: none !important',
    'backdrop-filter: blur(2px)', 'background: linear-gradient(red, blue)', '--eigene: #123456', 'animation: spin 1s infinite']) {
    assert.ok(css(`.a { ${bad}; }`) > 0, bad);
    assert.ok(css(`.a{display:block;${bad}}`) > 0, `${bad} (kompakt)`);
  }
  for (const w of ['(max-width: 700px)', '(width <= 700px)', '(min-width: 40em)']) assert.equal(css(`@media ${w} { .a { margin: 0 } }`), 1, w);
});

test('Zeilenregeln', () => {
  const bad = [['js', 'if (confirm("x"))'], ['js', 'el.innerHTML = x'], ['js', 'await fetch("/api")'], ['js', 'html`<p style="x">`'],
    ['html', '<script>x</script>'], ['html', '<a onclick="x">'], ['html', '<link href="https://x.de/a.css">'],
    ['rs', 'let mut tx = db.begin().await?;'], ['js', '// a \u2014 b']];
  for (const [ext, line] of bad) assert.equal(checkLines(ext, line).length, 1, line);
  const ok = [['js', 'await confirmDialog({})'], ['js', 'render(el, html`<p>`)'], ['html', '<script type="module" src="/a.js"></script>'], ['rs', 'begin_write(&db)']];
  for (const [ext, line] of ok) assert.deepEqual(checkLines(ext, line), [], line);
  assert.equal(checkLines('js', '\n'.repeat(601)).length, 1);
});

test('Farbpaare der Tokens erreichen 4,5:1 in Tag, Nacht und Bunt', () => {
  const text = readFileSync(new URL('../web/css/tokens.css', import.meta.url), 'utf8');
  const vars = (re) => Object.fromEntries([...text.match(re)[1].matchAll(/(--[\w-]+):\s*(#[0-9A-F]{6})/gi)].map((m) => [m[1], m[2]]));
  const day = vars(/\n:root \{([\s\S]*?)\n\}/);
  const night = { ...day, ...vars(/\n:root\.is-night \{([\s\S]*?)\n\}/) };
  const lum = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const buntCss = readFileSync(new URL('../web/css/bunt.css', import.meta.url), 'utf8');
  const hex = (block) => Object.fromEntries([...buntCss.match(block)[1].matchAll(/(--[\w-]+):\s*(#[0-9A-F]{6})/gi)].map((m) => [m[1], m[2]]));
  const buntDay = { ...day, ...hex(/\n:root\.is-bunt \{([\s\S]*?)\n\}/) };
  const buntNight = { ...night, ...hex(/\n:root\.is-bunt\.is-night \{([\s\S]*?)\n\}/) };
  for (const [mode, t] of [['Tag', day], ['Nacht', night], ['Bunt am Tag', buntDay], ['Bunt bei Nacht', buntNight]]) {
    const pairs = ['--ink', '--ink-2', '--muted', '--red', '--yellow-deep'].flatMap((fg) => ['--paper', '--surface'].map((bg) => [fg, bg]));
    pairs.push(['--on-color', '--red'], ['--on-color', '--blue'], ['--on-color', '--green'], ['--on-yellow', '--yellow'], ['--paper', '--ink']);
    for (const [fg, bg] of pairs) assert.ok(ratio(t[fg], t[bg]) >= 4.5, `${mode}: ${fg} auf ${bg} hat ${ratio(t[fg], t[bg]).toFixed(2)}`);
  }
});

test('Hugo-Seite: einspielen, prüfen, Änderung an der Kopie erkennen', () => {
  const site = mkdtempSync(join(tmpdir(), 'hugo-'));
  cpSync(new URL('../hugo/example', import.meta.url), site, { recursive: true });
  syncHugo(site);
  assert.deepEqual(checkSite(site), []);
  writeFileSync(join(site, 'static/kit/css/base.css'), 'a { color: red; }\n');
  assert.equal(checkSite(site).length, 1);
  assert.throws(() => syncHugo(site));
  syncHugo(site, { force: true });
  assert.deepEqual(checkSite(site), []);
});

test('Altlasten in kit.baseline.json blockieren nicht, neue Verstöße schon', async () => {
  const { execFileSync } = await import('node:child_process');
  const site = mkdtempSync(join(tmpdir(), 'hugo-'));
  cpSync(new URL('../hugo/example', import.meta.url), site, { recursive: true });
  syncHugo(site);
  const css = join(site, 'assets/css');
  mkdirSync(css, { recursive: true });
  writeFileSync(join(css, 'alt.css'), '.a { padding: 13px; }\n');
  const check = join(site, 'themes/bauhaus-kit/check.mjs');
  assert.equal(checkSite(site).length, 1);
  execFileSync('node', [check, site, '--write-baseline']);
  assert.deepEqual(checkSite(site), []);
  writeFileSync(join(css, 'alt.css'), '.a { padding: 13px; }\n.b { padding: 13px; }\n');
  assert.equal(checkSite(site).length, 1);
});

test('Hugo-Seite ohne Menü baut', async () => {
  const { execFileSync, spawnSync } = await import('node:child_process');
  if (spawnSync('hugo', ['version']).status !== 0) return; // ohne Hugo übersprungen, die CI hat es
  const site = mkdtempSync(join(tmpdir(), 'hugo-'));
  mkdirSync(join(site, 'content'));
  writeFileSync(join(site, 'hugo.toml'), 'baseURL = "/"\ntitle = "x"\ntheme = "bauhaus-kit"\n');
  writeFileSync(join(site, 'content/_index.md'), '---\ntitle: x\n---\nhi\n');
  syncHugo(site);
  execFileSync('hugo', ['--quiet'], { cwd: site });
});

test('GitHub-Abläufe: jede Action mit Prüfsumme, Vorlage nur mit Actions, die das Kit kennt', () => {
  const uses = (path) => [...readFileSync(new URL(path, import.meta.url), 'utf8').matchAll(/uses: (\S+?)@(.+)/g)].map((m) => [m[1], m[2]]);
  const kit = new Map(uses('../.github/workflows/ci.yml'));
  const template = uses('../template/_github/workflows/ci.yml');
  assert.ok(kit.size >= 5 && template.length >= 5);
  for (const [name, version] of [...kit, ...template]) assert.match(version, /^[0-9a-f]{40} # v\d/, name);
  // new-app.mjs setzt die Fassungen des Kits ein, dafür muss jede Action der Vorlage auch hier vorkommen.
  for (const [name] of template) assert.ok(kit.has(name), `${name} fehlt in der ci.yml des Kits`);
});
