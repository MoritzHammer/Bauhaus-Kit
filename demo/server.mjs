#!/usr/bin/env node
// Zeigt die Bausteine im Browser: node demo/server.mjs, dann http://127.0.0.1:4180
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BOOKS, FRIEND, WISHES, YEAR_FILMS } from './shelf-data.js';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const KIT = fileURLToPath(new URL('../web/', import.meta.url));
const PORT = Number(process.env.PORT || 4180);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
// Dieselbe Richtlinie wie in rust/src/server.rs, damit Verstöße hier auffallen.
const CSP = "default-src 'self'; img-src 'self' data: blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'";

// Antworten wie von rust/src/account.rs.
const API = {
  '/api/me': { username: 'erika', display_name: 'Erika Beispiel', auth_mode: 'authelia', is_admin: true, version: '1.2.3', logout_url: null, setup: 'fertig', tour: true },
  '/api/admin/backups': [
    { name: 'nachts-2026-12-27-033000120.sqlite', bytes: 2_500_000, created_at: '2026-12-27T02:30:00Z' },
    { name: 'vor-update-2026-12-01-101500000-schema-0003.sqlite', bytes: 2_400_000, created_at: '2026-12-01T09:15:00Z' },
  ],
  '/api/admin/jobs': { time: '03:30', jobs: [
    { name: 'Datenbank sichern', success_at: '2026-12-27T03:30:00', failed: false },
    { name: 'Papierkorb leeren', success_at: '2026-12-26T03:30:00', failed: true },
  ] },
  '/api/legal': { missing: ['LEGAL_ADDRESS', 'LEGAL_LOG_DAYS'] },
  '/api/trash': [
    { kind: 'werk', label: 'Werk', id: 7, title: 'Viertes Werk', deleted_at: '2026-12-20T10:00:00Z', purge_at: '2027-01-19T10:00:00Z' },
    { kind: 'werk', label: 'Werk', id: 8, title: 'Fünftes Werk', deleted_at: '2026-12-19T10:00:00Z', purge_at: '2027-01-18T10:00:00Z' },
  ],
  '/api/import/preview': { counts: { new: 2, duplicate: 1, error: 1 }, rows: [
    { row: 3, status: 'error', title: 'Zeile 3', detail: 'Der Titel fehlt.' },
    { row: 1, status: 'duplicate', title: 'Erstes Werk', detail: '1999' },
    { row: 2, status: 'new', title: 'Sechstes Werk', detail: '2001' },
    { row: 4, status: 'new', title: 'Siebtes Werk', detail: '2002' },
  ] },
  '/api/keys': { scopes: [{ key: 'lesen', label: 'Werke lesen' }, { key: 'eintragen', label: 'Werke anlegen' }], keys: [{ id: 3, name: 'Kurzbefehl am iPhone', scopes: ['Werke anlegen'], created_at: 1798300000, last_used_at: 1798360000 }] },
  '/api/notify': {
    push_key: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
    devices: [{ id: 'handy', name: 'iPhone, Safari', created_at: 1798300000 }],
    kinds: [{ key: 'neu', label: 'Neue Werke', on: true }, { key: 'frist', label: 'Fristen', on: false }],
    quiet_from: '22:00', quiet_to: '07:00', ntfy: { server: 'https://ntfy.sh', topic: null, has_token: false },
  },
  '/api/notify/test': { sent: 1, failed: 0, held: false },
  '/api/me/progress': {},
  '/api/merken': {},
  '/api/import': { added: 2, counts: { new: 2, duplicate: 1, error: 1 } },
};

// Öffentliche Seite wie von rust/src/share.rs.
API['/api/shares/vorschau'] = BOOKS;
API['/ext/regal/beispiel/vorschlag'] = {};
API['/api/shares'] = [{ id: 1, what: 'tag/2', path: '/ext/regal/beispiel', created_at: 1798300000, tips: true, partner: null }];
// Dieselben Seiten wie am echten Server: gemischt, im Vergleich und als Wunschliste.
const pages = (host) => ({
  beispiel: BOOKS, filme: YEAR_FILMS, uli: FRIEND, wunsch: WISHES,
  jahr: { ...BOOKS, partner: { url: `http://${host}/ext/regal/filme`, mode: 'eins' } },
  freund: { ...BOOKS, partner: { url: `http://${host}/ext/regal/uli`, mode: 'vergleich' } },
});
API['/ext/regal/wunsch/geschenke'] = { reserved: ['4'], token: 'geheim' };
API['/api/shares/tipps'] = [{ id: 7, title: 'Der Vorleser', name: 'Uli', message: 'Habe ich an einem Abend gelesen.', created_at: 1798300000 }];
const SHARE = (await readFile(new URL('../rust/src/share.html', import.meta.url), 'utf8')).replaceAll('{{title}}', 'Gelesen 2026').replace('{{text}}', '64 Bücher');
const LEGAL = '<footer class="wrap legal-links"><a href="/ext/impressum">Impressum</a><a href="/ext/datenschutz">Datenschutz</a></footer>';
const HEADERS = { 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache' };

createServer(async (req, res) => {
  try {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    const [, shelf, rest] = path.match(/^\/ext\/regal\/([\w-]+)(\/daten|\/einbetten)?$/) ?? [];
    if (rest === '/daten') { res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(pages(req.headers.host)[shelf] ?? BOOKS)); return; }
    if (shelf) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...HEADERS }).end(SHARE.replaceAll('{{script}}', rest ? 'shelf-embed' : 'shelf-page').replace('{{legal}}', rest ? '' : LEGAL)); return; }
    if (API[path]) { res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(API[path])); return; }
    const [root, rel] = path.startsWith(`${sep}kit${sep}`) ? [KIT, path.slice(5)] : [HERE, path === sep ? 'index.html' : path];
    const body = await readFile(join(root, rel));
    res.writeHead(200, { 'Content-Type': `${TYPES[extname(rel)] || 'application/octet-stream'}; charset=utf-8`, ...HEADERS });
    res.end(body);
  } catch {
    res.writeHead(404).end('Nicht gefunden.');
  }
}).listen(PORT, '127.0.0.1', () => console.log(`http://127.0.0.1:${PORT}`));
