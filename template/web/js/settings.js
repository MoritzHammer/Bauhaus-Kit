// Inhalt der Einstellungen. Aufbau und Reihenfolge gibt das Kit vor, siehe kit/RULES.md.
import { nameOf } from '/kit/js/account.js';
import { html, render } from '/kit/js/dom.js';
import { appearanceBlocks, backupsBlock, jobsBlock, sessionBlock, settingsRoutes, versionBlock, versionValue } from '/kit/js/settings.js';
import { shortcutsBlock } from '/kit/js/shortcuts.js';
import { exportBlock, importBlock } from '/kit/js/transfer.js';
import { trashBlock } from '/kit/js/trash.js';

const firstSteps = {
  id: 'sec-erste-schritte', title: 'Erste Schritte',
  render: (host) => render(host, html`<p class="body-copy">Mit „+ Eintrag“ legst du etwas an. Tippe auf einen Eintrag, um ihn zu ändern oder zu löschen.</p>`),
};

export const settings = settingsRoutes({
  konto: { value: nameOf, blocks: [sessionBlock()] },
  darstellung: { blocks: appearanceBlocks() },
  tools: {
    blocks: [
      importBlock({ hint: 'CSV-Datei mit der Spalte Titel, auf Wunsch auch Sterne. Du siehst vorher, was ankommt.' }),
      exportBlock({ files: [{ label: 'CSV für Excel', href: '/api/export.csv' }, { label: 'JSON', href: '/api/export.json' }] }),
      trashBlock(),
    ],
  },
  hilfe: { value: versionValue, blocks: [firstSteps, shortcutsBlock(), versionBlock()] },
  verwaltung: { blocks: [backupsBlock(), jobsBlock()] },
});
