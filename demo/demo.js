// Zeigt die Bausteine des Kits mit erfundenen Inhalten. Wird nicht in Apps kopiert.
import { initBackground, renderBackgroundPicker } from '/kit/js/backgrounds.js';
import { $, html, render } from '/kit/js/dom.js';
import { mountReader } from '/kit/js/reader.js';
import { startRouter } from '/kit/js/router.js';
import { initSidebar, setSidebar } from '/kit/js/sidebar.js';
import { initTheme, syncThemeButtons } from '/kit/js/theme.js';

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
        <article class="poster-card"><div class="poster"><div class="poster-empty">${t}</div></div><h2 class="poster-title">${t}</h2><span class="meta-label">2026</span></article>`)}</div>
      <div class="stack">${['Zahlen', 'Verlauf', 'Gerät'].map((t) => html`
        <section class="panel"><h2 class="panel-title">${t}</h2><p class="hint">Hinweis zum Abschnitt.</p><span class="badge badge--done">Erledigt</span></section>`)}</div>
    </div>`);
}

function lookView({ root }) {
  render(root, html`
    <div class="page-head"><h1 class="section-title">Darstellung</h1></div>
    <div class="stack">
      <section class="panel stack"><h2 class="panel-title">Modus</h2>
        <div class="seg-group" role="group" aria-label="Modus">
          <button type="button" data-theme="day">Tag</button><button type="button" data-theme="night">Nacht</button>
          <button type="button" data-theme="system">System</button><button type="button" data-theme="bunt">Bunt</button>
        </div>
      </section>
      <section class="panel stack"><h2 class="panel-title">Hintergrund</h2><div data-background></div></section>
      <section class="panel stack only-desktop"><h2 class="panel-title">Seitenleiste</h2>
        <div class="row"><button type="button" class="btn" data-side="left">Links</button><button type="button" class="btn" data-side="right">Rechts</button></div>
      </section>
    </div>`);
  syncThemeButtons();
  renderBackgroundPicker($('[data-background]', root));
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-side]');
    if (btn) setSidebar({ side: btn.dataset.side });
  });
}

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
startRouter({
  appName: 'Bauhaus-Kit',
  routes: [
    { path: '/', tab: 'start', title: 'Bausteine', view: startView },
    { path: '/darstellung', tab: 'darstellung', title: 'Darstellung', view: lookView },
    { path: '/lesen', tab: 'lesen', title: 'Reader', view: readerView },
  ],
});
