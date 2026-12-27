// Zeigt die Bausteine des Kits mit erfundenen Inhalten. Wird nicht in Apps kopiert.
import { mountUserPill } from '/kit/js/account.js';
import { initBackground } from '/kit/js/backgrounds.js';
import { $, html, render } from '/kit/js/dom.js';
import { moreView, setMoreDot } from '/kit/js/more.js';
import { mountReader } from '/kit/js/reader.js';
import { startRouter } from '/kit/js/router.js';
import { appearanceBlocks, backupsBlock, bindSwitch, sessionBlock, settingsRoutes, versionBlock, versionValue } from '/kit/js/settings.js';
import { initSidebar } from '/kit/js/sidebar.js';
import { mountTabs } from '/kit/js/tabs.js';
import { initTheme } from '/kit/js/theme.js';
import { toast } from '/kit/js/ui.js';

const CHAPTERS = [
  '<h2>Anfang</h2><p>Das ist ein <a href="#">Beispieltext</a> mit einem Zitat.</p><blockquote>Weniger ist mehr.</blockquote><script>parent.document.title = "ausgebrochen"</script>',
  '<h2>Mitte</h2><p>Zweites Kapitel.</p>',
  '',
];

function startView({ root }) {
  render(root, html`
    <div class="page-head"><h1 class="section-title">Bausteine</h1><button type="button" class="btn btn--accent">+ Eintrag</button></div>
    <div class="stack stack--loose">
      <div class="poster-grid">${['Erstes Werk', 'Zweites Werk', 'Drittes Werk'].map((t) => html`
        <article class="poster-card"><div class="poster"><div class="poster-empty">${t}</div></div><h2 class="poster-title"><a href="#/werk">${t}</a></h2><span class="meta-label">2026</span></article>`)}</div>
      <div class="stack">${['Zahlen', 'Verlauf', 'Gerät'].map((t) => html`
        <section class="panel"><h2 class="panel-title">${t}</h2><p class="hint">Hinweis zum Abschnitt.</p><span class="badge badge--done">Erledigt</span></section>`)}</div>
    </div>`);
}

// Ein großes Objekt in Teilen
function detailView({ root, query }) {
  render(root, html`<div class="page-head"><h1 class="section-title">Erstes Werk</h1></div><div data-tabs></div>`);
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
      sessionBlock(),
    ],
  },
  darstellung: { blocks: appearanceBlocks({ sidebar: true }) },
  tools: {
    value: () => '12 Einträge',
    blocks: [
      { id: 'sec-export', title: 'Export', hint: 'Alle Einträge als Datei.', render: (host) => render(host, html`<button type="button" class="btn">Herunterladen</button>`) },
      { id: 'sec-papierkorb', title: 'Papierkorb', hint: 'Gelöschtes zurückholen.', fold: true, render: text('Der Papierkorb ist leer.') },
      { id: 'sec-aufraeumen', title: 'Namen aufräumen', hint: 'Doppelte Schreibweisen zusammenlegen.', fold: true, render: text('Alles aufgeräumt.') },
    ],
  },
  hilfe: { value: versionValue, blocks: [{ id: 'sec-start', title: 'Erste Schritte', render: text('Mit „+ Eintrag“ legst du los.') }, versionBlock()] },
  verwaltung: { blocks: [backupsBlock()] },
});

function readerView({ root, signal, onLeave }) {
  mountReader({
    root, signal, onLeave, title: 'Beispielbuch', backHref: '#/', chapters: ['Anfang', 'Mitte', 'Leer'],
    load: async (i) => CHAPTERS[i],
    onChapter: (i) => { document.documentElement.dataset.chapter = i; },
  });
}

initTheme();
initBackground();
initSidebar();
mountUserPill();
setMoreDot(true);
startRouter({
  appName: 'Bauhaus-Kit',
  routes: [
    { path: '/', tab: 'start', title: 'Bausteine', view: startView },
    { path: '/werk', tab: 'start', title: 'Erstes Werk', view: detailView },
    { path: '/lesen', tab: 'lesen', title: 'Reader', view: readerView },
    { path: '/statistik', tab: 'statistik', title: 'Statistik', view: ({ root }) => render(root, html`<h1 class="section-title">Statistik</h1>`) },
    { path: '/mehr', tab: 'mehr', title: 'Mehr', view: moreView({ groups: () => [
      { label: 'Auswerten', items: [{ label: 'Statistik', href: '#/statistik' }] },
      { label: 'Verwalten', items: [{ label: 'Vorschläge', count: 2, onClick: () => toast('Vorschläge geöffnet.') }] },
    ] }) },
    ...settings,
  ],
});
