import { expect, test } from '@playwright/test';
import { designProblems, designTests } from '../../kit/design.mjs';
import { legalTests } from '../../kit/legal.mjs';
import { startTests } from '../../kit/start.mjs';

const TRICKY = '<img src=x onerror=alert(1)> Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft';

// Vor allen anderen: Hier ist der Nutzer noch neu.
test('Einrichtung legt den ersten Eintrag an und kommt danach nicht wieder', async ({ page }) => {
  await page.goto('/');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Weiter' }).click();
  await dialog.getByLabel('Titel').fill('Aus der Einrichtung');
  expect(await designProblems(page)).toEqual([]);
  await dialog.getByRole('button', { name: 'Fertig', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('.list-row')).toHaveText([/Aus der Einrichtung/]);
  await page.reload();
  await page.locator('.list-row').click({ button: 'right' });
  await dialog.getByRole('button', { name: 'Löschen' }).click();
  await expect(page.getByText('Noch keine Einträge')).toBeVisible();
  await page.goto('/#/settings/hilfe');
  await page.getByRole('button', { name: 'Tour starten' }).click();
  for (const title of ['Hinzufügen', 'Deine Einträge', 'Suche', 'Papierkorb']) {
    await expect(dialog.getByRole('heading')).toHaveText(title);
    await dialog.getByRole('button', { name: /Weiter|Fertig/ }).click();
  }
  await expect(page).toHaveURL(/hilfe$/);
});

test('Eintrag anlegen, bewerten, löschen und zurückholen', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '+ Eintrag' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Titel').fill(TRICKY);
  await dialog.locator('[data-star="4"]').click();
  await dialog.locator('[data-star="4"]').click();
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  const row = page.locator('.list-row').first();
  await expect(row).toContainText(TRICKY);
  await expect(row).toContainText('3,5 ★');

  await row.click();
  await dialog.getByRole('button', { name: 'Löschen' }).click();
  await expect(page.getByText('Noch keine Einträge')).toBeVisible();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.locator('.list-row')).toHaveCount(1);
});

test('Dialog hält den Fokus und gibt ihn zurück', async ({ page }) => {
  await page.goto('/');
  const add = page.getByRole('button', { name: '+ Eintrag' });
  await add.click();
  await expect(page.getByLabel('Titel')).toBeFocused();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement.closest('.modal-dialog'))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(add).toBeFocused();
});

test('Dialog hält die Designregeln auf dem kleinen Handy ein', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await page.getByRole('button', { name: '+ Eintrag' }).click();
  const box = await page.getByRole('dialog').boundingBox();
  expect(box.x >= 0 && box.x + box.width <= 320).toBe(true);
  expect(await designProblems(page)).toEqual([]);
});

test('Späte Antwort überschreibt die neue Ansicht nicht', async ({ page }) => {
  let release;
  const wait = new Promise((r) => { release = r; });
  await page.route('**/api/entries', async (route) => { await wait; await route.continue().catch(() => {}); });
  await page.goto('/#/');
  await page.goto('/#/mehr');
  await expect(page.getByRole('heading', { name: 'Mehr', level: 1 })).toBeVisible();
  release();
  await page.waitForTimeout(300);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mehr');
});

test('Abbruch mitten in der Antwort bleibt ein Abbruch und wird kein leeres Ergebnis', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const { api } = await import('/kit/js/api.js');
    const stop = new AbortController();
    // Die Antwort hat begonnen, ihr Inhalt kommt aber nie an.
    window.fetch = async (url, { signal }) => Object.assign(new Response(null, { headers: { 'content-type': 'application/json' } }), {
      json: () => new Promise((_, reject) => { signal.addEventListener('abort', () => reject(signal.reason)); }),
    });
    const answer = api.get('/api/entries', { signal: stop.signal }).then((data) => `Ergebnis ${data}`, (err) => err.name);
    setTimeout(() => stop.abort(), 50);
    return answer;
  });
  expect(result).toBe('AbortError');
});

test('Fehler steht auf der Seite und lässt sich wiederholen', async ({ page }) => {
  await page.route('**/api/entries', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"Kaputt."}' }));
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('Kaputt.');
  await page.unroute('**/api/entries');
  await page.getByRole('button', { name: 'Erneut versuchen' }).click();
  await expect(page.locator('.list-row')).toHaveCount(1);
});

test('Abgelaufene Sitzung zeigt das Banner', async ({ page }) => {
  await page.route('**/api/entries', (r) => r.fulfill({ status: 401, contentType: 'application/json', body: '{}' }));
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Neu anmelden' })).toBeVisible();
});

test('Darstellung bleibt nach dem Neuladen, System folgt dem Gerät', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/#/mehr');
  const night = () => page.evaluate(() => document.documentElement.classList.contains('is-night'));
  await page.getByRole('button', { name: 'Nacht' }).click();
  await page.reload();
  expect(await night()).toBe(true);
  await expect(page.getByRole('button', { name: 'Nacht' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'System' }).click();
  expect(await night()).toBe(false);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(night).toBe(true);
});

test('Offline: Seite und erlaubte Daten bleiben lesbar', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.reload();
  await expect(page.locator('.list-row')).toHaveCount(1);
  await expect.poll(() => page.evaluate(async () => !!(await (await caches.open('kit-data')).match('/api/entries')))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.list-row')).toHaveCount(1);
  await expect(page.getByText('Offline. Du siehst gespeicherte Daten.')).toBeVisible();
});

test('Offline eingetragen: wartet sichtbar und wird genau einmal gesendet', async ({ page, context }) => {
  await page.goto('/');
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.reload();
  await expect(page.locator('.list-row')).toHaveCount(1);
  await context.setOffline(true);
  await page.getByRole('button', { name: '+ Eintrag' }).click();
  await page.getByLabel('Titel').fill('Unterwegs notiert');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.locator('.list-row').first()).toHaveText(/Unterwegs notiert\s*Wartet/);
  await expect(page.getByText('1 Änderung wartet auf den Server.')).toBeVisible();
  const [item] = await page.evaluate(() => JSON.parse(localStorage.getItem('mh_outbox')));
  await context.setOffline(false);
  await expect(page.getByText('Wartet', { exact: true })).toHaveCount(0);
  await expect(page.locator('.list-row').first()).toContainText('Unterwegs notiert');
  // Die Antwort ging verloren und derselbe Auftrag kommt noch einmal: kein zweiter Eintrag.
  await page.evaluate((i) => localStorage.setItem('mh_outbox', JSON.stringify([i])), item);
  await page.reload();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('mh_outbox'))).toBe(null);
  await page.reload();
  await expect(page.locator('.list-row')).toHaveCount(2);
  await page.locator('.list-row').first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Löschen' }).click();
  await expect(page.locator('.list-row')).toHaveCount(1);
});

test('Zugangsschlüssel aus der Oberfläche geht am echten Server', async ({ page, request }) => {
  await page.goto('/#/settings/konto?sec=sec-schluessel');
  await page.getByRole('button', { name: 'Schlüssel anlegen' }).click();
  await page.getByLabel('Wofür?').fill('Uhr');
  await page.getByRole('dialog').getByRole('button', { name: 'Anlegen' }).click();
  const headers = { Authorization: `Bearer ${await page.getByLabel('Schlüssel', { exact: true }).inputValue()}` };
  expect((await request.get('/ext/entries', { headers })).status()).toBe(200);
  expect((await request.post('/ext/entries', { headers, data: { title: 'x' } })).status()).toBe(403);
  expect((await request.get('/ext/entries')).status()).toBe(401);
});

test('Skripte und Styles tragen die Version, damit kein Proxy alte zur neuen Seite liefert', async ({ page }) => {
  const plain = [];
  page.on('request', (r) => { if (/\.(js|css)$/.test(new URL(r.url()).pathname) && !/\?v=[0-9a-f]{16}$/.test(r.url())) plain.push(r.url()); });
  await page.goto('/');
  await expect(page.locator('#main h1')).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  expect(plain).toEqual([]);
});

test('Nutzerwechsel leert gespeicherte Daten', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.reload();
  const cached = () => page.evaluate(async () => (await (await caches.open('kit-data')).keys()).map((r) => new URL(r.url).pathname));
  await expect.poll(cached).toContain('/api/entries');
  await page.evaluate(async () => (await caches.open('kit-data')).put('/__kit_owner', new Response('999')));
  await page.evaluate(() => fetch('/api/gibt-es-nicht'));
  await expect.poll(cached).toEqual(['/__kit_owner']);
});

test('Export, Import, Papierkorb und Sicherung am echten Server', async ({ page }) => {
  await page.goto('/#/settings/werkzeuge');
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'CSV für Excel' }).click()]);
  expect(file.suggestedFilename()).toMatch(/^eintraege-\d{4}-\d\d-\d\d\.csv$/);
  const pick = (name, text) => page.locator('#sec-import input[type="file"]').setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });
  const dialog = page.getByRole('dialog');
  // Der eigene Export kommt vollständig als „schon da“ zurück.
  await page.locator('#sec-import input[type="file"]').setInputFiles(await file.path());
  await expect(dialog).toContainText('0 neu, 1 schon da, 0 mit Fehler');
  await dialog.getByRole('button', { name: 'Abbrechen' }).click();
  await pick('neu.csv', 'Titel;Sterne\nZug nach Norden;4,5\n;3\nZu viel;9\n');
  await expect(dialog).toContainText('1 neu, 0 schon da, 2 mit Fehler');
  await dialog.getByRole('button', { name: '1 übernehmen' }).click();
  await expect(page.getByText('1 übernommen.')).toBeVisible();

  await page.goto('/#/suche?q=norden');
  await page.locator('[data-hits] a').click();
  await expect(dialog.getByLabel('Titel')).toHaveValue('Zug nach Norden');
  await dialog.getByRole('button', { name: 'Löschen' }).click();
  await expect(page.locator('.list-row')).toHaveCount(1);
  await page.goto('/#/settings/werkzeuge?sec=sec-papierkorb');
  await page.getByRole('button', { name: 'Zug nach Norden endgültig löschen' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(page.getByText('Zug nach Norden')).toHaveCount(0);
  // Der Rest stammt aus den Tests davor.
  await page.getByRole('button', { name: 'Papierkorb leeren' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Papierkorb leeren' }).click();
  await expect(page.getByText('Der Papierkorb ist leer.')).toBeVisible();
});

test('Einstellungen: alle Pflichtseiten, Version und Sicherungen kommen vom Server', async ({ page }) => {
  await page.goto('/#/settings/verwaltung');
  await expect(page.locator('.settings-row .list-row-title')).toHaveText(['Konto', 'Darstellung', 'Werkzeuge', 'Hilfe', 'Verwaltung']);
  await expect(page.getByText('Noch keine Sicherung.')).toBeVisible();
  await expect(page.locator('#sec-aufgaben')).toContainText('Ausgeschaltet.');
  await page.getByRole('button', { name: 'Jetzt ausführen' }).click();
  await expect(page.locator('#sec-aufgaben')).toContainText('Zuletzt erledigt');
  await page.getByRole('button', { name: 'Jetzt sichern' }).click();
  await expect(page.locator('#sec-sicherungen .list-row')).toHaveCount(2);
  await expect(page.locator('[data-value="hilfe"]')).toHaveText(/^Version \d/);
});

const VIEWS = ['#/', '#/suche', '#/suche?q=e', '#/mehr', '#/settings', '#/settings/konto', '#/settings/darstellung', '#/settings/werkzeuge', '#/settings/hilfe', '#/settings/verwaltung', '#/gibt-es-nicht'];
designTests(test, expect, [...VIEWS, 'ext/impressum', 'ext/datenschutz']);

legalTests(test, expect, { views: VIEWS });

startTests(test, expect, { ready: (page) => page.locator('.list-row, #view-root .panel-title') });
