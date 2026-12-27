import { mountUserPill } from '/kit/js/account.js';
import { initBackground } from '/kit/js/backgrounds.js';
import { $ } from '/kit/js/dom.js';
import { moreView } from '/kit/js/more.js';
import { startRouter } from '/kit/js/router.js';
import { initShell } from '/kit/js/shell.js';
import { entriesView, openEntry } from './entries.js';
import { settings } from './settings.js';

initShell();
initBackground();
mountUserPill();
const router = startRouter({
  appName: 'Kit-Vorlage',
  routes: [
    { path: '/', tab: 'start', title: 'Einträge', view: entriesView },
    // Weitere Ziele, die nicht in die untere Leiste passen, kommen als groups dazu.
    { path: '/mehr', tab: 'mehr', title: 'Mehr', view: moreView() },
    ...settings,
  ],
});
$('#btn-add').addEventListener('click', () => openEntry({ onSaved: () => router.reload() }));
