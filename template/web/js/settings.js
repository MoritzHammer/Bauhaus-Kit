// Inhalt der Einstellungen. Aufbau und Reihenfolge gibt das Kit vor, siehe kit/RULES.md.
import { nameOf } from '/kit/js/account.js';
import { html, render } from '/kit/js/dom.js';
import { keysBlock } from '/kit/js/keys.js';
import { legalBlock } from '/kit/js/legal.js';
import { lockBlock } from '/kit/js/lock.js';
import { appearanceBlocks, backupsBlock, deleteAccountBlock, jobsBlock, sessionBlock, settingsRoutes, versionBlock, versionValue } from '/kit/js/settings.js';
import { setupBlock } from '/kit/js/setup.js';
import { shortcutsBlock } from '/kit/js/shortcuts.js';
import { hapticsBlock } from '/kit/js/touch.js';
import { exportBlock, importBlock } from '/kit/js/transfer.js';
import { trashBlock } from '/kit/js/trash.js';

const firstSteps = {
  id: 'sec-erste-schritte', title: 'Erste Schritte',
  render: (host) => render(host, html`<p class="body-copy">Mit „+ Eintrag“ legst du etwas an. Tippe auf einen Eintrag, um ihn zu ändern oder zu löschen.</p>`),
};

export const settings = settingsRoutes({
  konto: { value: nameOf, blocks: [lockBlock(), keysBlock(), sessionBlock(), deleteAccountBlock()] },
  darstellung: { blocks: [...appearanceBlocks(), hapticsBlock()] },
  tools: {
    blocks: [
      importBlock({ hint: 'CSV-Datei mit der Spalte Titel, auf Wunsch auch Sterne. Du siehst vorher, was ankommt.' }),
      exportBlock({ files: [{ label: 'CSV für Excel', href: '/api/export.csv' }, { label: 'JSON', href: '/api/export.json' }] }),
      trashBlock(),
    ],
  },
  hilfe: { value: versionValue, blocks: [firstSteps, setupBlock(), shortcutsBlock(), legalBlock(), versionBlock()] },
  verwaltung: { blocks: [backupsBlock(), jobsBlock()] },
});
