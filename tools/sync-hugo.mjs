#!/usr/bin/env node
// Spielt das Kit in eine Hugo-Seite ein und schreibt kit.lock.json. Aufruf: node tools/sync-hugo.mjs ../meine-seite
// Ergebnis: themes/bauhaus-kit (Layouts, Prüfung) und static/kit (Tokens, Styles, Schriften, Tag/Nacht).
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkLock, hashFile, HUGO_DIRS, walk } from './check.mjs';

const KIT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function syncHugo(site, { force = false } = {}) {
  if (!existsSync(join(site, 'hugo.toml')) && !existsSync(join(site, 'hugo.yaml')) && !existsSync(join(site, 'config.toml')) && !existsSync(join(site, 'hugo.json'))) {
    throw new Error(`${site} ist keine Hugo-Seite (hugo.toml fehlt).`);
  }
  if (!force && HUGO_DIRS.some((d) => existsSync(join(site, d)))) {
    const changed = checkLock(site, HUGO_DIRS);
    if (changed.length) throw new Error(`Die Kopie wurde verändert und würde überschrieben:\n${changed.join('\n')}\nMit --force trotzdem ersetzen.`);
  }
  for (const d of HUGO_DIRS) rmSync(join(site, d), { recursive: true, force: true });
  const [theme, kit] = HUGO_DIRS.map((d) => join(site, d));
  cpSync(join(KIT, 'hugo/theme'), theme, { recursive: true });
  cpSync(join(KIT, 'web/css'), join(kit, 'css'), { recursive: true });
  cpSync(join(KIT, 'web/fonts'), join(kit, 'fonts'), { recursive: true });
  for (const f of ['theme-boot.js', 'theme.js']) cpSync(join(KIT, 'web/js', f), join(kit, 'js', f));
  for (const f of ['tools/check.mjs', 'tools/legal.mjs', 'rust/src/legal-kit.json']) cpSync(join(KIT, f), join(theme, f.split('/').pop()));
  for (const f of ['RULES.md', 'VERSION']) cpSync(join(KIT, f), join(theme, f));
  cpSync(join(KIT, 'VERSION'), join(kit, 'VERSION'));
  const version = readFileSync(join(KIT, 'VERSION'), 'utf8').trim();
  const files = Object.fromEntries(HUGO_DIRS.flatMap((d) => walk(join(site, d))).sort().map((p) => [relative(site, p).split(sep).join('/'), hashFile(p)]));
  writeFileSync(join(site, 'kit.lock.json'), `${JSON.stringify({ version, files }, null, 2)}\n`);
  return version;
}

if (process.argv[1]?.endsWith('sync-hugo.mjs')) {
  const site = process.argv.slice(2).find((a) => !a.startsWith('--'));
  try {
    if (!site) throw new Error('Aufruf: node tools/sync-hugo.mjs <Seiten-Ordner> [--force]');
    console.log(`Kit ${syncHugo(resolve(site), { force: process.argv.includes('--force') })} eingespielt.`);
  } catch (err) { console.error(err.message); process.exit(1); }
}
