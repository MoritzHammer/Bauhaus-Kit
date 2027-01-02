import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { checkFacts, checkLegal, checkSiteLegal, foreignHosts, personalTables, reviewHint, storedKeys } from './legal.mjs';

const from = (path) => new URL(path, import.meta.url);
const kit = JSON.parse(readFileSync(from('../rust/src/legal-kit.json'), 'utf8'));

/** Kopie der Vorlage, in der change(app) etwas kaputt macht. */
function problems(change = () => {}) {
  const app = mkdtempSync(join(tmpdir(), 'recht-'));
  cpSync(from('../template'), app, { recursive: true });
  change({
    write: (p, text) => { mkdirSync(join(app, p, '..'), { recursive: true }); writeFileSync(join(app, p), text); },
    remove: (p) => rmSync(join(app, p)),
    facts: (edit) => { const p = join(app, 'src/legal.json'); const f = JSON.parse(readFileSync(p, 'utf8')); edit(f); writeFileSync(p, JSON.stringify(f)); },
  });
  return checkLegal(app);
}
const one = (change, re) => { const got = problems(change); assert.equal(got.length, 1, got.join('\n')); assert.match(got[0], re); };
const SERVICE = { name: 'TMDB', hosts: ['tmdb.org'], who: 'TMDB Inc.', where: 'USA', from: 'server', why: 'Filmdaten', gets: 'Suchbegriff' };

test('Vorlage besteht', () => assert.deepEqual(problems(), []));

test('Fehlende Angaben fallen auf', () => {
  one((a) => a.remove('src/legal.json'), /legal\.json fehlt/);
  one((a) => a.write('src/legal.json', '{'), /kein gültiges JSON/);
  one((a) => a.write('migrations/0002_x.sql', 'CREATE TABLE notizen (id INTEGER, user_id INTEGER NOT NULL);'), /Tabelle notizen/);
  one((a) => a.facts((f) => f.data[0].tables.push('weg')), /Tabelle weg gibt es nicht/);
  one((a) => a.write('src/x.rs', 'const A: &str = "https://api.tmdb.org/3";'), /src\/x\.rs:1 {2}api\.tmdb\.org/);
  one((a) => a.write('web/js/x.js', "const KEY = 'neu';\nlocalStorage.setItem(KEY, '1');"), /speichert „neu“/);
  one((a) => a.write('web/js/x.js', "document.cookie = 'a=1';"), /setzt ein Cookie/);
  one((a) => a.write('src/x.rs', 'headers.insert(SET_COOKIE, v);'), /setzt ein Cookie/);
  one((a) => { a.write('web/gast.html', '<html lang="de" data-guest><body></body></html>'); a.facts((f) => { f.public = true; }); }, /gast\.html: Seite ohne Anmeldung/);
  one((a) => a.write('tests/e2e/app.spec.mjs', ''), /legalTests/);
  one((a) => a.write('src/main.rs', 'fn main() {}'), /liefert niemand aus/);
  const shares = problems((a) => a.write('src/x.rs', 'let s = Shares::new(kit, f);'));
  assert.equal(shares.length, 2);
  assert.match(shares.join(), /„public“ ist false.*„shares“ fehlt/);
});

test('Was beschrieben oder harmlos ist, geht durch', () => {
  assert.deepEqual(problems((a) => {
    a.write('src/x.rs', '// https://kommentar.de\nconst A: &str = "https://api.tmdb.org/3";\n#[cfg(test)]\nmod tests {\n const B: &str = "https://nur-im-test.de";\n}');
    a.write('src/x/tests.rs', 'const B: &str = "https://nur-im-test.de";');
    a.write('web/js/x.js', "html`<a href=\"https://wikipedia.org\">x</a>`;\nsessionStorage.setItem('app.tab', '1');");
    a.facts((f) => { f.services.push(SERVICE); f.storage.push({ key: 'app.*', why: 'Offener Reiter' }); });
  }), []);
});

test('Tracker und fremde Schriften lassen sich nicht erklären', () => {
  one((a) => a.write('web/js/x.js', "load('https://www.googletagmanager.com/gtag.js');"), /braucht eine Einwilligung/);
  const facts = (over) => checkFacts({ public: true, data: [{ what: 'Filme', why: 'Tagebuch', basis: 'vertrag', keep: 'Immer' }], rights: { export: 'Werkzeuge', delete: 'Konto' }, services: [{ ...SERVICE, ...over }] });
  assert.deepEqual(facts({}), []);
  assert.match(facts({ hosts: ['fonts.googleapis.com'] }).join(), /Einwilligung/);
  assert.match(facts({ from: 'browser' }).join(), /reason/);
  assert.match(facts({ who: 'TODO' }).join(), /who/);
});

test('Migrationen: umbenannt, gelöscht, ergänzt', () => {
  const { all, personal } = personalTables([
    'CREATE TABLE users (id INTEGER); CREATE TABLE IF NOT EXISTS "a" (id INTEGER, user_id INTEGER); CREATE TABLE b (x TEXT); CREATE TABLE c (owner INTEGER REFERENCES users(id) ON DELETE CASCADE);',
    '-- CREATE TABLE nie (user_id INTEGER);\nCREATE TABLE a_neu (id INTEGER, user_id INTEGER) STRICT; DROP TABLE a; ALTER TABLE a_neu RENAME TO a; ALTER TABLE b ADD COLUMN user_id INTEGER; DROP TABLE IF EXISTS c;',
  ]);
  assert.deepEqual([...all].sort(), ['a', 'b', 'users']);
  assert.deepEqual(personal.sort(), ['a', 'b']);
});

test('Adressen und Namen im Code', () => {
  assert.deepEqual(foreignHosts('rs', '"http://192.168.1.5:80" "http://www.w3.org/2000/svg" "https://example.org" "https://x/y"'), []);
  assert.deepEqual(foreignHosts('js', "img.src = 'https://Bilder.de/x'"), [{ host: 'bilder.de', line: 1 }]);
  assert.deepEqual(storedKeys("localStorage.setItem('a.b', 1); sessionStorage.setItem(`reihe.${x}`, 1); indexedDB.open(DB, 1); const DB = 'hoeren'; localStorage.setItem(name(x), 1)"), ['a.b', 'reihe.', 'hoeren']);
});

test('Jeder Name, den das Kit selbst speichert, steht in legal-kit.json', () => {
  const known = (key) => kit.storage.some((s) => (s.key.endsWith('*') ? key.startsWith(s.key.slice(0, -1)) : s.key === key));
  const names = readdirSync(from('../web/js/')).flatMap((f) => [...readFileSync(from(`../web/js/${f}`), 'utf8').matchAll(/['"`]((?:mh_\w|kit-(?:shell|data))[\w-]*)/g)].map((m) => m[1]));
  assert.ok(names.length > 10);
  assert.deepEqual([...new Set(names)].filter((n) => !known(n)), []);
});

test('Rechtslage: Hinweis nach einem Jahr', () => {
  assert.equal(reviewHint(new Date('2027-12-01'), { reviewed: '2027-01-02' }), '');
  assert.match(reviewHint(new Date('2028-02-01'), { reviewed: '2027-01-02' }), /2027-01-02/);
});

test('Hugo-Seite: beide Seiten ausgefüllt, nichts Fremdes eingebettet', () => {
  const site = mkdtempSync(join(tmpdir(), 'hugo-'));
  cpSync(from('../hugo/example'), site, { recursive: true });
  assert.deepEqual(checkSiteLegal(site), []);
  writeFileSync(join(site, 'content/film.de.md'), '---\ntitle: x\n---\n{{< youtube abc >}}\n');
  writeFileSync(join(site, 'content/impressum.de.md'), '---\ntitle: Impressum\n---\nMax Mustermann\n');
  for (const l of ['de', 'en']) rmSync(join(site, `content/datenschutz.${l}.md`));
  const got = checkSiteLegal(site);
  assert.equal(got.length, 3, got.join('\n'));
});
