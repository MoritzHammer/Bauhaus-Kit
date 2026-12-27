import { expect, test } from '@playwright/test';
import { designTests } from '../tools/design.mjs';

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
  await page.goto('/#/darstellung');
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
  await page.goto('/#/darstellung');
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
  await page.goto('/#/darstellung');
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

const views = ['#/', '#/darstellung'];
designTests(test, expect, views);
test.describe('Bunt', () => {
  designTests(test, expect, views, { prepare: (page) => page.addInitScript(() => localStorage.setItem('mh_bunt', '1')) });
});
