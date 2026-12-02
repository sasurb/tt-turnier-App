import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { ADMIN } from './einrichten';

test('GPT-Navigation und erreichbare Bereiche auf jedem Gerät', async ({ page }, info) => {
  await page.route(/api\/index\.php/, (r) => r.fulfill({ status: 404, json: { fehler: 'nicht_gefunden' } }));
  await page.goto('./');
  await page.getByTestId('neues-turnier').click();
  await page.getByLabel('Name des Turniers').fill('GPT Designprüfung');
  await page.getByLabel(/^Dein Name/).fill('Testleitung');
  await page.getByRole('button', { name: 'Turnier anlegen' }).click();
  const nav = page.getByRole('navigation', { name: 'Bereiche' });
  await expect(nav).toBeVisible();
  const bereiche = await nav.locator('a[data-bereich]').evaluateAll((as) => as.map((a) => a.getAttribute('data-bereich')!));
  expect(bereiche).toContain('spiele');
  expect(bereiche).toContain('teilnehmer');
  expect(bereiche).toContain('konkurrenzen');
  expect(bereiche).toContain('einstellungen');
  const ordner = 'bilder/' + info.project.name;
  mkdirSync(ordner, { recursive: true });
  for (const bereich of bereiche) {
    const link = nav.locator('a[data-bereich="' + bereich + '"]');
    const mehr = nav.getByRole('button', { name: 'Mehr', exact: true });
    if (!(await link.isVisible()) && await mehr.isVisible()) {
      await mehr.scrollIntoViewIfNeeded();
      await mehr.click();
    }
    await expect(link).toBeVisible();
    await link.click();
    await expect(link).toHaveAttribute('aria-current', 'page');
    await expect(nav).toHaveCSS('background-color', 'rgb(20, 36, 58)');
    await expect(link).toHaveCSS('background-color', 'rgb(37, 99, 235)');
    const ziele = await nav.locator('a:visible, button:visible').evaluateAll((els) => els.map((e) => {
      const r = e.getBoundingClientRect();
      return { w: r.width, h: r.height };
    }));
    expect(ziele.every((r) => r.w >= 44 && r.h >= 44)).toBe(true);
    const ueber = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(ueber, 'Seitenüberlauf in ' + bereich).toBeLessThanOrEqual(1);
    await page.screenshot({path: ordner + '/gpt-navigation-' + bereich + '.png', fullPage:true});
  }
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-farbschema', 'dunkel');
  await expect(nav).toHaveCSS('background-color', 'rgb(20, 36, 58)');
});

test('GPT-Formulare: Assistent auf kleinen und großen Geräten in beiden Farbschemata', async ({ page }, info) => {
  await page.route(/api\/index\.php/, (r) => r.fulfill({ status: 404, json: { fehler: 'nicht_gefunden' } }));
  await page.goto('./');
  await page.getByTestId('neues-turnier').click();
  const ass = page.getByTestId('assistent');
  await expect(ass.getByTestId('assistent-schritt')).toContainText('Schritt 1 von 8');
  if (info.project.name === 'handy') await page.setViewportSize({ width: 320, height: 640 });
  await expect(ass.locator('.assistent-kopf')).toHaveCSS('background-color', 'rgb(20, 36, 58)');
  await expect(ass.locator('.etappen .aktuell')).toHaveCount(1);
  await expect(ass.locator('.etappen .erreicht')).toHaveCount(1);
  await ass.getByTestId('assistent-weiter').click();
  await expect(ass.getByRole('alert')).toBeVisible();
  await page.getByLabel('Name des Turniers').fill('GPT Designprüfung Formular');
  const ordner = 'bilder/' + info.project.name;
  mkdirSync(ordner, { recursive: true });
  for (const schema of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: schema });
    await expect(page.locator('html')).toHaveAttribute('data-farbschema', schema === 'dark' ? 'dunkel' : 'hell');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    const zuKlein = await ass.locator('button:visible:not(.knopf-hilfe)').evaluateAll(els => els.filter(e => e.getBoundingClientRect().height < 44).length);
    expect(zuKlein).toBe(0);
    await page.screenshot({path: ordner + '/gpt-assistent-' + schema + '.png', fullPage:true});
  }
  await ass.getByTestId('assistent-weiter').click();
  await expect(ass.locator('.etappen .erreicht')).toHaveCount(2);
  await expect(ass.getByTestId('art-einzel')).toBeChecked();
  await ass.getByTestId('art-doppel').check();
  await expect(ass.getByTestId('art-doppel')).toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({path: ordner + '/gpt-assistent-auswahl.png', fullPage:true});
  await ass.getByRole('button', { name: 'Zurück', exact: true }).click();
  await expect(page.getByLabel('Name des Turniers')).toHaveValue('GPT Designprüfung Formular');
  await expect(ass.locator('.etappen .erreicht')).toHaveCount(1);
});

test('GPT-Konto und Verwaltung: echtes lokales Admin-Konto, responsive Ansichten', async ({ page }, info) => {
  await page.goto('./#/anmelden');
  await page.getByLabel('E-Mail').fill(ADMIN.email);
  await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.passwort);
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
  await page.getByRole('button', { name: 'Konto-Menü' }).click();
  await page.getByRole('menuitem', { name: 'Mein Konto', exact: true }).click();
  const profil = page.getByTestId('konto-profil');
  await expect(profil).toContainText(ADMIN.email);
  await expect(profil).toHaveCSS('background-color', 'rgb(20, 36, 58)');
  if (info.project.name === 'handy') await page.setViewportSize({ width: 320, height: 640 });
  const ordner = 'bilder/' + info.project.name;
  mkdirSync(ordner, { recursive: true });
  const layout = async () => {
    const ueber = await page.evaluate(() => {
      const w = document.documentElement.clientWidth;
      const elemente = Array.from(document.querySelectorAll('body *')).filter(e => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.right > w + 1 && getComputedStyle(e).position !== 'fixed';
      }).slice(0,12).map(e => ({ tag:e.tagName, klasse:e.getAttribute('class'), rechts:Math.round(e.getBoundingClientRect().right) }));
      return {px:document.documentElement.scrollWidth-w, elemente};
    });
    expect(ueber.px, JSON.stringify(ueber.elemente)).toBeLessThanOrEqual(1);
  };
  await layout();
  await page.screenshot({path: ordner + '/gpt-konto-hell.png', fullPage:true});
  await profil.getByRole('link', {name:'Zur Verwaltung'}).click();
  const konten = page.getByTestId('admin-konten');
  await expect(konten).toContainText(ADMIN.email);
  await expect(page.getByTestId('verwaltung-kopf')).toHaveCSS('background-color', 'rgb(20, 36, 58)');
  await layout();
  await page.screenshot({path: ordner + '/gpt-verwaltung-hell.png', fullPage:true});
  await page.getByText('Konto für jemanden anlegen', {exact:true}).click();
  await expect(page.getByLabel('Start-Passwort (mind. 8 Zeichen)')).toBeVisible();
  await page.emulateMedia({colorScheme:'dark'});
  await expect(page.locator('html')).toHaveAttribute('data-farbschema', 'dunkel');
  await layout();
  await page.screenshot({path: ordner + '/gpt-verwaltung-dunkel.png', fullPage:true});
  await page.goto('./#/konto');
  await expect(profil).toContainText(ADMIN.email);
  await layout();
  await page.screenshot({path: ordner + '/gpt-konto-dunkel.png', fullPage:true});
});

test('GPT-Formularraster: Datum und Hallenangaben exakt ausgerichtet', async ({ page }, info) => {
  await page.route(/api\/index\.php/, (r) => r.fulfill({ status: 404, json: { fehler: 'nicht_gefunden' } }));
  await page.goto('./');
  await page.getByTestId('neues-turnier').click();
  const ass = page.getByTestId('assistent');
  await expect(ass.locator('#d')).toBeVisible();
  const ordner = 'bilder/' + info.project.name;
  mkdirSync(ordner, { recursive: true });
  for (const width of [320, 597, 820, 1280]) {
    await page.setViewportSize({width, height: 900});
    for (const [a,b] of [['#d','#ed'],['#ort','#ti']]) {
      const first = await ass.locator(a).boundingBox();
      const second = await ass.locator(b).boundingBox();
      expect(first).not.toBeNull();
      expect(second).not.toBeNull();
      if (width <= 420) {
        expect(second!.y).toBeGreaterThan(first!.y);
      } else {
        expect(Math.abs(first!.y - second!.y), a + ' und ' + b + ' bei ' + width).toBeLessThanOrEqual(1);
        expect(Math.abs(first!.height - second!.height)).toBeLessThanOrEqual(1);
        expect(second!.x).toBeGreaterThan(first!.x);
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({path: ordner + '/gpt-feldraster-' + width + '.png', fullPage:true});
  }
});
