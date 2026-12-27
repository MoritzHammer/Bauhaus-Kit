#!/usr/bin/env node
// Zeigt die Bausteine im Browser: node demo/server.mjs, dann http://127.0.0.1:4180
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const KIT = fileURLToPath(new URL('../web/', import.meta.url));
const PORT = Number(process.env.PORT || 4180);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
// Dieselbe Richtlinie wie in rust/src/server.rs, damit Verstöße hier auffallen.
const CSP = "default-src 'self'; img-src 'self' data: blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'";

// Antworten wie von rust/src/account.rs.
const API = {
  '/api/me': { username: 'erika', display_name: 'Erika Beispiel', auth_mode: 'authelia', is_admin: true, version: '1.2.3', logout_url: null },
  '/api/admin/backups': [{ name: 'vor-update-2026-12-01-101500000-schema-0003.sqlite', bytes: 2_400_000 }],
};

createServer(async (req, res) => {
  try {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (API[path]) { res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(API[path])); return; }
    const [root, rel] = path.startsWith(`${sep}kit${sep}`) ? [KIT, path.slice(5)] : [HERE, path === sep ? 'index.html' : path];
    const body = await readFile(join(root, rel));
    res.writeHead(200, { 'Content-Type': `${TYPES[extname(rel)] || 'application/octet-stream'}; charset=utf-8`, 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache' });
    res.end(body);
  } catch {
    res.writeHead(404).end('Nicht gefunden.');
  }
}).listen(PORT, '127.0.0.1', () => console.log(`http://127.0.0.1:${PORT}`));
