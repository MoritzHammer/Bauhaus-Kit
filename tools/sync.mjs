#!/usr/bin/env node
// Kopiert das Kit in eine App und schreibt kit.lock.json. Aufruf: node tools/sync.mjs ../meine-app
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkLock, hashFile, walk } from './check.mjs';

const KIT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function sync(app, { force = false } = {}) {
  if (!existsSync(join(app, 'Cargo.toml')) || !existsSync(join(app, 'web'))) throw new Error(`${app} ist keine App (Cargo.toml oder web/ fehlt).`);
  if (!force && (existsSync(join(app, 'kit')) || existsSync(join(app, 'web/kit')))) {
    const changed = checkLock(app);
    if (changed.length) throw new Error(`Die Kopie wurde verändert und würde überschrieben:\n${changed.join('\n')}\nMit --force trotzdem ersetzen.`);
  }
  for (const d of ['kit', 'web/kit']) rmSync(join(app, d), { recursive: true, force: true });
  cpSync(join(KIT, 'web'), join(app, 'web/kit'), { recursive: true });
  for (const f of ['Cargo.toml', 'src']) cpSync(join(KIT, 'rust', f), join(app, 'kit/rust', f), { recursive: true });
  cpSync(join(KIT, 'tools/check.mjs'), join(app, 'kit/check.mjs'));
  cpSync(join(KIT, 'tools/design.mjs'), join(app, 'kit/design.mjs'));
  cpSync(join(KIT, 'tools/legal.mjs'), join(app, 'kit/legal.mjs'));
  cpSync(join(KIT, 'tools/start.mjs'), join(app, 'kit/start.mjs'));
  cpSync(join(KIT, 'rust/deny.toml'), join(app, 'kit/deny.toml'));
  for (const f of ['RULES.md', 'VERSION']) cpSync(join(KIT, f), join(app, 'kit', f));
  cpSync(join(KIT, 'docs/ARCHITEKTUR.md'), join(app, 'kit/ARCHITEKTUR.md'));
  const version = readFileSync(join(KIT, 'VERSION'), 'utf8').trim();
  const files = Object.fromEntries(['kit', 'web/kit'].flatMap((d) => walk(join(app, d))).sort().map((p) => [relative(app, p).split(sep).join('/'), hashFile(p)]));
  writeFileSync(join(app, 'kit.lock.json'), `${JSON.stringify({ version, files }, null, 2)}\n`);
  return version;
}

if (process.argv[1]?.endsWith('sync.mjs')) {
  const app = process.argv.slice(2).find((a) => !a.startsWith('--'));
  try {
    if (!app) throw new Error('Aufruf: node tools/sync.mjs <App-Ordner> [--force]');
    console.log(`Kit ${sync(resolve(app), { force: process.argv.includes('--force') })} eingespielt.`);
  } catch (err) { console.error(err.message); process.exit(1); }
}
