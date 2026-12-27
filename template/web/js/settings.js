// Inhalt der Einstellungen. Aufbau und Reihenfolge gibt das Kit vor, siehe kit/RULES.md.
import { nameOf } from '/kit/js/account.js';
import { html, render } from '/kit/js/dom.js';
import { appearanceBlocks, backupsBlock, sessionBlock, settingsRoutes, versionBlock, versionValue } from '/kit/js/settings.js';

const exportBlock = {
  id: 'sec-export', title: 'Export', hint: 'Alle Einträge als JSON-Datei.',
  render: (host) => render(host, html`<a class="btn" href="/api/entries" download="eintraege.json">Herunterladen</a>`),
};

const firstSteps = {
  id: 'sec-erste-schritte', title: 'Erste Schritte',
  render: (host) => render(host, html`<p class="body-copy">Mit „+ Eintrag“ legst du etwas an. Tippe auf einen Eintrag, um ihn zu ändern oder zu löschen.</p>`),
};

export const settings = settingsRoutes({
  konto: { value: nameOf, blocks: [sessionBlock()] },
  darstellung: { blocks: appearanceBlocks() },
  tools: { blocks: [exportBlock] },
  hilfe: { value: versionValue, blocks: [firstSteps, versionBlock()] },
  verwaltung: { blocks: [backupsBlock()] },
});
