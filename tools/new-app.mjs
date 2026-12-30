#!/usr/bin/env node
// Legt eine neue App an. Aufruf: node tools/new-app.mjs ../movies movies "Filme"
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { walk } from './check.mjs';
import { logoSvg, writeIcons } from './mark.mjs';
import { sync } from './sync.mjs';

const ACTION = /uses: ([\w./-]+)@(\S+ # \S+)/g;
const actionPins = (text) => new Map([...text.matchAll(ACTION)].map((m) => [m[1], m[2]]));
const KIT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [dir, slug, title] = process.argv.slice(2);
try {
  if (!dir || !/^[a-z][a-z0-9-]*$/.test(slug || '') || !title) throw new Error('Aufruf: node tools/new-app.mjs <Ordner> <kurzname> "<Titel>"');
  const app = resolve(dir);
  // Ein frisch geklontes Repo darf README, LICENSE und .gitignore haben, sonst nichts.
  const taken = existsSync(app) ? readdirSync(app).filter((f) => !['.git', 'README.md', 'LICENSE', '.gitignore'].includes(f)) : [];
  if (taken.length) throw new Error(`${app} ist nicht leer: ${taken.join(', ')}`);
  mkdirSync(app, { recursive: true });
  cpSync(join(KIT, 'template'), app, { recursive: true, force: true });
  // Ohne Punkt gespeichert, damit sie im Kit selbst nicht wirken.
  for (const [from, to] of [['_gitignore', '.gitignore'], ['_dockerignore', '.dockerignore'], ['_env.example', '.env.example'], ['_github', '.github']]) {
    cpSync(join(KIT, 'template', from), join(app, to), { recursive: true });
  }
  for (const f of ['_gitignore', '_dockerignore', '_env.example', '_github']) rmSync(join(app, f), { recursive: true });
  // Dependabot aktualisiert nur die Actions des Kits, darum bekommt die App dessen Fassungen.
  const ci = join(app, '.github/workflows/ci.yml');
  const pins = actionPins(readFileSync(join(KIT, '.github/workflows/ci.yml'), 'utf8'));
  writeFileSync(ci, readFileSync(ci, 'utf8').replace(ACTION, (line, name) => (pins.has(name) ? `uses: ${name}@${pins.get(name)}` : line)));
  for (const file of walk(app)) {
    if (!/\.(rs|toml|js|mjs|json|html|css|md|yml|webmanifest|example)$|Dockerfile$/.test(file)) continue;
    const text = readFileSync(file, 'utf8');
    const next = text.replaceAll('kit-template', slug).replaceAll('Kit-Vorlage', title);
    if (next !== text) writeFileSync(file, next);
  }
  // Jede App bekommt ihr eigenes Zeichen aus denselben Formen.
  writeIcons(app, title);
  const page = join(app, 'web/index.html');
  writeFileSync(page, readFileSync(page, 'utf8').replace(/(<a class="logo" href="#\/">)<svg[\s\S]*?<\/svg>/, (_, link) => link + logoSvg(title)));
  console.log(`${title} angelegt in ${app}, Kit ${sync(app)}.
Als Nächstes dort „cargo test“ ausführen und Cargo.lock mit einchecken, die CI braucht sie.`);
} catch (err) { console.error(err.message); process.exit(1); }
