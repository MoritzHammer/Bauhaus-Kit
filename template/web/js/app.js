import { initBackground } from '/kit/js/backgrounds.js';
import { $ } from '/kit/js/dom.js';
import { startRouter } from '/kit/js/router.js';
import { initShell } from '/kit/js/shell.js';
import { entriesView, openEntry } from './entries.js';
import { moreView } from './more.js';

initShell();
initBackground();
const router = startRouter({
  appName: 'Kit-Vorlage',
  routes: [
    { path: '/', tab: 'start', title: 'Einträge', view: entriesView },
    { path: '/mehr', tab: 'mehr', title: 'Mehr', view: moreView },
  ],
});
$('#btn-add').addEventListener('click', () => openEntry({ onSaved: () => router.reload() }));
