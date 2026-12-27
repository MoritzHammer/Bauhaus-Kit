import { mountUserPill } from '/kit/js/account.js';
import { initBackground } from '/kit/js/backgrounds.js';
import { api } from '/kit/js/api.js';
import { $ } from '/kit/js/dom.js';
import { moreView } from '/kit/js/more.js';
import { initOutbox } from '/kit/js/outbox.js';
import { startRouter } from '/kit/js/router.js';
import { listSource, openSearch, pageSource, searchView } from '/kit/js/search.js';
import { initSetup } from '/kit/js/setup.js';
import { initShell } from '/kit/js/shell.js';
import { initShortcuts } from '/kit/js/shortcuts.js';
import { entriesView, openEntry } from './entries.js';
import { setupSteps, tourSteps } from './guide.js';
import { settings } from './settings.js';

initShell();
initBackground();
mountUserPill();

const pages = [
  { path: '/', tab: 'start', title: 'Einträge', view: entriesView },
  // Weitere Ziele, die nicht in die untere Leiste passen, kommen als groups dazu.
  { path: '/mehr', tab: 'mehr', title: 'Mehr', view: moreView() },
  ...settings,
];
const entries = listSource({
  title: 'Einträge',
  load: (opts) => api.get('/api/entries', opts),
  item: (e) => ({ label: e.title, href: `#/?eintrag=${e.id}` }),
});
const search = { path: '/suche', tab: 'suche', title: 'Suche', view: searchView({ sources: [entries, pageSource(pages)] }) };

const router = startRouter({ appName: 'Kit-Vorlage', routes: [search, ...pages] });
const add = () => openEntry({ onSaved: () => router.reload() });
$('#btn-add').addEventListener('click', add);
initShortcuts([
  { keys: '/', label: 'Suche', run: openSearch, sel: '.nav-tab[data-tab="suche"]' },
  { keys: 'n', label: 'Neuer Eintrag', run: add, sel: '#btn-add' },
  { keys: 'g e', label: 'Einträge', run: () => { location.hash = '#/'; }, sel: '.nav-tab[data-tab="start"]' },
]);
initOutbox();
initSetup({ steps: setupSteps({ onSaved: () => router.reload() }), tour: tourSteps });
