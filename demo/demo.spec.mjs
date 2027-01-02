import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { designProblems, designTests } from '../tools/design.mjs';

const has = (page, name) => page.evaluate((c) => document.documentElement.classList.contains(c), name);
const layer = (page) => page.evaluate(() => getComputedStyle(document.body, '::before').backgroundImage);
const frameBody = (page) => page.frameLocator('.reader-frame').locator('body');

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => {
    window.csp = [];
    document.addEventListener('securitypolicyviolation', (e) => window.csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
});

test('Bunt liegt über Tag und Nacht, bleibt nach dem Neuladen und endet mit Tag', async ({ page }) => {
  await page.goto('/#/settings/darstellung');
  const main = page.locator('#main');
  await main.getByRole('button', { name: 'Nacht' }).click();
  await main.getByRole('button', { name: 'Bunt' }).click();
  await page.reload();
  expect([await has(page, 'is-night'), await has(page, 'is-bunt')]).toEqual([true, true]);
  await expect(main.getByRole('button', { name: 'Bunt' })).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByRole('button', { name: 'Nacht' })).toHaveAttribute('aria-pressed', 'false');
  await main.getByRole('button', { name: 'Tag' }).click();
  expect([await has(page, 'is-night'), await has(page, 'is-bunt')]).toEqual([false, false]);
});

test('Hintergrund: Muster wirkt sofort, folgt der Darstellung und bleibt nach dem Neuladen', async ({ page }) => {
  await page.goto('/#/settings/darstellung');
  await page.getByRole('button', { name: 'Alle 24 anzeigen' }).click();
  await page.getByRole('button', { name: 'Katzen' }).click();
  const day = await layer(page);
  expect(day).toContain('data:image/svg+xml');
  // Das gewählte Muster scheint nicht in die Vorschau der anderen Stile durch.
  expect(await page.locator('[data-bg-preview="schlicht"]').evaluate((el) => getComputedStyle(el).backgroundImage)).not.toContain('url(');
  await page.locator('#main').getByRole('button', { name: 'Nacht' }).click();
  expect(await layer(page)).not.toBe(day);
  const size = page.getByLabel('Mustergröße');
  await size.focus();
  await size.press('ArrowRight');
  await page.reload();
  expect(await layer(page)).toContain('data:image/svg+xml');
  await expect(size).toHaveValue('110');
  await page.getByRole('button', { name: 'Schlicht' }).click();
  expect(await layer(page)).toBe('none');
  await expect(size).toBeHidden();
  expect(await page.evaluate(() => window.csp)).toEqual([]);
});

test('Untere Leiste: Fünf Ziele passen auf 320 px und bleiben groß genug', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  const { widths, over } = await page.evaluate(() => {
    const nav = document.querySelector('.bottom-nav');
    const [first] = nav.children;
    nav.replaceChildren(...['Sammlung', 'Tagebuch', 'Suche', 'Statistik', 'Mehr'].map((text) => Object.assign(first.cloneNode(true), { textContent: text })));
    return { widths: [...nav.children].map((a) => a.getBoundingClientRect().width), over: nav.scrollWidth - nav.clientWidth };
  });
  expect(Math.min(...widths)).toBeGreaterThanOrEqual(44);
  expect(over).toBe(0);
});

test('Unbrauchbare gespeicherte Werte stören nicht', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('mh_background', '{"style":"gibt-es-nicht","intensity":"viel"}');
    localStorage.setItem('mh_sidebar', 'kaputt');
    localStorage.setItem('mh_reader_fs', 'riesig');
  });
  await page.goto('/#/lesen');
  await expect(frameBody(page)).toHaveCSS('font-size', '18px');
  expect(await page.evaluate(() => document.documentElement.dataset.bg)).toBe('schlicht');
});

test('Seitenleiste: Schalter, Seite und Platz für den Inhalt', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/#/settings/darstellung');
  const bar = page.locator('.app-sidebar');
  const overlap = async () => {
    const [a, b] = [await bar.boundingBox(), await page.locator('#main').boundingBox()];
    return a.x < b.x + b.width && b.x < a.x + a.width;
  };
  await expect(bar).toBeVisible();
  expect(await overlap()).toBe(false);
  await page.getByRole('button', { name: 'Links' }).click();
  expect((await bar.boundingBox()).x).toBe(0);
  expect(await overlap()).toBe(false);
  await page.getByRole('button', { name: 'Seitenleiste ausblenden' }).click();
  await page.reload();
  await expect(bar).toBeHidden();
  await expect(page.getByRole('button', { name: 'Seitenleiste einblenden' })).toHaveAttribute('aria-expanded', 'false');
});

test('Kopfzeile: Name bleibt einzeilig, Logo und Seitentitel stehen auf einer Linie', async ({ page }) => {
  await page.goto('/');
  for (const width of [961, 1024, 1180, 1440, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    const [name, title] = [await page.locator('.wordmark').boundingBox(), await page.locator('#main h1').boundingBox()];
    expect(name.height, `${width} px`).toBeLessThan(44);
    expect(Math.abs(name.x - title.x), `${width} px`).toBeLessThanOrEqual(1);
  }
});

test('Prüfung findet einen umbrochenen und einen abgeschnittenen Namen', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('/');
  const found = async (css) => {
    await page.locator('.wordmark').evaluate((el, vars) => Object.assign(el.style, vars), css);
    return (await designProblems(page)).filter((p) => p.includes('wordmark'));
  };
  expect(await found({})).toEqual([]);
  expect(await found({ width: '60px' })).toEqual([expect.stringContaining('Abgeschnitten')]);
  expect(await found({ width: '60px', whiteSpace: 'normal', overflowWrap: 'anywhere' })).toEqual([expect.stringContaining('Bricht um')]);
});

test('Prüfung findet lange Seiten und verdeckte Bilder, ein Raster zählt als ein Element', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.evaluate(async () => {
    const { html, render } = await import('/kit/js/dom.js');
    const box = document.createElement('div');
    render(box, html`<div role="grid" aria-label="Tage">${Array.from({ length: 40 }, (_, i) => html`<button type="button" tabindex="${i ? -1 : 0}" aria-label="Tag ${i}">x</button>`)}</div>`);
    document.querySelector('#view-root').prepend(box);
  });
  expect(await designProblems(page)).toEqual([]);
  await page.evaluate(() => {
    document.querySelector('.poster').style.position = 'relative';
    document.querySelector('.poster').prepend(Object.assign(document.createElement('span'), { className: 'badge', textContent: 'Liest' }));
    document.querySelector('#view-root').style.minHeight = '5200px';
  });
  expect(await designProblems(page)).toEqual([expect.stringContaining('Bildschirme lang'), expect.stringContaining('Verdeckt den Titel')]);
  // Durchsichtiger body: Gemessen wird auf dem Grund von html, nicht auf Weiß.
  await page.evaluate(() => { document.documentElement.style.background = 'var(--ink)'; document.body.style.background = 'transparent'; });
  expect((await designProblems(page)).some((p) => p.startsWith('Kontrast'))).toBe(true);
  await page.evaluate(() => { document.documentElement.style.background = ''; document.body.style.background = ''; });
  // Rechtstexte stehen vollständig auf einer Seite, egal wie lang.
  await page.evaluate(() => document.querySelector('#main').insertAdjacentHTML('beforeend', '<article class="legal"></article>'));
  expect(await designProblems(page)).toEqual([expect.stringContaining('Verdeckt den Titel')]);
});

test('Prüfung findet Icons ohne Größe, Formen dürfen groß sein', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const icons = async (style) => {
    await page.evaluate(async (css) => {
      const { html, render } = await import('/kit/js/dom.js');
      const { shapes } = await import('/kit/js/shapes.js');
      document.querySelector('#probe')?.remove();
      const box = Object.assign(document.createElement('div'), { id: 'probe' });
      render(box, html`<a class="list-row" href="#/"><span class="grow">Filmabend</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></a>${shapes('x', { cols: 1, rows: 1 })}`);
      box.querySelector('.list-row svg').style.cssText = css;
      document.querySelector('#view-root').prepend(box);
    }, style);
    return (await designProblems(page)).filter((p) => p.startsWith('Icon'));
  };
  expect(await icons('')).toEqual([expect.stringContaining('Filmabend')]);
  expect(await icons('flex: none; width: 16px; height: 16px')).toEqual([]);
});

test('Diagramme: keine rote Farbe, gleiche Werte ohne Balken', async ({ page }) => {
  await page.goto('/');
  const got = await page.evaluate(async () => {
    const { barList } = await import('/kit/js/charts.js');
    const { html, render } = await import('/kit/js/dom.js');
    const tracks = (values) => render(document.createElement('div'), barList({ title: 'x', data: values.map((value) => ({ label: 'a', value })) })).querySelectorAll('.bar-track').length;
    let error = '';
    try { barList({ title: 'x', tone: 'red', data: [{ label: 'a', value: 1 }] }); } catch (err) { error = err.message; }
    return [tracks([1, 1, 1]), tracks([2, 1]), tracks([3]), error];
  });
  expect(got).toEqual([0, 2, 1, expect.stringContaining('„red“')]);
});

test('Formen: gleicher Text, gleiches Bild, Nachbarn in verschiedenen Farben', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const { shapes } = await import('/kit/js/shapes.js');
    const { html, render } = await import('/kit/js/dom.js');
    const colors = (seed) => [...render(document.createElement('div'), shapes(seed, { cols: 4, rows: 3 })).querySelectorAll('[class^="shape--"]')].map((el) => el.classList[0]);
    const all = Array.from({ length: 60 }, (_, i) => colors(`Titel ${i}`));
    const clash = all.some((c) => c.some((v, i) => (i % 4 && v === c[i - 1]) || v === c[i - 4]));
    return { same: String(shapes('Heat')) === String(shapes('Heat')), other: new Set(all.map(String)).size, clash, sizes: new Set(all.map((c) => c.length)).size };
  });
  expect(result).toEqual({ same: true, other: 60, clash: false, sizes: 1 });
  await expect(page.locator('.poster-shapes').first()).toHaveText('Erstes Werk');
});

test('Seitenleiste startet bis 1200 px zu und merkt sich die eigene Wahl', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto('/');
  const bar = page.locator('.app-sidebar');
  await expect(bar).toBeHidden();
  await page.getByRole('button', { name: 'Seitenleiste einblenden' }).click();
  await page.reload();
  await expect(bar).toBeVisible();
});

test('Einstellungen am Tablet: Liste und Seite nebeneinander', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto('/#/settings');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Konto');
  const [list, detail] = [await page.locator('.settings-nav').boundingBox(), await page.locator('.settings-detail').boundingBox()];
  expect(list.x + list.width).toBeLessThan(detail.x);
  await expect(page.locator('.settings-back')).toBeHidden();
});

test('Dichte: 36 px mit der Maus, 44 px mit dem Finger', async ({ browser }) => {
  for (const [hasTouch, height] of [[false, 36], [true, 44]]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, hasTouch });
    await page.goto('/');
    expect((await page.getByRole('button', { name: '+ Eintrag' }).boundingBox()).height).toBe(height);
    await page.close();
  }
});

test('Am Handy gibt es keine Seitenleiste', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('.app-sidebar')).toBeHidden();
  await expect(page.locator('[data-sidebar-toggle]')).toBeHidden();
});

test('Reader: blättern, Schrift einstellen, Darstellung wechseln, verlassen', async ({ page }) => {
  await page.goto('/#/lesen');
  const text = frameBody(page);
  await expect(text).toContainText('Beispieltext');
  await expect(text).toHaveCSS('background-color', 'rgb(245, 242, 236)');
  await expect(page.locator('.site-header')).toBeHidden();
  await expect(page.locator('.app-sidebar')).toBeHidden();
  expect(await page.title()).toBe('Reader · Bauhaus-Kit');

  await page.keyboard.press('ArrowRight');
  await expect(text).toContainText('Zweites Kapitel');
  await expect(page.locator('html')).toHaveAttribute('data-chapter', '1');
  await page.getByLabel('Kapitel', { exact: true }).selectOption('2');
  await expect(text).toContainText('Dieses Kapitel ist leer.');
  await expect(page.getByRole('button', { name: 'Weiter' })).toBeDisabled();

  await page.getByRole('button', { name: 'Schrift' }).click();
  await page.getByRole('button', { name: 'Schrift vergrößern' }).click();
  await page.getByRole('button', { name: 'Weit', exact: true }).click();
  await expect(text).toHaveCSS('font-size', '20px');
  await expect(text).toHaveCSS('line-height', '39px');
  await page.keyboard.press('Escape');
  await page.evaluate(() => import('/kit/js/theme.js').then((m) => m.setTheme('night')));
  await expect(text).toHaveCSS('background-color', 'rgb(16, 17, 19)');

  await page.getByRole('link', { name: 'Zurück' }).click();
  await expect(page.locator('.site-header')).toBeVisible();
  expect(await page.evaluate(() => window.csp.filter((v) => !v.startsWith('script-src')))).toEqual([]);
});

const phone = { width: 390, height: 844 };
const desktop = { width: 1280, height: 800 };
const current = (page, nav) => page.locator(`${nav} [aria-current="page"]`);

test('Einstellungen am Handy: Liste oder Unterseite, Zurück führt zur Liste', async ({ page }) => {
  await page.setViewportSize(phone);
  await page.goto('/#/mehr');
  await page.locator('#main').getByRole('link', { name: 'Einstellungen' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Einstellungen');
  const list = page.getByRole('navigation', { name: 'Einstellungen' });
  expect(await list.locator('.list-row-title').allTextContents()).toEqual(['Konto', 'Darstellung', 'Werkzeuge', 'Benachrichtigungen', 'Hilfe', 'Verwaltung']);
  await expect(list).toContainText('Version 1.2.3');
  await expect(current(page, '.settings-nav')).toHaveCount(0);
  await list.getByRole('link', { name: 'Hilfe' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hilfe');
  await expect(page).toHaveTitle('Hilfe · Bauhaus-Kit');
  await expect(list).toBeHidden();
  await expect(current(page, '.bottom-nav')).toContainText('Mehr');
  await page.locator('.settings-back').click();
  await expect(list).toBeVisible();
});

test('Einstellungen am Desktop: Liste neben der Seite, erreichbar über den Namen', async ({ page }) => {
  await page.setViewportSize(desktop);
  await page.goto('/');
  await page.getByRole('link', { name: 'Erika Beispiel' }).click();
  await expect(page).toHaveURL(/#\/settings\/konto$/);
  await page.goto('/#/settings');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Konto');
  await expect(current(page, '.settings-nav')).toContainText('Konto');
  await expect(page.locator('.settings-back')).toBeHidden();
  await expect(page.locator('#sec-abmelden').getByRole('link', { name: 'Abmelden' })).toHaveAttribute('href', /logout\?rd=/);
  // Schmaler gezogen bleibt nur die Liste.
  await page.setViewportSize(phone);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Einstellungen');
});

test('Einstellungen: Wert in der Liste folgt sofort, Seitenleiste nur am Desktop', async ({ page }) => {
  await page.setViewportSize(desktop);
  await page.goto('/#/settings/darstellung');
  const value = page.locator('[data-value="darstellung"]');
  await expect(value).toHaveText('System');
  await page.locator('#main').getByRole('button', { name: 'Nacht' }).click();
  await expect(value).toHaveText('Nacht');
  await page.getByRole('button', { name: 'Seitenleiste ausblenden' }).click();
  await expect(page.getByLabel('Eingeblendet')).not.toBeChecked();
  await page.setViewportSize(phone);
  await expect(page.locator('#sec-seitenleiste')).toBeHidden();
});

test('Werkzeuge laden erst beim Öffnen, ?sec= klappt eins auf', async ({ page }) => {
  await page.goto('/#/settings/werkzeuge?sec=sec-papierkorb');
  await expect(page.getByText('Viertes Werk')).toBeVisible();
  await expect(page.getByText('Alles aufgeräumt.')).toHaveCount(0);
  await page.getByText('Namen aufräumen').click();
  await expect(page.getByText('Alles aufgeräumt.')).toBeVisible();
});

test('Schalter springt bei einem Fehler zurück', async ({ page }) => {
  await page.goto('/#/settings/konto');
  await page.getByText('Profil öffentlich').click();
  await expect(page.getByText('Gespeichert.', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Profil öffentlich')).toBeChecked();
  await page.getByText('Schalter mit Fehler').click();
  await expect(page.getByText('Nicht gespeichert.')).toBeVisible();
  await expect(page.getByLabel('Schalter mit Fehler')).not.toBeChecked();
});

test('Verwaltung sieht nur der Admin', async ({ page }) => {
  await page.route('**/api/me', (r) => r.fulfill({ json: { username: 'max', display_name: null, auth_mode: 'authelia', is_admin: false, version: '1.2.3' } }));
  await page.goto('/#/settings/verwaltung');
  await expect(page).toHaveURL(/#\/settings$/);
  await expect(page.locator('.settings-row').first()).toBeVisible();
  await expect(page.locator('.settings-nav').getByText('Verwaltung')).toHaveCount(0);
  await page.goto('/#/settings/gibt-es-nicht');
  await expect(page).toHaveURL(/#\/settings$/);
});

test('Einstellungen ohne Pflichtseite starten nicht', async ({ page }) => {
  await page.goto('/');
  const message = await page.evaluate(() => import('/kit/js/settings.js').then((m) => {
    const some = { blocks: [{}] };
    try { m.settingsRoutes({ konto: some, darstellung: some, verwaltung: some }); return ''; } catch (err) { return err.message; }
  }));
  expect(message).toContain('„Hilfe“');
});

test('Mehr: Konto oben, Gruppen der App, Abmelden zuletzt, Aktionen und Unterseiten', async ({ page }) => {
  await page.setViewportSize(phone);
  await page.goto('/#/mehr');
  const rows = page.locator('#main .list-row');
  await expect(rows.first()).toContainText('Erika Beispiel');
  await expect(rows.last()).toHaveText('Abmelden');
  await page.getByRole('button', { name: 'Vorschläge' }).click();
  await expect(page.getByText('Vorschläge geöffnet.')).toBeVisible();
  await expect(page.locator('.bottom-nav .nav-dot')).toBeVisible();
  // Ziel ohne eigenen Platz in der unteren Leiste: „Mehr“ bleibt markiert.
  await page.locator('#main').getByRole('link', { name: 'Statistik' }).click();
  await expect(current(page, '.bottom-nav')).toContainText('Mehr');
  // Ohne Server bleiben Darstellung und Einstellungen da.
  await page.route('**/api/me', (r) => r.abort());
  await page.goto('/?neu#/mehr');
  await expect(rows).toHaveCount(7);
});

test('Hauptziel aus einer Funktion wird markiert', async ({ page }) => {
  await page.goto('/#/werk');
  await expect(page.locator('.nav-tab[aria-current="page"]')).toHaveText('Bausteine');
});

test('Inhalts-Tabs: Adresse, Pfeiltasten und Neuladen', async ({ page }) => {
  await page.goto('/#/werk');
  await page.getByRole('tab', { name: 'Verlauf' }).click();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Notizen' })).toBeFocused();
  await expect(page).toHaveURL(/\?teil=notizen$/);
  await page.reload();
  await expect(page.getByRole('tabpanel')).toHaveText('Inhalt von Notizen.');
});

test('Abmelden: Adresse aus LOGOUT_URL, Domain oder eigenem Host', async ({ page }) => {
  await page.goto('/');
  const got = await page.evaluate(async () => {
    const { logoutUrl } = await import('/kit/js/account.js');
    const at = (host) => ({ protocol: 'https:', hostname: host, origin: `https://${host}` });
    return [logoutUrl({ logout_url: 'https://login.example/aus?x=1' }, at('a.example.org')), logoutUrl({}, at('filme.example.org')), logoutUrl({}, at('192.168.1.5'))];
  });
  expect(got).toEqual(['https://login.example/aus?x=1&rd=https%3A%2F%2Fa.example.org%2F', 'https://auth.example.org/logout?rd=https%3A%2F%2Ffilme.example.org%2F', '/authelia/logout?rd=https%3A%2F%2F192.168.1.5%2F']);
});

test('render: maskiert Werte, behält false in aria-Attributen und setzt data-vars als CSS-Variablen', async ({ page }) => {
  await page.goto('/');
  const got = await page.evaluate(async () => {
    const { html, render } = await import('/kit/js/dom.js');
    const el = render(document.createElement('div'), html`<b aria-pressed="${false}" title="${'"><i>'}" data-vars="--value:${40}%;--tone:var(--red)">${false}${null}${'<i>'}</b>`);
    const b = el.firstElementChild;
    return [b.getAttribute('aria-pressed'), b.title, b.textContent, b.style.getPropertyValue('--value'), b.style.getPropertyValue('--tone'), b.hasAttribute('data-vars')];
  });
  expect(got).toEqual(['false', '"><i>', '<i>', '40%', 'var(--red)', false]);
  expect(await page.evaluate(() => window.csp.filter((v) => !v.startsWith('script-src')))).toEqual([]);
});

test('Papierkorb: zurückholen, endgültig löschen nur nach Rückfrage, Fehler bleibt sichtbar', async ({ page }) => {
  const sent = [];
  let left = [{ kind: 'werk', label: 'Werk', id: 7, title: 'Viertes <b>Werk</b>', deleted_at: '2026-12-20T10:00:00Z', purge_at: '2027-01-19T10:00:00Z' }];
  await page.route('**/api/trash**', (r) => {
    const req = r.request();
    if (req.method() === 'GET') return r.fulfill({ json: left });
    sent.push(`${req.method()} ${new URL(req.url()).pathname}`);
    if (sent.length === 1) return r.fulfill({ status: 409, json: { message: 'Gibt es schon wieder.' } });
    left = [];
    return r.fulfill({ status: 204 });
  });
  await page.goto('/#/settings/werkzeuge?sec=sec-papierkorb');
  const box = page.locator('#sec-papierkorb');
  await expect(box).toContainText('Viertes <b>Werk</b>');
  await expect(box).toContainText('19. Januar');
  await box.getByRole('button', { name: 'zurückholen' }).click();
  await expect(page.getByText('Gibt es schon wieder.')).toBeVisible();
  await box.getByRole('button', { name: 'endgültig löschen' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Abbrechen' }).click();
  expect(sent).toEqual(['POST /api/trash/werk/7/restore']);
  await box.getByRole('button', { name: 'endgültig löschen' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(box).toContainText('Der Papierkorb ist leer.');
  expect(sent[1]).toBe('DELETE /api/trash/werk/7');
});

test('Import: Vorschau zuerst, dann übernehmen, Dubletten nur auf Wunsch', async ({ page }) => {
  const sent = [];
  page.on('request', (r) => { if (r.url().includes('/api/import')) sent.push(new URL(r.url()).pathname + new URL(r.url()).search); });
  await page.goto('/#/settings/werkzeuge');
  const pick = () => page.locator('#sec-import input[type="file"]').setInputFiles({ name: 'werke.csv', mimeType: 'text/csv', buffer: Buffer.from('Titel\nA') });
  await pick();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('2 neu, 1 schon da, 1 mit Fehler');
  await expect(dialog.locator('.list-row').first()).toContainText('Der Titel fehlt.');
  await dialog.getByRole('button', { name: 'Abbrechen' }).click();
  expect(sent).toEqual(['/api/import/preview']);
  await pick();
  await dialog.getByText('Auch übernehmen, was schon da ist').click();
  await dialog.getByRole('button', { name: '3 übernehmen' }).click();
  await expect(page.getByText('2 übernommen.')).toBeVisible();
  expect(sent.at(-1)).toBe('/api/import?duplicates=true');
});

test('Verwaltung: Sicherungen zum Laden, Aufgaben mit Fehler', async ({ page }) => {
  await page.goto('/#/settings/verwaltung');
  await expect(page.getByRole('link', { name: 'nachts-2026-12-27-033000120.sqlite herunterladen' })).toHaveAttribute('href', '/api/admin/backups/nachts-2026-12-27-033000120.sqlite');
  await expect(page.locator('#sec-aufgaben .badge')).toHaveText('Fehler');
  await page.getByRole('button', { name: 'Jetzt sichern' }).click();
  await expect(page.getByText('Gesichert und geprüft.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Jetzt sichern' })).toBeFocused();
});

test('Suche: Akzente, Einstellungen, Adresse, Pfeiltasten und Fehler einer Quelle', async ({ page }) => {
  await page.setViewportSize(desktop);
  await page.goto('/#/suche');
  const input = page.getByRole('searchbox');
  const hits = page.locator('[data-hits] a');
  await expect(input).toBeFocused();
  await input.fill('amelie');
  await expect(hits).toHaveText([/^Amélie/]);
  await input.fill('suden strasse');
  await expect(hits).toHaveText([/^Straße nach Süden/]);
  await input.fill('werk');
  await expect(page.getByText('4 weitere.')).toBeVisible();
  await input.fill('papierk');
  await expect(hits.first()).toContainText('Einstellungen, Werkzeuge');
  await expect(page).toHaveURL(/#\/suche\?q=papierk$/);
  await page.reload();
  await expect(hits).toHaveCount(1);
  await page.keyboard.press('ArrowDown');
  await expect(hits.first()).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(input).toBeFocused();
  await input.fill('kaputt');
  await expect(page.getByRole('alert')).toHaveText('Der Dienst antwortet nicht.');
  await input.fill('xyz');
  await expect(page.getByText('Nichts gefunden zu „xyz“.')).toBeVisible();
  await input.fill('hintergrund');
  await input.press('Enter');
  await expect(page).toHaveURL(/darstellung\?sec=sec-hintergrund$/);
});

test('Suche: Verwaltung finden nur Admins', async ({ page }) => {
  await page.route('**/api/me', (r) => r.fulfill({ json: { username: 'max', auth_mode: 'authelia', is_admin: false } }));
  await page.goto('/#/suche?q=aufgaben');
  await expect(page.getByText('Nichts gefunden')).toBeVisible();
});

test('Zwei schnelle Seitenwechsel bauen die Ansicht nur einmal', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#view-root > *').first()).toBeVisible();
  const built = await page.evaluate(async () => {
    let n = 0;
    new MutationObserver((all) => { n += all.flatMap((m) => [...m.addedNodes]).filter((el) => el.id === 'view-root').length; }).observe(document.querySelector('#view-root').parentNode, { childList: true });
    location.hash = '#/statistik';
    location.hash = '#/suche';
    await new Promise((done) => { setTimeout(done, 300); });
    return n;
  });
  expect(built).toBe(1);
  await expect(page.getByRole('searchbox')).toBeFocused();
});

test('Tastenbefehle: wirken, stören nicht beim Tippen und lassen sich abschalten', async ({ page }) => {
  await page.setViewportSize(desktop);
  await page.goto('/');
  await expect(page.locator('.nav-tab[data-tab="suche"]')).toHaveAttribute('title', 'Suche (/)');
  await page.keyboard.press('g');
  await page.keyboard.press('s');
  await expect(page).toHaveURL(/#\/statistik$/);
  await page.keyboard.press('t');
  expect(await has(page, 'is-night')).toBe(true);
  await page.keyboard.press('/');
  await expect(page.getByRole('searchbox')).toBeFocused();
  await page.keyboard.type('t?');
  await expect(page.getByRole('searchbox')).toHaveValue('t?');
  expect(await has(page, 'is-night')).toBe(true);
  await page.goto('/#/settings/hilfe');
  await expect(page.getByLabel('Eingeschaltet')).toBeChecked();
  await page.locator('#main').focus();
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog').locator('.list-row')).toHaveCount(4);
  await page.keyboard.press('t');
  expect(await has(page, 'is-night')).toBe(true);
  await page.keyboard.press('Escape');
  await page.getByText('Eingeschaltet').click();
  await page.locator('#main').focus();
  await page.keyboard.press('t');
  expect(await has(page, 'is-night')).toBe(true);
});

test('Diagramme: Werte als Text, alle Tage des Jahres, Höhe nach Wert', async ({ page }) => {
  await page.goto('/#/statistik');
  const months = page.locator('.chart', { hasText: 'Werke pro Monat' }).locator('.column');
  await expect(months).toHaveCount(12);
  const heights = await months.locator('.column-bar').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
  expect(heights[0]).toBe(0);
  expect(Math.max(...heights)).toBe(heights[5]); // (5 * 7) % 12 = 11
  await expect(page.locator('.chart', { hasText: 'Noch leer' })).toContainText('Noch keine Daten.');
  await expect(page.locator('.heat-grid .heat-cell')).toHaveCount(365);
  await expect(page.locator('.heat-scroll')).toHaveAttribute('aria-label', /Werke an 90 Tagen$/);
  const leap = await page.evaluate(() => import('/kit/js/charts.js').then(({ yearHeatmap }) => String(yearHeatmap({ title: 'x', year: 2028, days: { '2028-02-29': 1 } })).match(/title="/g).length));
  expect(leap).toBe(366);
});

const spines = (page) => page.locator('.spine');
const picked = (page) => page.locator('.shelf-pick-title');

test('Regal: jedes Werk einzeln wählbar, mit Tasten und Pfeilen, Breite nach Umfang', async ({ page }) => {
  await page.setViewportSize(desktop);
  await page.goto('/ext/regal/beispiel');
  await expect(spines(page)).toHaveCount(64);
  await expect(page.getByRole('option', { name: 'Momo, Michael Ende, 304 Seiten, 5 von 5 Sternen', exact: true })).toBeVisible();
  // Jeder Rücken trifft an seiner Mitte sich selbst, auch der schmalste.
  const missed = await page.evaluate(() => [...document.querySelectorAll('.spine')].filter((g) => {
    g.scrollIntoView({ block: 'center' });
    const r = g.querySelector('.spine-front').getBoundingClientRect();
    return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.spine') !== g;
  }).length);
  expect(missed).toBe(0);
  await page.evaluate(() => scrollTo(0, 0));
  await page.getByRole('option', { name: /^Krieg und Frieden,/ }).locator('.spine-text').first().click();
  await expect(picked(page)).toHaveText('Krieg und Frieden');
  await expect(page.locator('.spine[aria-selected="true"]')).toHaveCount(1);
  await page.getByRole('listbox').focus();
  await page.keyboard.press('ArrowRight');
  await expect(picked(page)).toHaveText('Effi Briest');
  await page.keyboard.press('End');
  await expect(picked(page)).toHaveText('Malina II');
  await expect(page.getByRole('button', { name: 'Nächstes Werk' })).toBeDisabled();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Home');
  await expect(picked(page)).toHaveText('Der Prozess');
  const width = (name) => page.getByRole('option', { name }).locator('.spine-front').evaluate((el) => el.width.baseVal.value);
  expect(await width(/^Der Zauberberg,/)).toBeGreaterThan(2 * await width(/^Die Verwandlung,/));
  expect(await page.evaluate(() => window.csp)).toEqual([]);
});

test('Regal: Nachbarn in verschiedenen Farben, kein Rücken gelb, Reihen vollständig', async ({ page }) => {
  await page.goto('/#/regal');
  await expect(spines(page)).toHaveCount(64);
  const got = await page.evaluate(async () => {
    const tones = [...document.querySelectorAll('.spine-body')].map((el) => el.classList[1]);
    const { shelfRows } = await import('/kit/js/shelf.js');
    const flat = [1, 2, 3, 17, 240].map((n) => shelfRows(Array.from({ length: n }, (_, i) => 15 + ((i * 7) % 40)), 300)).map((rows) => [rows.every((r) => r.length), rows.flat().map((b) => b.i).every((v, i) => v === i), rows.flat().length]);
    return { clash: tones.some((t, i) => t === tones[i - 1]), best: tones.filter((t) => t === 'spine--yellow').length, flat };
  });
  expect(got).toEqual({ clash: false, best: 0, flat: [1, 2, 3, 17, 240].map((n) => [true, true, n]) });
});

test('Regal: Farbe vom Cover, verschieden hohe Bücher, Reihenfolge steht in der Adresse', async ({ page }) => {
  const items = [['A', 'blue', 100, 4], ['B', 'blue', 900, 10], ['C', 'yellow', 300, 6], ['D', 'red', 500, null]].map(([title, tone, size, rating]) => ({ id: title, title, tone, size, rating }));
  await page.route('**/daten', (r) => r.fulfill({ json: { title: 'Alles', order: 'Lesedatum', items } }));
  await page.goto('/ext/regal/beispiel?ordnung=umfang');
  const order = () => spines(page).evaluateAll((all) => all.map((g) => g.getAttribute('aria-label')[0]).join(''));
  await expect(spines(page)).toHaveCount(4);
  const sort = page.getByLabel('Sortieren');
  await expect(sort).toHaveValue('umfang');
  expect(await order()).toBe('BDCA');
  await sort.selectOption('sterne');
  expect(await order()).toBe('BCAD');
  expect(page.url()).toMatch(/beispiel\?ordnung=sterne$/);
  await sort.selectOption({ label: 'Lesedatum' });
  expect(await order()).toBe('ABCD');
  expect(page.url()).toMatch(/beispiel$/);
  const tones = await page.locator('.spine-body').evaluateAll((all) => all.map((el) => el.classList[1]));
  expect([tones[0], tones[1], tones[3]]).toEqual(['spine--blue', 'spine--blue', 'spine--red']);
  expect(tones[2]).not.toBe('spine--yellow');
  await page.goto('/#/regal');
  await expect(spines(page)).toHaveCount(64);
  const fronts = await spines(page).evaluateAll((all) => all.map((g) => { const h = g.querySelector('.spine-front').height.baseVal.value; return [h, h + Number(g.getAttribute('transform').match(/ ([\d.]+)\)/)[1])]; }));
  expect(new Set(fronts.map(([h]) => h)).size).toBeGreaterThan(4);
  // Oben verschieden, unten auf einer Linie.
  expect(new Set(fronts.map(([, bottom]) => bottom)).size).toBe(1);
});

test('Regal: Jahresrückblick mit Seiten je Monat, Favorit, dickstem Buch und häufigstem Autor', async ({ page }) => {
  await page.goto('/#/regal');
  const review = page.getByRole('region', { name: 'Jahresrückblick' });
  await expect(review.getByText('Seiten pro Monat')).toBeVisible();
  await expect(review.locator('.review-fact')).toHaveText([/Favorit\s*Momo/, /Dickstes Buch\s*Krieg und Frieden\s*1\.536 Seiten/, /Am meisten gelesen von\s*Franz Kafka\s*4 Bücher/]);
  await page.goto('/#/regal/filme');
  await expect(spines(page)).toHaveCount(16);
  await expect(review).toHaveCount(0);
});

test('Regal: Besucher empfehlen etwas, der Besitzer sieht es und hakt es ab', async ({ page }) => {
  const sent = [];
  await page.route('**/vorschlag', (r) => { sent.push(r.request().postDataJSON()); return sent.length > 1 ? r.fulfill({ status: 429, json: { error: 'Zu viele Versuche.' } }) : r.fulfill({ status: 204 }); });
  await page.route('**/api/shares/**', (r) => { if (r.request().method() === 'GET') return r.fallback(); sent.push(`${r.request().method()} ${new URL(r.request().url()).pathname} ${r.request().postData() ?? ''}`.trim()); return r.fulfill({ status: 204 }); });
  await page.goto('/ext/regal/beispiel');
  await page.getByLabel('Titel des Buchs').fill('Der Vorleser');
  await page.getByLabel('Dein Name').fill('Uli');
  await page.getByRole('button', { name: 'Empfehlen' }).click();
  await expect(page.getByText('Danke! „Der Vorleser“ ist angekommen.')).toBeVisible();
  await page.getByLabel('Titel des Buchs').fill('Noch eins');
  await page.getByLabel('Dein Name').fill('Uli');
  await page.getByRole('button', { name: 'Empfehlen' }).click();
  await expect(page.getByText('Zu viele Versuche.')).toBeVisible();
  await expect(page.getByLabel('Titel des Buchs')).toHaveValue('Noch eins');
  expect(sent[0]).toEqual({ title: 'Der Vorleser', by: '', name: 'Uli', message: '', website: '' });
  await page.goto('/#/teilen');
  await page.locator('[data-tip="7"]').getByRole('button', { name: 'Erledigt' }).click();
  await expect(page.getByRole('heading', { name: 'Empfehlungen' })).toHaveCount(0);
  await page.goto('/#/teilen?was=tag/2');
  await page.getByLabel('Besucher dürfen dir etwas empfehlen').uncheck();
  await expect.poll(() => sent.slice(2)).toEqual(['DELETE /api/shares/tipps/7', 'PUT /api/shares/1 {"tips":false}']);
});

test('Regal mit Filmen: DVD-Hüllen gleich breit, Staffeln als breite Box, jede wählbar', async ({ page }) => {
  await page.setViewportSize(desktop);
  await page.goto('/#/regal/filme');
  await expect(page.locator('.spine--dvd')).toHaveCount(16);
  const width = (name) => page.getByRole('option', { name }).locator('.spine-front').evaluate((el) => el.width.baseVal.value);
  expect(await width(/^Metropolis,/)).toBe(await width(/^Lola rennt,/));
  expect(await width(/^Babylon Berlin S1,/)).toBeGreaterThan(await width(/^Metropolis,/));
  await expect(page.locator('.spine-logo', { hasText: /^DVD$/ })).toHaveCount(14);
  await expect(page.locator('.spine-logo', { hasText: /^SERIE$/ })).toHaveCount(2);
  await expect(page.getByText('Breite: Minuten')).toHaveCount(0);
  await expect(page.locator('.spine-pages, .spine-ribbon')).toHaveCount(0);
  await expect(page.locator('.spine--yellow .spine-sticker')).toHaveCount(0);
  for (const name of ['Playtime', 'Dekalog']) {
    await page.getByRole('option', { name: new RegExp(`^${name},`) }).locator('.spine-front').click({ force: true });
    await expect(picked(page)).toHaveText(name);
  }
  expect(await page.evaluate(() => window.csp)).toEqual([]);
});

test('Regal: Aufdruck passt am Handy auch auf kurze Serien, ein fremdes Regal behält ihn', async ({ page }) => {
  await page.setViewportSize(phone);
  await page.goto('/#/regal/filme');
  const result = await page.evaluate(async () => {
    const { shelfDrawing, shelfFonts, shelfItems } = await import('/kit/js/shelf.js');
    const { loadPartner } = await import('/kit/js/shelf-pair.js');
    const { html, render } = await import('/kit/js/dom.js');
    await shelfFonts();
    const data = { look: 'dvd', items: Array.from({ length: 40 }, (_, i) => ({ id: `${i}`, title: `Werk ${i}`, size: 100, ...(i % 2 && { imprint: 'Serie' }) })) };
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    document.querySelector('main').append(svg);
    render(svg, html`${shelfDrawing({ items: shelfItems(data), width: 358, phone: true }).content()}`);
    const wide = [...svg.querySelectorAll('.spine')].filter((el) => el.querySelector('.spine-logo').getComputedTextLength() > el.querySelector('.spine-foot').width.baseVal.value).length;
    window.fetch = async () => new Response(JSON.stringify(data));
    return { wide, imprint: (await loadPartner('https://example.org/ext/regal/x')).items[1].imprint };
  });
  expect(result).toEqual({ wide: 0, imprint: 'Serie' });
});

test('Regal: gewähltes Werk bleibt am Handy sichtbar, große Regale auf Wunsch ganz', async ({ page }) => {
  await page.setViewportSize(phone);
  await page.route('**/daten', (r) => r.fulfill({ json: { title: 'Alles', items: Array.from({ length: 300 }, (_, i) => ({ id: `${i}`, title: `<b>Werk ${i}</b>` })) } }));
  await page.goto('/ext/regal/beispiel');
  await expect(spines(page)).toHaveCount(240);
  for (let i = 0; i < 40; i++) await page.getByRole('button', { name: 'Nächstes Werk' }).click();
  await expect(picked(page)).toHaveText('<b>Werk 40</b>');
  await expect(async () => {
    const [book, pick] = [await page.locator('.spine[aria-selected="true"] .spine-front').boundingBox(), await page.locator('.shelf-pick').boundingBox()];
    expect(pick.y + pick.height).toBeLessThanOrEqual(845);
    expect(book.y).toBeGreaterThan(0);
    expect(book.y + book.height).toBeLessThan(pick.y);
  }).toPass();
  await page.getByRole('button', { name: 'Alle 300 anzeigen' }).click();
  await expect(spines(page)).toHaveCount(300);
});

test('Regal: toter Link und Ausfall sagen, was los ist', async ({ page }) => {
  let status = 404;
  await page.route('**/daten', (r) => r.fulfill({ status, json: {} }));
  await page.goto('/ext/regal/beispiel');
  await expect(page.getByText('Dieses Regal gibt es nicht mehr')).toBeVisible();
  status = 502;
  await page.reload();
  await expect(page.getByText('Das Regal lädt nicht')).toBeVisible();
});

test('Regale teilen: auswählen, Vorschau, Link erzeugen, zurückziehen', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const sent = [];
  await page.route('**/api/shares**', (r) => {
    const req = r.request();
    if (req.method() === 'GET') return r.fallback();
    sent.push(`${req.method()} ${new URL(req.url()).pathname} ${req.postData() ?? ''}`.trim());
    return req.method() === 'POST' ? r.fulfill({ json: { id: 9, what: 'jahr/2026', path: '/ext/regal/neu' } }) : r.fulfill({ status: 204 });
  });
  await page.goto('/#/teilen');
  await expect(page.locator('#main h2')).toHaveText(['Empfehlungen', 'Öffentlich', 'Gelesen', 'Tags']);
  await page.getByText('3 weitere').click();
  await expect(page.getByRole('link', { name: 'Tag 9' })).toBeVisible();
  await page.locator('#main').getByRole('link', { name: '2026' }).click();
  await expect(page.getByText('Das siehst nur du.')).toBeVisible();
  await expect(spines(page)).toHaveCount(64);
  expect(sent).toEqual([]);
  await page.getByRole('button', { name: 'Öffentlich teilen' }).click();
  await expect(page.getByText('Link kopiert.')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/ext\/regal\/neu$/);
  await page.getByRole('button', { name: 'Nicht mehr teilen' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Nicht mehr teilen' }).click();
  await expect(page.getByText('Das siehst nur du.')).toBeVisible();
  expect(sent).toEqual(['POST /api/shares {"what":"jahr/2026"}', 'DELETE /api/shares/9']);
});

test('Zwei Regale als eines: nach Monaten gemischt, Hüllen und Rücken, Rückblick für beide, Ausfall des zweiten', async ({ page }) => {
  await page.goto('/ext/regal/jahr');
  await expect(page.getByRole('heading', { name: 'Mein Jahr' })).toBeVisible();
  await expect(page.locator('.spine')).toHaveCount(80);
  await expect(page.locator('.spine--dvd')).toHaveCount(16);
  await expect(page.locator('.shelf-facts')).toContainText('64 Bücher · 25.844 Seiten · 16 Filme');
  await expect(page.getByLabel('Sortieren').locator('option')).toHaveText(['Monat', 'Farbe', 'Sterne']);
  await expect(page.locator('.review-fact')).toHaveCount(6);
  await expect(page.locator('.review-fact').nth(3)).toContainText('Favorit');
  await expect(page.getByText('Titel pro Monat')).toBeVisible();
  expect(await page.evaluate(() => window.csp)).toEqual([]);
  await page.route('**/filme/daten', (r) => r.fulfill({ status: 404, json: {} }));
  await page.reload();
  await expect(page.getByText('Das zweite Regal wird nicht mehr geteilt.')).toBeVisible();
  await expect(page.locator('.spine')).toHaveCount(64);
});

test('Zwei Regale im Vergleich: Gemeinsames, Uneiniges und was jeder allein hat', async ({ page }) => {
  await page.goto('/ext/regal/freund');
  await expect(page.locator('#main h2:not(.shelf-pick-title)')).toHaveText(['Beide gelesen', 'Da seid ihr uneins', 'Nur Erika Beispiel', 'Nur Uli', 'Empfiehl Erika Beispiel etwas']);
  await expect(page.locator('.compare-sums')).toHaveText(/64\s*Gemeinsam\s*9\s*Uli\s*11/);
  await expect(page.locator('.list-row').first()).toHaveText(/Der Prozess\s*Erika Beispiel 4,5 ★\s*Uli 1,5 ★/);
  // Untertitel, Umlaute und Schreibweisen trennen dasselbe Buch nicht, ein anderer Autor schon.
  const found = await page.evaluate(async () => {
    const { compareShelves } = await import('/kit/js/shelf-pair.js');
    const shelf = (...rows) => ({ items: rows.map(([title, by]) => ({ title, by })) });
    const { both, onlyA, onlyB } = compareShelves(shelf(['Der Fänger', 'J. D. Salinger'], ['Sapiens: Eine Geschichte', 'Yuval Harari'], ['Emma', 'Jane Austen']), shelf(['der fanger', 'Salinger'], ['Sapiens', 'Yuval Noah Harari'], ['Emma', 'Alexander McCall Smith']));
    return [both.length, onlyA.length, onlyB.length];
  });
  expect(found).toEqual([2, 1, 1]);
});

test('Fremdes Regal: nur bekannte Felder, keine fremden Skripte in Adressen', async ({ page }) => {
  await page.goto('/#/');
  await page.route('**/boese/daten', (r) => r.fulfill({ json: { title: { a: 1 }, look: 'x', items: [null, { title: 5 }, { id: 1, title: '<img src=x onerror=alert(1)>', cover: 'javascript:alert(1)', href: 'javascript:alert(1)', tone: 'zzz', rating: 1e9, size: -4 }, { id: 2, title: 'B', cover: '/s/r/x/cover/2' }] } }));
  const got = await page.evaluate(async () => (await import('/kit/js/shelf-pair.js')).loadPartner(`${location.origin}/ext/regal/boese`));
  expect(got.items.map(({ cover, href, rating, size }) => [cover.replace(/^http:\/\/[^/]+/, ''), href, rating, size])).toEqual([['', undefined, 10, null], ['/s/r/x/cover/2', undefined, null, null]]);
  expect([got.title, got.look]).toEqual(['', 'book']);
});

test('Zweites Regal eintragen und trennen, Code zum Einbetten', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const sent = [];
  let partner = null;
  await page.route('**/api/shares/1', (r) => { const body = r.request().postDataJSON(); sent.push(body); partner = body.partner ? { url: body.partner, mode: body.mode } : null; return r.fulfill({ status: 204 }); });
  await page.route('**/api/shares', (r) => r.fulfill({ json: [{ id: 1, what: 'tag/2', path: '/ext/regal/beispiel', tips: true, partner }] }));
  await page.goto('/#/teilen?was=tag/2');
  await page.getByRole('button', { name: 'Zweites Regal dazu' }).click();
  const dialog = page.getByRole('dialog', { name: 'Zweites Regal dazu' });
  await dialog.getByLabel('Link zum zweiten Regal').fill('https://example.org/blog');
  await dialog.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(dialog.getByText('Das ist kein Link zu einem geteilten Regal.')).toBeVisible();
  await dialog.getByLabel('Link zum zweiten Regal').fill('https://example.org/s/r/abc');
  await dialog.getByLabel('Im Vergleich').check();
  await dialog.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(page.getByText('im Vergleich mit https://example.org/s/r/abc')).toBeVisible();
  await page.getByRole('button', { name: 'Zweites Regal ändern' }).click();
  await dialog.getByRole('button', { name: 'Wieder trennen' }).click();
  await expect(page.getByRole('button', { name: 'Zweites Regal dazu' })).toBeVisible();
  expect(sent).toEqual([{ partner: 'https://example.org/s/r/abc', mode: 'vergleich' }, { partner: '', mode: 'eins' }]);

  await page.getByRole('button', { name: 'Einbetten' }).click();
  const embed = page.getByRole('dialog', { name: 'Einbetten' });
  await embed.getByLabel('Darstellung').selectOption('dunkel');
  await expect(page.frameLocator('.embed-frame').locator('.embed .spine').first()).toBeVisible();
  await embed.getByRole('button', { name: 'Code kopieren' }).click();
  await expect(page.getByText('Code kopiert.')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^<iframe src="http:\/\/[^"]+\/ext\/regal\/beispiel\/einbetten\?farbe=dunkel" title="Gelesen 2026" width="100%" height="300"/);
});

test('Regal zum Einbetten: passt in jedes Feld, zeigt beim Jahr das Neueste, lädt von selbst nach', async ({ page }) => {
  await page.clock.install();
  let calls = 0;
  await page.route('**/beispiel/daten', (r) => { calls += 1; return r.fallback(); });
  for (const [width, height] of [[1000, 300], [320, 300], [600, 660], [1400, 200]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/ext/regal/beispiel/einbetten?farbe=dunkel');
    await expect(page.locator('.embed-stage .spine').last()).toBeVisible();
    const box = await page.locator('.embed-stage svg').boundingBox();
    expect([box.y + box.height <= height + 1, box.x + box.width <= width], `${width}x${height}`).toEqual([true, true]);
    await expect(page.locator('.embed-stage')).toContainText(/Malina II/i);
  }
  expect(await has(page, 'is-night')).toBe(true);
  await expect(page.locator('a.embed')).toHaveAttribute('href', '/ext/regal/beispiel');
  const before = calls;
  await page.clock.fastForward('11:00');
  await expect.poll(() => calls).toBe(before + 1);
});

test('Wunschregal: Reserviertes zeigt sich erst auf Wunsch, reservieren und zurücknehmen', async ({ page }) => {
  const taken = new Set(['4']);
  const sent = [];
  await page.route('**/wunsch/geschenke', (r) => {
    const req = r.request();
    if (req.method() === 'GET') return r.fulfill({ json: { reserved: [...taken] } });
    const body = req.postDataJSON();
    sent.push([req.method(), body]);
    if (req.method() === 'POST') { taken.add(body.id); return r.fulfill({ json: { token: 'geheim' } }); }
    taken.delete(body.id);
    return r.fulfill({ status: 204 });
  });
  await page.goto('/ext/regal/wunsch');
  await expect(page.locator('.spine')).toHaveCount(12);
  await expect(page.locator('.is-dim')).toHaveCount(0);
  await page.getByRole('button', { name: 'Geschenk aussuchen' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Anzeigen' }).click();
  await expect(page.locator('.is-dim')).toHaveCount(1);
  await page.getByRole('button', { name: 'Nächstes Werk' }).click();
  await expect(page.locator('.shelf-pick')).toContainText('Schon reserviert');
  await page.getByRole('button', { name: 'Nächstes Werk' }).click();
  await page.getByRole('button', { name: 'Ich schenke das' }).click();
  await page.getByRole('button', { name: 'Doch nicht schenken' }).click();
  await expect(page.getByRole('button', { name: 'Ich schenke das' })).toBeVisible();
  expect(sent).toEqual([['POST', { id: '5' }], ['DELETE', { id: '5', token: 'geheim' }]]);
});

test('Zeitraffer: füllt das ganze Regal und lässt sich als Video sichern', async ({ page }) => {
  test.slow();
  await page.route('**/beispiel/daten', async (r) => { const { BOOKS } = await import('./shelf-data.js'); await r.fulfill({ json: { ...BOOKS, items: BOOKS.items.slice(0, 8) } }); });
  await page.goto('/ext/regal/beispiel');
  await page.getByRole('button', { name: 'Zeitraffer' }).click();
  const dialog = page.getByRole('dialog', { name: 'Zeitraffer' });
  await expect(dialog.getByRole('img', { name: 'Zeitraffer: Gelesen 2026 füllt sich' })).toBeVisible({ timeout: 30_000 });
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 40_000 }), dialog.getByRole('button', { name: 'Video sichern' }).click()]);
  expect(file.suggestedFilename()).toMatch(/^zeitraffer-gelesen-2026\.(mp4|webm)$/);
  expect((await readFile(await file.path())).length).toBeGreaterThan(50_000);
  // In einem Bild berührt sich nichts, und jedes Werk kommt genau einmal vor.
  const got = await page.evaluate(async () => {
    const { layersOf } = await import('/kit/js/shelf-film.js');
    const boxes = Array.from({ length: 40 }, (_, i) => ({ i, row: Math.floor(i / 20), x: (i % 20) * 30, w: 140 }));
    const layers = layersOf(boxes);
    const clash = layers.some((l) => boxes.some((a) => l.has(a.i) && boxes.some((b) => b.i > a.i && l.has(b.i) && a.row === b.row && b.x < a.x + a.w)));
    return [clash, layers.reduce((s, l) => s + l.size, 0), layers.length];
  });
  expect(got).toEqual([false, 40, 5]);
});

test('Regal als Poster: Format, Ausrichtung und Papier wählbar, PDF in genauer Größe, Bild', async ({ page }) => {
  await page.setViewportSize(desktop);
  await page.route('**/api/shares/vorschau?*', async (r) => { const { FILMS } = await import('./shelf-data.js'); await r.fulfill({ json: FILMS }); });
  await page.goto('/#/teilen?was=tag/1');
  await page.getByRole('button', { name: 'Als Poster oder Story' }).click();
  const dialog = page.getByRole('dialog', { name: 'Als Poster' });
  const sheet = dialog.getByRole('img', { name: 'Vorschau des Posters' });
  const ratio = async () => { await expect(sheet).toBeVisible(); return sheet.evaluate((el) => el.naturalHeight / el.naturalWidth); };
  const saved = async () => {
    const [file] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Poster sichern' }).click()]);
    await expect(dialog.getByRole('button', { name: 'Poster sichern' })).toBeEnabled();
    return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) };
  };
  await dialog.getByLabel('Format').selectOption('50x70');
  await expect.poll(ratio).toBeCloseTo(1.4, 1);
  await dialog.getByRole('button', { name: 'Querformat' }).click();
  await expect.poll(ratio).toBeCloseTo(5 / 7, 1);
  const pdf = await saved();
  expect(pdf.name).toBe('poster-lieblingsfilme.pdf');
  const text = pdf.bytes.toString('latin1');
  expect(text).toContain('/MediaBox [0 0 1984.25 1417.32]');
  // Die Tabelle am Ende zeigt auf den Anfang jedes Objekts, sonst gilt die Datei als beschädigt.
  const at = Number(text.match(/startxref\n(\d+)/)[1]);
  expect(text.slice(at, at + 4)).toBe('xref');
  const offsets = [...text.slice(at).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
  expect(offsets.map((o, i) => text.startsWith(`${i + 1} 0 obj`, o))).toEqual(offsets.map(() => true));

  await dialog.getByLabel('Format').selectOption('own');
  await dialog.getByLabel('Breite in cm').fill('5');
  await expect(dialog.getByText('gehen von 10 bis 150 cm')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Poster sichern' })).toBeDisabled();
  await dialog.getByLabel('Breite in cm').fill('20');
  await dialog.getByLabel('Höhe in cm').fill('20');
  await dialog.getByRole('button', { name: 'Dunkel' }).click();
  await dialog.getByRole('button', { name: 'Bild' }).click();
  await expect.poll(ratio).toBeCloseTo(1, 1);
  const jpg = await saved();
  expect([jpg.name, jpg.bytes[0], jpg.bytes[1]]).toEqual(['poster-lieblingsfilme.jpg', 0xff, 0xd8]);
  // Die Wahl gilt auch beim nächsten Mal, und Escape schließt nach dem Sichern.
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: 'Als Poster oder Story' }).click();
  await expect(dialog.getByLabel('Breite in cm')).toHaveValue('20');
  expect(await page.evaluate(() => window.csp)).toEqual([]);
});

test('Gemischtes Regal als Story: Zahlen und Zeichenerklärung stoßen nicht aneinander', async ({ page }) => {
  await page.goto('/ext/regal/jahr');
  await expect(page.locator('.spine').first()).toBeVisible();
  const gap = await page.evaluate(async () => {
    const { posterSvg } = await import('/kit/js/shelf-poster.js');
    const data = { title: 'Mein Jahr', mark: '2026', look: 'mixed', owner: 'Mo', items: Array.from({ length: 24 }, (_, i) => ({ id: String(i), title: `Werk ${i}`, by: '', size: 480, rating: 10, unit: i % 2 ? 'Minuten' : 'Seiten', nouns: i % 2 ? ['Titel', 'Titel'] : ['Buch', 'Bücher'], look: i % 2 ? 'dvd' : 'book' })) };
    const host = document.createElement('div');
    document.body.append(host);
    host.innerHTML = posterSvg(data, { width: 1080, height: 1920, safe: 0.13 }).text;
    const [facts, legend] = [...host.querySelectorAll('.sheet-small')].map((el) => el.getBBox());
    return legend.x - facts.x - facts.width;
  });
  expect(gap).toBeGreaterThan(10);
});

test('Öffentliche Seiten und Poster folgen dem Gerät, nicht der Wahl in der App', async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('mh_theme', 'night'); localStorage.setItem('mh_bunt', '1'); localStorage.setItem('mh_poster', JSON.stringify({ night: true })); });
  const dark = async () => [await has(page, 'is-night'), await has(page, 'is-bunt')];
  for (const path of ['/ext/regal/beispiel', '/ext/regal/beispiel/einbetten']) {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto(path);
    await expect(page.locator('.spine').first()).toBeVisible();
    expect(await dark(), path).toEqual([false, false]);
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(dark, path).toEqual([true, false]);
  }
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/#/teilen?was=jahr/2026');
  expect(await has(page, 'is-night')).toBe(true);
  await page.getByRole('button', { name: 'Als Poster oder Story' }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Hell' })).toHaveAttribute('aria-pressed', 'true');
});

test('Poster am Handy: Sichern bleibt sichtbar, Knöpfe sind gleich breit', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto('/#/teilen?was=jahr/2026');
  await page.getByRole('button', { name: 'Als Poster oder Story' }).click();
  const dialog = page.getByRole('dialog', { name: 'Als Poster' });
  await expect(dialog.getByRole('img', { name: 'Vorschau des Posters' })).toBeInViewport();
  await expect(dialog.getByRole('button', { name: 'Poster sichern' })).toBeInViewport({ ratio: 1 });
  const [light, dark] = await Promise.all(['Hell', 'Dunkel'].map(async (name) => (await dialog.getByRole('button', { name }).boundingBox()).width));
  expect(Math.abs(light - dark)).toBeLessThan(2);
  await dialog.locator('.modal-body').evaluate((el) => el.scrollTo(0, el.scrollHeight));
  const [hint, save] = await Promise.all([dialog.locator('[data-hint]').boundingBox(), dialog.locator('.modal-actions').boundingBox()]);
  expect(hint.y + hint.height).toBeLessThanOrEqual(save.y);
});

test('Regal als Story: Bild mit 1080 × 1920 Punkten, in der Reihenfolge der Vorschau', async ({ page }) => {
  await page.setViewportSize(desktop);
  await page.goto('/#/teilen?was=tag/2');
  await page.getByLabel('Sortieren').selectOption('sterne');
  await expect(page.getByRole('link', { name: 'Seite öffnen' })).toHaveAttribute('href', '/ext/regal/beispiel?ordnung=sterne');
  await page.getByRole('button', { name: 'Als Poster oder Story' }).click();
  const dialog = page.getByRole('dialog', { name: 'Als Poster' });
  await expect(dialog.getByLabel('Reihenfolge')).toHaveValue('sterne');
  await dialog.getByLabel('Format').selectOption('story');
  await expect(dialog.getByText('Bild mit 1080 × 1920 Punkten.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'PDF zum Drucken' })).toBeHidden();
  const [file] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Bild sichern' }).click()]);
  expect(file.suggestedFilename()).toBe('story-gelesen-2026.jpg');
  const jpg = await readFile(await file.path());
  const head = jpg.indexOf(Buffer.from([0xff, 0xc0]));
  expect([jpg.readUInt16BE(head + 7), jpg.readUInt16BE(head + 5)]).toEqual([1080, 1920]);
});

test('Regal als Poster: jede Menge passt auf jedes Blatt', async ({ page }) => {
  await page.goto('/#/regal');
  const bad = await page.evaluate(async () => {
    const { posterSvg } = await import('/kit/js/shelf-poster.js');
    const out = [];
    for (const n of [1, 2, 7, 40, 300]) for (const look of ['book', 'dvd']) for (const [width, height] of [[21, 29.7], [70, 50], [20, 20], [10, 150], [150, 10]]) {
      const items = Array.from({ length: n }, (_, i) => ({ title: `Werk <${i}> & ein langer Titel`, size: 90 + i, rating: (i % 10) + 1 }));
      const svg = posterSvg({ title: 'Ein Regal mit einem ziemlich langen Namen', owner: 'Erika', mark: '2026', look, items }, { width, height });
      const host = document.createElement('div');
      host.innerHTML = svg.text;
      document.body.append(host);
      const [sheet, rule] = [host.querySelector('.sheet-paper').getBBox(), host.querySelectorAll('.sheet-rule')];
      const shelf = host.querySelector('svg > g').getBoundingClientRect();
      const [top, bottom, all] = [rule[0].getBoundingClientRect(), rule[1].getBoundingClientRect(), host.querySelector('.sheet-paper').getBoundingClientRect()];
      const inside = shelf.top >= top.bottom - 1 && shelf.bottom <= bottom.top + 1 && shelf.left >= all.left && shelf.right <= all.right;
      if (!inside || host.querySelectorAll('.spine').length !== n || Math.abs(sheet.height / sheet.width - height / width) > 0.01) out.push([n, look, width, height]);
      if (new DOMParser().parseFromString(svg.text, 'image/svg+xml').querySelector('parsererror')) out.push('kein gültiges SVG');
      host.remove();
    }
    return out;
  });
  expect(bad).toEqual([]);
});

test('Hilfe führt zu Impressum und Datenschutz und sagt dem Admin, was fehlt', async ({ page }) => {
  await page.goto('/#/settings/hilfe');
  const block = page.locator('#sec-rechtliches');
  await expect(block.locator('[data-missing]')).toContainText('Anschrift (LEGAL_ADDRESS), wie lange der Proxy Protokolle behält (LEGAL_LOG_DAYS)');
  await expect(block.getByRole('link', { name: 'Datenschutz' })).toHaveAttribute('href', '/ext/datenschutz');
});

const views = ['#/', '#/werk', '#/statistik', '#/regal', '#/regal/filme', '#/teilen', '#/teilen?was=jahr/2026', 'ext/regal/beispiel', 'ext/regal/jahr', 'ext/regal/freund', 'ext/regal/wunsch', '#/suche', '#/suche?q=werk', '#/mehr', '#/settings', '#/settings/konto', '#/settings/darstellung', '#/settings/werkzeuge', '#/settings/benachrichtigungen', '#/settings/hilfe', '#/settings/verwaltung'];
designTests(test, expect, views);
test.describe('Bunt', () => {
  designTests(test, expect, views, { prepare: (page) => page.addInitScript(() => localStorage.setItem('mh_bunt', '1')) });
});
