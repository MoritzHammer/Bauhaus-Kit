// Zeigt die Bausteine des Kits mit erfundenen Inhalten. Wird nicht in Apps kopiert.
import { mountUserPill } from '/kit/js/account.js';
import { initBackground } from '/kit/js/backgrounds.js';
import { barList, columnChart, kpis, yearHeatmap } from '/kit/js/charts.js';
import { $, html, render } from '/kit/js/dom.js';
import { keysBlock } from '/kit/js/keys.js';
import { legalBlock } from '/kit/js/legal.js';
import { initLock, lockBlock } from '/kit/js/lock.js';
import { moreView, setMoreDot } from '/kit/js/more.js';
import { initNotify, notifyPage } from '/kit/js/notify.js';
import { initOutbox, sendOrKeep } from '/kit/js/outbox.js';
import { mountReader } from '/kit/js/reader.js';
import { startRouter } from '/kit/js/router.js';
import { emptyState, posterShapes } from '/kit/js/shapes.js';
import { mountShelf } from '/kit/js/shelf.js';
import { listSource, openSearch, pageSource, searchView } from '/kit/js/search.js';
import { appearanceBlocks, backupsBlock, bindSwitch, deleteAccountBlock, jobsBlock, sessionBlock, settingsRoutes, versionBlock, versionValue } from '/kit/js/settings.js';
import { initSetup, setupBlock } from '/kit/js/setup.js';
import { initSearchTap } from '/kit/js/shell.js';
import { sharesView } from '/kit/js/shares.js';
import { initShortcuts, shortcutsBlock } from '/kit/js/shortcuts.js';
import { initSidebar } from '/kit/js/sidebar.js';
import { mountTabs } from '/kit/js/tabs.js';
import { initTheme } from '/kit/js/theme.js';
import { hapticsBlock, onLongPress, openActions } from '/kit/js/touch.js';
import { exportBlock, importBlock } from '/kit/js/transfer.js';
import { trashBlock } from '/kit/js/trash.js';
import { toast } from '/kit/js/ui.js';
import { BOOKS, FILMS } from './shelf-data.js';

const CHAPTERS = [
  '<h2>Anfang</h2><p>Das ist ein <a href="#">Beispieltext</a> mit einem Zitat.</p><blockquote>Weniger ist mehr.</blockquote><script>parent.document.title = "ausgebrochen"</script>',
  '<h2>Mitte</h2><p>Zweites Kapitel.</p>',
  '',
];

function startView({ root, signal }) {
  render(root, html`
    <div class="page-head"><h1 class="section-title">Bausteine</h1><button type="button" class="btn btn--accent">+ Eintrag</button></div>
    <div class="stack stack--loose">
      <div class="poster-grid">${['Erstes Werk', 'Zweites Werk', 'Drittes Werk'].map((t) => html`
        <article class="poster-card pressable"><div class="poster">${posterShapes(t)}</div><h2 class="poster-title"><a href="#/werk">${t}</a></h2><span class="meta-label">2026</span></article>`)}</div>
      <div class="stack">${['Zahlen', 'Verlauf', 'Gerät'].map((t) => html`
        <section class="panel"><h2 class="panel-title">${t}</h2><p class="hint">Hinweis zum Abschnitt.</p><span class="badge badge--done">Erledigt</span></section>`)}</div>
    </div>`);
  onLongPress(root, (el) => {
    const title = $('.poster-title', el).textContent;
    openActions({ title, items: [
      { label: 'Vormerken', run: async () => { await sendOrKeep('POST', '/api/merken', { title }, { label: title }); } },
      { label: 'Ausblenden', danger: true, run: () => el.remove() },
    ] });
  }, { signal });
}

// Ein großes Objekt in Teilen
function detailView({ root, query }) {
  render(root, html`<div class="page-head"><h1 class="section-title">Erstes Werk</h1></div>
    <div class="split"><div data-tabs></div><aside class="stack" aria-label="Ergänzendes">${emptyState({ title: 'Noch keine Notizen', text: 'Halte fest, was dir auffällt.', action: html`<a class="btn btn--quiet" href="#/">Alle Werke</a>` })}</aside></div>`);
  mountTabs($('[data-tabs]', root), {
    label: 'Teile des Werks', query,
    tabs: [['ueberblick', 'Überblick'], ['verlauf', 'Verlauf'], ['notizen', 'Notizen'], ['verwaltung', 'Verwaltung']]
      .map(([key, label]) => ({ key, label, render: (host) => render(host, html`<p class="body-copy">Inhalt von ${label}.</p>`) })),
  });
}

const text = (value) => (host) => render(host, html`<p class="body-copy">${value}</p>`);
const settings = settingsRoutes({
  konto: {
    value: (me) => me.display_name,
    blocks: [
      { id: 'sec-profil', title: 'Profil', hint: 'Gilt sofort auf allen Geräten.', render: (host) => {
        render(host, html`<label class="checkbox-row"><input type="checkbox"><span>Profil öffentlich</span></label>
          <label class="checkbox-row"><input type="checkbox"><span>Schalter mit Fehler</span></label>`);
        const [good, bad] = host.querySelectorAll('input');
        bindSwitch(good, async () => {});
        bindSwitch(bad, async () => { throw new Error('Nicht gespeichert.'); });
      } },
      lockBlock(), keysBlock(), sessionBlock(), deleteAccountBlock(),
    ],
  },
  darstellung: { blocks: [...appearanceBlocks({ sidebar: true }), hapticsBlock()] },
  tools: {
    value: () => '12 Einträge',
    blocks: [
      importBlock({ hint: 'CSV-Datei mit der Spalte Titel.' }),
      exportBlock({ files: [{ label: 'CSV für Excel', href: '/api/export.csv' }] }),
      trashBlock(),
      { id: 'sec-aufraeumen', title: 'Namen aufräumen', hint: 'Doppelte Schreibweisen zusammenlegen.', fold: true, render: text('Alles aufgeräumt.') },
    ],
  },
  more: [notifyPage()],
  hilfe: { value: versionValue, blocks: [{ id: 'sec-start', title: 'Erste Schritte', render: text('Mit „+ Eintrag“ legst du los.') }, setupBlock(), shortcutsBlock(), legalBlock(), versionBlock()] },
  verwaltung: { blocks: [backupsBlock(), jobsBlock()] },
});

function readerView({ root, signal, onLeave }) {
  mountReader({
    root, signal, onLeave, title: 'Beispielbuch', backHref: '#/', chapters: ['Anfang', 'Mitte', 'Leer'],
    load: async (i) => CHAPTERS[i],
    onChapter: (i) => { document.documentElement.dataset.chapter = i; },
  });
}

const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const DAYS = Object.fromEntries(Array.from({ length: 90 }, (_, i) => [new Date(Date.UTC(2026, 0, 1 + ((i * 37) % 365))).toISOString().slice(0, 10), 1 + (i % 4)]));

function statsView({ root }) {
  render(root, html`
    <div class="page-head"><h1 class="section-title">Statistik</h1></div>
    <div class="stack stack--loose">
      ${kpis([{ label: 'Werke', value: 1234 }, { label: 'Im Schnitt', value: 3.8, unit: '★' }, { label: 'Zeit', value: 96, unit: 'Std.' }])}
      <div class="charts-grid">
        ${columnChart({ title: 'Werke pro Monat', data: MONTHS.map((label, i) => ({ label, value: (i * 7) % 12 })) })}
        ${barList({ title: 'Häufigste Themen', unit: 'Werke', data: [{ label: 'Architektur', value: 41, href: '#/werk' }, { label: 'Typografie', value: 18 }, { label: 'Möbel', value: 7 }] })}
        ${columnChart({ title: 'Seiten pro Jahr', data: Array.from({ length: 30 }, (_, i) => ({ label: String(1997 + i), value: 900 + ((i * 531) % 4000) })) })}
        ${columnChart({ title: 'Noch leer', data: MONTHS.map((label) => ({ label, value: 0 })) })}
      </div>
      ${yearHeatmap({ title: 'Tage 2026', year: 2026, days: DAYS, unit: 'Werke' })}
    </div>`);
}

const pages = [
  { path: '/', tab: 'start', title: 'Bausteine', view: startView },
  { path: '/werk', tab: () => 'start', title: 'Erstes Werk', view: detailView },
  { path: '/lesen', tab: 'lesen', title: 'Reader', view: readerView },
  { path: '/statistik', tab: 'statistik', title: 'Statistik', view: statsView },
  { path: '/regal', tab: () => 'start', title: 'Regal mit Büchern', view: ({ root, signal }) => { mountShelf(root, BOOKS, { signal }); } },
  { path: '/regal/filme', tab: () => 'start', title: 'Regal mit Filmen', view: ({ root, signal }) => { mountShelf(root, FILMS, { signal, linkLabel: 'Zum Film' }); } },
  { path: '/teilen', tab: () => 'start', title: 'Regale teilen', view: sharesView({ back: { href: '#/mehr', label: 'Mehr' }, groups: async () => [
    { label: 'Gelesen', items: [{ what: 'jahr/2026', label: '2026', count: BOOKS.items.length }, { what: 'jahr/2025', label: '2025', count: 31 }] },
    { label: 'Tags', items: Array.from({ length: 9 }, (_, i) => ({ what: `tag/${i}`, label: `Tag ${i + 1}`, count: i + 1 })) },
    { label: 'Leer', items: [] },
  ] }) },
  { path: '/mehr', tab: 'mehr', title: 'Mehr', view: moreView({ groups: () => [
    { label: 'Auswerten', items: [{ label: 'Statistik', href: '#/statistik' }, { label: 'Regale teilen', href: '#/teilen' }, { label: 'Regal mit Büchern', href: '#/regal' }, { label: 'Regal mit Filmen', href: '#/regal/filme' }] },
    { label: 'Verwalten', items: [{ label: 'Vorschläge', count: 2, onClick: () => toast('Vorschläge geöffnet.') }] },
  ] }) },
  ...settings,
];
const works = listSource({
  title: 'Werke',
  load: async () => ['Straße nach Süden', 'Amélie', ...Array.from({ length: 12 }, (_, i) => `Werk ${i + 1}`)],
  item: (label) => ({ label, sub: '2026', href: '#/werk' }),
});
const remote = { title: 'Vom Server', find: async (q) => { if (q.includes('kaputt')) throw new Error('Der Dienst antwortet nicht.'); return []; } };

initTheme();
initLock();
initSearchTap();
initBackground();
initSidebar();
mountUserPill();
setMoreDot(true);
startRouter({
  appName: 'Bauhaus-Kit',
  routes: [{ path: '/suche', tab: 'suche', title: 'Suche', view: searchView({ sources: [works, pageSource(pages), remote] }) }, ...pages],
});
initShortcuts([
  { keys: '/', label: 'Suche', run: openSearch, sel: '.nav-tab[data-tab="suche"]' },
  { keys: 'g s', label: 'Statistik', run: () => { location.hash = '#/statistik'; }, sel: '.nav-tab[data-tab="statistik"]' },
]);
initOutbox();
initNotify();
initSetup({
  steps: [
    { title: 'Willkommen', render: text('In einer Minute ist alles bereit.') },
    { title: 'Name', render: (host) => render(host, html`<div class="field"><label for="setup-name">Wie heißt deine Sammlung?</label><input class="input" id="setup-name"></div>`),
      save: async (host) => { if (!$('#setup-name', host).value) throw new Error('Der Name fehlt.'); } },
    { title: 'Bereit', render: text('Mehr brauchst du nicht.') },
  ],
  tour: [
    { route: '#/', sel: '.poster-card', title: 'Werke', text: 'Langer Druck zeigt Aktionen.' },
    { route: '#/', sel: '.gibt-es-nicht', title: 'Fehlt', text: 'Dieser Schritt entfällt.' },
    { route: '#/statistik', sel: '.kpis, .chart', title: 'Statistik', text: 'Alles auf einen Blick.' },
    { route: '#/statistik', sel: '.bottom-nav [data-tab="mehr"]', title: 'Mehr', text: 'Alles Weitere.', only: 'phone' },
  ],
});
