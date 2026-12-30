#!/usr/bin/env node
// Erkennungszeichen einer App: vier Formen, aus dem Namen berechnet. Schreibt web/icons und liefert das Zeichen für die Kopfzeile.
// new-app.mjs ruft es auf. Von Hand: node tools/mark.mjs ../movies "Filme" (überschreibt web/icons).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { shapes } from '../web/js/shapes.js';

const HEX = { red: '#C42222', yellow: '#F2B705', blue: '#144DB3', ink: '#111111', paper: '#F5F2EC' };
const TILE = /translate\((\d+) (\d+)\)"><(path|circle) class="shape--(\w+)"(?: d="([^"]+)")?/g;

/** Kacheln mit 24 Einheiten Kantenlänge: { x, y, color, d } oder ohne d für einen Kreis. */
export const tiles = (name) => [...String(shapes(name)).matchAll(TILE)].map(([, x, y, , color, d]) => ({ x: Number(x), y: Number(y), color, d }));

const draw = (list, paint) => list.map((t) => {
  const at = `transform="translate(${t.x} ${t.y})"`;
  return t.d ? `<path ${at} ${paint(t.color)} d="${t.d}"/>` : `<circle ${at} ${paint(t.color)} cx="12" cy="12" r="12"/>`;
}).join('');

/** Für die Kopfzeile, folgt Tag und Nacht. */
export const logoSvg = (name) => `<svg viewBox="0 0 48 48" aria-hidden="true">${draw(tiles(name), (c) => (c === 'ink' ? 'fill="currentColor"' : `class="mark-${c}"`))}</svg>`;

export const iconSvg = (name) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="${HEX.paper}"/><g transform="translate(112 112) scale(6)">${draw(tiles(name), (c) => `fill="${HEX[c]}"`)}</g></svg>\n`;

/** Liegt der Punkt (0 bis 24) in der Form? Viertelkreise haben ihre Ecke dort, wo der Pfad beginnt. */
function inside({ d }, x, y) {
  if (!d) return (x - 12) ** 2 + (y - 12) ** 2 <= 144;
  if (!d.includes('A')) return true;
  const [, cx, cy] = /^M(\d+) (\d+)/.exec(d).map(Number);
  return (x - cx) ** 2 + (y - cy) ** 2 <= 576;
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

export function iconPng(name, size) {
  const list = tiles(name);
  const rows = Buffer.alloc((size * 3 + 1) * size);
  const at = (px, py) => {
    const [x, y] = [px, py].map((p) => ((p / size) * 512 - 112) / 6);
    const tile = list.find((t) => x >= t.x && x < t.x + 24 && y >= t.y && y < t.y + 24);
    return rgb(HEX[tile && inside(tile, x - tile.x, y - tile.y) ? tile.color : 'paper']);
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const sum = [0, 0, 0];
    for (let s = 0; s < 16; s++) at(x + ((s % 4) + 0.5) / 4, y + (Math.floor(s / 4) + 0.5) / 4).forEach((v, i) => { sum[i] += v; });
    sum.forEach((v, i) => { rows[y * (size * 3 + 1) + 1 + x * 3 + i] = Math.round(v / 16); });
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const [len, crc] = [Buffer.alloc(4), Buffer.alloc(4)];
    len.writeUInt32BE(data.length);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

export function writeIcons(app, name) {
  const dir = join(app, 'web/icons');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'icon.svg'), iconSvg(name));
  for (const size of [180, 192, 512]) writeFileSync(join(dir, `icon-${size}.png`), iconPng(name, size));
}

if (process.argv[1]?.endsWith('mark.mjs')) {
  const [dir, name] = process.argv.slice(2);
  if (!dir || !name) { console.error('Aufruf: node tools/mark.mjs <App-Ordner> "<Titel>"'); process.exit(1); }
  writeIcons(resolve(dir), name);
  console.log(`Zeichen für „${name}“ in web/icons. Für die Kopfzeile, in .logo:\n${logoSvg(name)}`);
}
