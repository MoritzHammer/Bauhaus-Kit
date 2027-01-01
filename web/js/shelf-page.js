// Öffentliche Seite eines geteilten Regals, ohne Anmeldung. Das HTML liefert der Server (share.rs), die Daten liegen unter
// derselben Adresse mit /daten am Ende. Aufbau der Daten: siehe mountShelf.
import { api } from './api.js';
import { $, html, render } from './dom.js';
import { emptyState } from './shapes.js';
import { mountShelf } from './shelf.js';
import { mountTips } from './shelf-tips.js';

const root = $('#view-root');

async function start() {
  let data;
  try {
    data = await api.get(`${location.pathname.replace(/\/$/, '')}/daten`);
  } catch (err) {
    const gone = err.status === 404;
    render(root, html`<h1 class="visually-hidden">Regal</h1>${emptyState({ title: gone ? 'Dieses Regal gibt es nicht mehr' : 'Das Regal lädt nicht', text: gone ? 'Der Link wurde zurückgezogen oder ist abgelaufen.' : err.message })}`);
    return;
  }
  if (!data.items.length) {
    render(root, html`<h1 class="section-title">${data.title}</h1>${emptyState({ title: 'Noch leer', text: 'Hier steht bald etwas.' })}`);
    return;
  }
  const base = location.pathname.replace(/\/$/, '');
  render(root, html`<div class="stack stack--loose"><div data-shelf></div><div data-tips></div></div>`);
  // Die Reihenfolge steht in der Adresse, so verschickt der Besitzer sie mit.
  mountShelf($('[data-shelf]', root), data, {
    sort: new URLSearchParams(location.search).get('ordnung') ?? '',
    onSort: (sort) => history.replaceState(null, '', sort ? `${base}?ordnung=${sort}` : base),
  });
  if (data.tips) mountTips($('[data-tips]', root), data, `${base}/vorschlag`);
}
start();
