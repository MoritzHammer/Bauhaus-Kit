// Einrichtung und Tour. Nur Inhalt, den Ablauf gibt das Kit vor.
import { api } from '/kit/js/api.js';
import { $, html, render } from '/kit/js/dom.js';
import { syncThemeButtons, themeSwitch } from '/kit/js/theme.js';

export const setupSteps = ({ onSaved }) => [
  {
    title: 'Willkommen',
    render: (host) => {
      render(host, html`<div class="stack"><p class="body-copy">In einer Minute ist alles bereit. Wähle zuerst, wie die App aussehen soll.</p>${themeSwitch()}</div>`);
      syncThemeButtons();
    },
  },
  {
    title: 'Dein erster Eintrag',
    render: (host) => render(host, html`<div class="field"><label for="setup-title">Titel</label><input class="input" id="setup-title" maxlength="200" autocomplete="off"></div>`),
    save: async (host) => {
      const title = $('#setup-title', host).value.trim();
      if (!title) return;
      await api.post('/api/entries', { title });
      await onSaved();
    },
  },
];

export const tourSteps = [
  { route: '#/', sel: '#btn-add', title: 'Hinzufügen', text: 'Hier legst du etwas an. Ohne Verbindung wird es gespeichert und später gesendet.' },
  { route: '#/', sel: '#main .list, #main .state-box', title: 'Deine Einträge', text: 'Tippe auf einen Eintrag, um ihn zu ändern. Langer Druck oder Rechtsklick zeigt weitere Aktionen.' },
  { route: '#/', sel: '.nav-tab[data-tab="suche"]', title: 'Suche', text: 'Findet Einträge, Seiten und Einstellungen.', only: 'desktop' },
  { route: '#/', sel: '.bottom-nav [data-tab="mehr"]', title: 'Mehr', text: 'Darstellung, Konto und Einstellungen.', only: 'phone' },
  { route: '#/settings/werkzeuge', sel: '#sec-papierkorb', title: 'Papierkorb', text: 'Gelöschtes bleibt 30 Tage und lässt sich so lange zurückholen.' },
];
