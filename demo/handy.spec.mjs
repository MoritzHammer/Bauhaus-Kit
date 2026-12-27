// Bausteine ab 0.9.0: Warteschlange, Einrichtung, Tour, Schlüssel, Benachrichtigungen, Sperre, langer Druck.
import { expect, test } from '@playwright/test';
import { designProblems } from '../tools/design.mjs';

const phone = { width: 390, height: 844 };
const ME = { username: 'erika', display_name: 'Erika Beispiel', auth_mode: 'authelia', is_admin: true, version: '1.2.3', setup: 'fertig', tour: true };
const me = (page, change) => page.route('**/api/me', (r) => r.fulfill({ json: { ...ME, ...change } }));
const send = (page, title) => page.evaluate((t) => import('/kit/js/outbox.js').then((m) => m.sendOrKeep('POST', '/api/merken', { t }, { label: t })).then((a) => a, (e) => e.message), title);
const box = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('mh_outbox') || '[]'));

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
});

test('Warteschlange: merkt sich, sendet der Reihe nach mit derselben Kennung, zeigt Abgelehntes', async ({ page }) => {
  let status = 502;
  const seen = [];
  await page.route('**/api/merken', (r) => {
    const { t } = r.request().postDataJSON();
    seen.push([t, r.request().headers()['x-kit-once']]);
    const code = status === 200 && t === 'B' ? 400 : status;
    return r.fulfill({ status: code, json: code === 400 ? { message: 'Den gibt es schon.' } : { ok: t } });
  });
  await page.goto('/');
  expect(await send(page, 'A')).toEqual({ queued: true });
  await expect(page.getByText('1 Änderung wartet auf den Server.')).toBeVisible();
  expect(await send(page, 'B')).toEqual({ queued: true });
  await page.reload();
  await expect(page.getByText('2 Änderungen warten auf den Server.')).toBeVisible();
  await page.getByRole('button', { name: 'Ansehen' }).click();
  await expect(page.getByRole('dialog').locator('.list-row')).toHaveCount(2);
  expect(await designProblems(page)).toEqual([]);
  status = 200;
  seen.length = 0;
  await page.getByRole('button', { name: 'Jetzt senden' }).click();
  await expect(page.getByRole('dialog')).toContainText('abgelehnt: Den gibt es schon.');
  expect(seen.map(([t]) => t)).toEqual(['A', 'B']);
  expect(seen[0][1]).toMatch(/^[\w-]{36}$/);
  expect(seen[0][1]).not.toBe(seen[1][1]);
  await page.getByRole('button', { name: 'B verwerfen' }).click();
  await expect(page.locator('#banner-outbox')).toHaveCount(0);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.locator('#banner-outbox')).toBeVisible();
  // Direkt abgelehnt: Fehler statt Warten.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  expect(await send(page, 'B')).toBe('Den gibt es schon.');
  expect(await box(page)).toEqual([]);
  expect(await send(page, 'C')).toEqual({ ok: 'C' });
});

test('Warteschlange: sendet nie unter einem anderen Namen und wartet bei abgelaufener Sitzung', async ({ page }) => {
  const seen = [];
  let status = 401;
  await page.route('**/api/merken', (r) => { seen.push(r.request().postDataJSON().t); return r.fulfill({ status, json: {} }); });
  await page.addInitScript(() => localStorage.setItem('mh_outbox', JSON.stringify([
    { id: 'a'.repeat(36), user: 'max', method: 'POST', url: '/api/merken', body: { t: 'Von Max' }, label: 'Von Max', at: 1 },
    { id: 'b'.repeat(36), user: 'erika', method: 'POST', url: '/api/merken', body: { t: 'Von Erika' }, label: 'Von Erika', at: 2 },
  ])));
  await page.goto('/');
  await expect.poll(() => seen).toEqual(['Von Erika']);
  await expect(page.getByText('1 Änderung wartet auf den Server.')).toBeVisible();
  status = 200;
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await expect(page.locator('#banner-outbox')).toHaveCount(0);
  expect((await box(page)).map((i) => i.user)).toEqual(['max']);
  expect(seen).not.toContain('Von Max');
});

test('Warteschlange: der neue Stand ersetzt den alten, voller Speicher gilt nicht als gespeichert', async ({ page }) => {
  await page.route('**/api/werk/1', (r) => r.abort());
  await page.goto('/');
  const put = (n) => page.evaluate((v) => import('/kit/js/outbox.js').then((m) => m.sendOrKeep('PUT', '/api/werk/1', { v }, { label: 'Werk' })).then(() => 'ok', (e) => e.message), n);
  await put(1);
  await put(2);
  expect((await box(page)).map((i) => i.body)).toEqual([{ v: 2 }]);
  await page.evaluate(() => { localStorage.clear(); Storage.prototype.setItem = () => { throw new Error('voll'); }; });
  expect(await put(3)).toBe('Der Server ist gerade nicht erreichbar.');
});

test('Einrichtung: Schritte, Fehler, später weiter, Tour am Ende', async ({ page }) => {
  await page.setViewportSize(phone);
  await me(page, { setup: 'offen', tour: false });
  const saved = [];
  await page.route('**/api/me/progress', (r) => { saved.push(r.request().postDataJSON()); return r.fulfill({ status: 204 }); });
  await page.goto('/');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Schritt 1 von 3');
  expect(await designProblems(page)).toEqual([]);
  await dialog.getByRole('button', { name: 'Weiter' }).click();
  await dialog.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.getByText('Der Name fehlt.')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.locator('#main h1')).toBeVisible();
  await expect(dialog).toHaveCount(0); // Heute nicht mehr
  await page.evaluate(() => localStorage.setItem('mh_setup', JSON.stringify({ ...JSON.parse(localStorage.getItem('mh_setup')), later: '2026-01-01' })));
  await page.reload();
  await expect(dialog).toContainText('Schritt 2 von 3');
  await dialog.getByLabel('Wie heißt').fill('Regal');
  await dialog.getByRole('button', { name: 'Weiter' }).click();
  await dialog.getByRole('button', { name: 'Fertig, Funktionen zeigen' }).click();
  await expect(dialog).toContainText('Werke');
  expect(saved).toEqual([{ setup: 'fertig' }]);
  expect(await designProblems(page).then((p) => p.filter((t) => !t.startsWith('Kontrast')))).toEqual([]);
  await dialog.getByRole('button', { name: 'Weiter' }).click();
  await expect(dialog).toContainText('Schritt 3 von 4');
  await expect(page).toHaveURL(/statistik$/);
  await dialog.getByRole('button', { name: 'Weiter' }).click();
  // Das Ziel unten bleibt sichtbar, die Erklärung weicht nach oben aus.
  const [bubble, nav] = [await page.locator('.tour-bubble').boundingBox(), await page.locator('.bottom-nav').boundingBox()];
  expect(bubble.y + bubble.height).toBeLessThan(nav.y);
  await dialog.getByRole('button', { name: 'Fertig' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/#\/$/);
  expect(saved).toEqual([{ setup: 'fertig' }, { tour: true }]);
});

test('Einrichtung: nicht mehr anzeigen gilt am Server, die Tour startet auch aus der Hilfe', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await me(page, { setup: 'offen' });
  const [req] = await Promise.all([page.waitForRequest('**/api/me/progress'), page.goto('/').then(() => page.getByRole('button', { name: 'Nicht mehr anzeigen' }).click())]);
  expect(req.postDataJSON()).toEqual({ setup: 'uebersprungen' });
  await me(page, {});
  await page.goto('/#/settings/hilfe');
  await page.getByRole('button', { name: 'Tour starten' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Schritt 1 von 3');
  await page.keyboard.press('g');
  await page.keyboard.press('s');
  await expect(page).toHaveURL(/#\/$/);
  await page.keyboard.press('ArrowRight');
  await expect(dialog).toContainText('Statistik');
  await page.keyboard.press('ArrowLeft');
  await expect(dialog).toContainText('Werke');
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/settings\/hilfe$/);
});

test('Schlüssel: anlegen, einmal zeigen, löschen nur nach Rückfrage', async ({ page }) => {
  const sent = [];
  await page.route('**/api/keys**', (r) => {
    const req = r.request();
    if (req.method() === 'GET') return r.fallback();
    sent.push([req.method(), new URL(req.url()).pathname, req.postDataJSON()]);
    return req.method() === 'POST' ? r.fulfill({ status: 201, json: { name: 'Uhr', key: 'geheimer-wert' } }) : r.fulfill({ status: 204 });
  });
  await page.goto('/#/settings/konto?sec=sec-schluessel');
  await page.getByRole('button', { name: 'Schlüssel anlegen' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Wofür?').fill('Uhr');
  await dialog.getByText('Werke anlegen').click();
  await dialog.getByRole('button', { name: 'Anlegen' }).click();
  await expect(dialog.getByLabel('Schlüssel', { exact: true })).toHaveValue('geheimer-wert');
  await dialog.getByRole('button', { name: 'Fertig' }).click();
  expect(await page.content()).not.toContain('geheimer-wert');
  await page.getByRole('button', { name: 'Kurzbefehl am iPhone löschen' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Schlüssel löschen' }).click();
  await expect.poll(() => sent).toEqual([['POST', '/api/keys', { name: 'Uhr', scopes: ['lesen', 'eintragen'] }], ['DELETE', '/api/keys/3', null]]);
});

test('Konto löschen: nur mit dem Namen, danach ist das Gerät leer', async ({ page }) => {
  let body = null;
  await page.route('**/api/me', (r) => {
    if (r.request().method() !== 'DELETE') return r.fulfill({ json: { ...ME, auth_mode: 'none' } });
    body = r.request().postDataJSON();
    return r.fulfill({ status: 204 });
  });
  await page.goto('/#/settings/konto?sec=sec-loeschen');
  await page.evaluate(() => { localStorage.setItem('mh_theme', 'night'); localStorage.setItem('fremd', '1'); });
  const btn = page.getByRole('button', { name: 'Konto und Daten löschen' });
  await expect(btn).toBeDisabled();
  await page.getByLabel('Zur Bestätigung').fill('erika');
  await btn.click();
  await expect(page).toHaveURL(/:\d+\/$/);
  expect(body).toEqual({ username: 'erika' });
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['fremd']);
});

test('Benachrichtigungen: Themen, Ruhezeit, ntfy und Test', async ({ page }) => {
  const sent = [];
  await page.route('**/api/notify**', (r) => {
    if (r.request().method() !== 'PUT') return r.fallback();
    sent.push(r.request().postDataJSON());
    return r.fulfill({ status: 204 });
  });
  await page.goto('/#/settings/benachrichtigungen');
  await page.getByText('Neue Werke').click();
  await expect.poll(() => sent.at(-1)).toEqual({ muted: ['neu', 'frist'], quiet_from: '22:00', quiet_to: '07:00' });
  await page.locator('#sec-ruhezeit').getByText('Eingeschaltet').click();
  await expect.poll(() => sent.at(-1)).toEqual({ muted: ['frist'], quiet_from: null, quiet_to: null });
  await expect(page.getByLabel('Von')).toBeHidden();
  await page.getByText('ntfy', { exact: true }).click();
  await expect(page.getByLabel('Thema')).toHaveValue(/^[\w-]{20}$/);
  await page.getByLabel('Zugang (Token)').fill('tk_1');
  await page.locator('#sec-ntfy').getByRole('button', { name: 'Speichern' }).click();
  await expect.poll(() => sent.at(-1)).toMatchObject({ server: 'https://ntfy.sh', token: 'tk_1' });
  await page.getByRole('button', { name: 'Test senden' }).click();
  await expect(page.getByText('Gesendet.', { exact: true })).toBeVisible();
});

test('Push: anmelden mit altem Schlüssel, fremdes Gerät meldet sich ab', async ({ page }) => {
  // Einen echten Push-Dienst gibt es im Test nicht, darum ist nur seine Seite nachgebaut.
  await page.addInitScript(() => {
    const sub = { endpoint: 'https://push.example/1', toJSON: () => ({ endpoint: 'https://push.example/1', keys: { p256dh: 'p', auth: 'a' } }), unsubscribe: async () => { localStorage.removeItem('test_sub'); window.gone = true; } };
    Notification.requestPermission = async () => 'granted';
    let old = !localStorage.getItem('test_sub');
    const pushManager = {
      getSubscription: async () => (old && window.asked) || localStorage.getItem('test_sub') ? sub : null,
      subscribe: async () => { window.asked = true; if (old && !window.gone) throw new DOMException('alt', 'InvalidStateError'); old = false; localStorage.setItem('test_sub', '1'); return sub; },
    };
    navigator.serviceWorker.getRegistration = async () => ({ pushManager });
  });
  await page.goto('/#/settings/benachrichtigungen');
  const [req] = await Promise.all([
    page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/api/notify/devices')),
    page.route('**/api/notify/devices', (r) => r.fulfill({ status: 204 })).then(() => page.getByRole('button', { name: 'Einschalten' }).click()),
  ]);
  expect(req.postDataJSON()).toMatchObject({ endpoint: 'https://push.example/1', keys: { p256dh: 'p', auth: 'a' } });
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('mh_push'))?.user)).toBe('erika');
  // Der Server kennt das Gerät nicht (mehr): abmelden statt weiter zu empfangen.
  await page.reload();
  await expect.poll(() => page.evaluate(() => [localStorage.getItem('test_sub'), localStorage.getItem('mh_push')])).toEqual([null, null]);
});

test('Service Worker: Meldung zeigen, Knopf wirkt ohne die App, Fehler wird gesagt', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['notifications']);
  await page.goto('/');
  const [worker] = await Promise.all([context.waitForEvent('serviceworker'), page.evaluate(() => navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).then(() => null))]);
  await page.waitForFunction(() => navigator.serviceWorker.controller); // Erst ab hier nimmt er Meldungen an.
  const cdp = await context.newCDPSession(page);
  const id = new Promise((r) => { cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => { if (registrations[0]) r(registrations[0].registrationId); }); });
  await cdp.send('ServiceWorker.enable');
  await worker.evaluate(() => {
    const show = self.registration.showNotification.bind(self.registration);
    self.done = 0;
    self.registration.showNotification = async (...args) => { await show(...args); self.done++; };
  });
  // Chromium verwirft eine Meldung, die abgefragt wird, während sie gerade erscheint. Darum erst warten, dann lesen.
  const shown = async (count) => {
    await expect.poll(() => worker.evaluate(() => self.done)).toBe(count);
    await page.waitForTimeout(200);
    return worker.evaluate(async () => (await self.registration.getNotifications()).map((n) => [n.title, n.body, n.actions.map((a) => a.title)]));
  };
  const push = async (data) => cdp.send('ServiceWorker.deliverPushMessage', { origin: baseURL, registrationId: await id, data });
  await push(JSON.stringify({ title: 'Neu', body: 'Heute', url: '/#/statistik', tag: 'x', buttons: [{ label: 'Erledigt', path: '/ext/do/abc' }] }));
  expect(await shown(1)).toEqual([['Neu', 'Heute', ['Erledigt']]]);
  const click = (action) => worker.evaluate(async (a) => {
    const calls = [];
    self.fetch = async (path, opts) => { calls.push(`${opts.method} ${path}`); return new Response(null, { status: self.answer || 204 }); };
    const [n] = await self.registration.getNotifications();
    const event = new NotificationEvent('notificationclick', { notification: n, action: a });
    const waits = [];
    event.waitUntil = (p) => waits.push(p);
    self.dispatchEvent(event);
    await Promise.all(waits);
    return calls;
  }, action);
  expect(await click('0')).toEqual(['POST /ext/do/abc']);
  expect(await shown(1)).toEqual([]);
  await push('kein json');
  expect(await shown(2)).toEqual([['Neue Nachricht', '', []]]);
  await worker.evaluate(async () => (await self.registration.getNotifications()).forEach((n) => n.close()));
  await push(JSON.stringify({ title: 'Neu', tag: 'x', buttons: [{ label: 'Erledigt', path: '/ext/do/abc' }] }));
  expect(await shown(3)).toHaveLength(1);
  await worker.evaluate(() => { self.answer = 403; });
  await click('0');
  expect(await shown(4)).toEqual([['Das hat nicht geklappt', 'Bitte öffne die App und erledige es dort.', []]]);
});

test('App-Sperre: einschalten, sperren, nichts durchscheinen lassen, entsperren', async ({ page, context, baseURL }) => {
  const origin = baseURL.replace('127.0.0.1', 'localhost'); // WebAuthn verlangt einen Namen statt einer IP.
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await page.goto(`${origin}/#/settings/konto`);
  const block = page.locator('#sec-sperre');
  await block.getByText('Eingeschaltet').click();
  await expect(page.getByText('Sperre eingeschaltet.')).toBeVisible();
  await page.reload();
  await expect(page.locator('#main h1')).toBeVisible(); // Eben erst benutzt
  await block.getByRole('button', { name: 'Sofort' }).click();
  // Ohne Bestätigung bleibt es zu.
  await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Gesperrt' })).toBeVisible();
  await expect(page.getByText('Nicht bestätigt.')).toBeVisible();
  await expect(page.locator('#main')).toBeHidden();
  await expect(page.locator('.site-header')).toBeHidden();
  await page.keyboard.press('g');
  await page.keyboard.press('s');
  await expect(page).toHaveURL(/konto$/);
  await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: true });
  await page.getByRole('button', { name: 'Entsperren' }).click();
  await expect(page.locator('#main h1')).toBeVisible();
  await expect(page.locator('.lock')).toHaveCount(0);
  await block.getByText('Eingeschaltet').click();
  await expect(page.getByText('Sperre ausgeschaltet.')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('mh_lock'))).toBe(null);
});

test.describe('Mit dem Finger', () => {
  test.use({ hasTouch: true, viewport: phone });

  test('Langer Druck zeigt Aktionen, Wischen und Tippen nicht', async ({ page, context }) => {
    await page.goto('/');
    const card = page.locator('.poster-card').first();
    await expect(card).toBeVisible();
    const { x, y } = await card.locator('.poster').boundingBox();
    const cdp = await context.newCDPSession(page);
    const touch = (type, dy = 0) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x + 40, y: y + 60 + dy }] });
    const dialog = page.getByRole('dialog');
    await touch('touchStart');
    await touch('touchMove', 30);
    await page.waitForTimeout(600);
    await touch('touchEnd');
    await expect(dialog).toHaveCount(0);
    await touch('touchStart');
    await expect(dialog).toContainText('Erstes Werk');
    await touch('touchEnd');
    await page.waitForTimeout(100);
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Ausblenden' }).tap();
    await expect(page.locator('.poster-card')).toHaveCount(2);
    await page.locator('.poster-card').first().click({ button: 'right' });
    await expect(dialog).toContainText('Zweites Werk');
    expect(await designProblems(page)).toEqual([]);
  });

  test('Querformat: Inhalt weicht der Kamera-Aussparung aus', async ({ page, context }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { left: 59, right: 59, bottom: 21 } });
    await page.goto('/');
    const title = await page.locator('#main h1').boundingBox();
    const button = await page.locator('.page-head .btn').boundingBox();
    expect(title.x).toBeGreaterThanOrEqual(59);
    expect(button.x + button.width).toBeLessThanOrEqual(844 - 59);
  });
});

test('Startbild: am iPhone für Hoch- und Querformat, sonst keines', async ({ page }) => {
  await page.goto('/');
  const run = (apple) => page.evaluate(async (on) => {
    if (on) {
      Object.defineProperty(navigator, 'standalone', { value: false });
      Object.defineProperty(navigator, 'maxTouchPoints', { value: 5 });
      const canvas = Object.assign(document.createElement('canvas'), { width: 180, height: 180 });
      document.head.append(Object.assign(document.createElement('link'), { rel: 'apple-touch-icon', href: canvas.toDataURL() }));
    }
    await (await import('/kit/js/splash.js')).initSplash();
    return Promise.all([...document.querySelectorAll('[rel="apple-touch-startup-image"]')].map(async (l) => {
      const img = Object.assign(new Image(), { src: l.href });
      await img.decode();
      return [img.width > img.height, l.media.includes('landscape')];
    }));
  }, apple);
  expect(await run(false)).toEqual([]);
  expect(await run(true)).toEqual([[false, false], [true, true]]);
});

test('Doppeltipp auf die Lupe öffnet die Suche und wählt das Feld aus', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: phone, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await me(page);
  const lens = page.locator('.bottom-nav a[data-tab="suche"]');
  const input = page.getByRole('searchbox');
  await page.goto('/#/mehr');
  await lens.tap();
  await expect(input).toBeVisible();
  // Ein Tipp allein öffnet keine Tastatur, sie würde die halbe Seite verdecken.
  await expect(input).not.toBeFocused();
  await lens.tap();
  await expect(input).toBeFocused();
  await page.keyboard.type('werk');
  await expect(page).toHaveURL(/#\/suche\?q=werk$/);

  // Ist die Suche schon offen, bleibt die Eingabe stehen und wird beim Tippen ersetzt.
  await input.blur();
  await lens.tap();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('werk');
  await page.keyboard.type('hintergrund');
  await expect(input).toHaveValue('hintergrund');

  // Ohne Pause dazwischen, von einer anderen Seite aus.
  await page.goto('/#/statistik');
  await expect(input).toHaveCount(0);
  await lens.tap();
  await lens.tap();
  await expect(input).toBeFocused();
  await context.close();
});
