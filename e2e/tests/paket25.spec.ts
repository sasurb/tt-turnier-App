import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { ADMIN } from './einrichten';
import { angabenSetzen, kassierenEinschalten, reiterOeffnen } from './hilfen';

/**
 * Paket 0.25: „Startgeld kassieren“ je Turnier. Ohne Haken ist das Startgeld der Konkurrenzen nur ein Hinweis: Bereich
 * „Check-in“ ohne €-Knopf, Beträge, Quittungen und Siegprämien, Druck als Check-in-Liste. Mit Haken stehen alle €-Knöpfe
 * einer Spalte genau untereinander – egal wie lang Name und Verein sind.
 */

async function bild(page: Page, name: string) {
  const ordner = `bilder/${test.info().project.name}`;
  mkdirSync(ordner, { recursive: true });
  await page.screenshot({ path: `${ordner}/${name}.png`, fullPage: true });
}

async function layoutPruefen(page: Page, bereich: Locator) {
  const breit = await page.evaluate(() => document.scrollingElement!.scrollWidth - document.scrollingElement!.clientWidth);
  expect(breit, 'waagerechter Scrollbalken').toBeLessThanOrEqual(1);
  const zuKlein = await bereich.locator('button:visible:not(.knopf-hilfe), select:visible, a.knopf:visible, input:not([type=checkbox]):not([type=radio]):visible').evaluateAll((els) =>
    els
      .filter((e) => {
        const r = e.getBoundingClientRect();
        return r.height > 0 && r.width > 0 && (r.height < 44 || r.width < 44);
      })
      .map((e) => `${e.tagName} ${(e.textContent ?? '').trim().slice(0, 30)} ${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)}px`),
  );
  expect(zuKlein, 'Touch-Ziele unter 44 px').toEqual([]);
}

test('0.25: Startgeld nur als Hinweis oder kassieren, €-Knöpfe untereinander', async ({ page }, info) => {
  const geraet = info.project.name;
  const fehler: string[] = [];
  page.on('pageerror', (e) => fehler.push(e.message));
  await page.goto('./#/anmelden');
  await page.getByLabel('E-Mail').fill(ADMIN.email);
  await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.passwort);
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await page.getByTestId('neues-turnier').click();
  await page.getByLabel('Name des Turniers').fill(`Startgeld ${geraet}`);
  await page.getByRole('button', { name: 'Turnier anlegen' }).click();
  await expect(page.getByText('Verbunden')).toBeVisible();
  await angabenSetzen(page, { tische: '2' });

  // Namen und Vereine sehr unterschiedlich lang
  await page.getByRole('button', { name: '+ Neuer Teilnehmer' }).click();
  const namen: [string, string, string][] = [
    ['Bo', 'Ek', ''],
    ['Maximiliane-Charlotte', 'Schwarzenberg-Hohenstein', 'Turn- und Sportverein Grün-Weiß Kaltenkirchen von 1921 e. V.'],
    ['Ida', 'Lund', 'TTC Husum'],
    ['Friedrich', 'Petersen', 'SV Schleswig'],
  ];
  for (const [v, n, ve] of namen) {
    await page.getByLabel('Vorname').fill(v);
    await page.getByLabel('Nachname').fill(n);
    await page.getByLabel('Verein', { exact: true }).fill(ve);
    await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
    await expect(page.getByText(`${v} ${n} ✓`)).toBeVisible();
  }
  await reiterOeffnen(page, 'Konkurrenzen');
  await page.getByLabel('Name', { exact: true }).fill('Offene Klasse');
  await page.getByLabel(/Jeder gegen jeden/).check();
  await page.getByTestId('startgeld').fill('7');
  await page.getByRole('button', { name: 'Konkurrenz anlegen' }).click();
  const konk = page.getByTestId('konkurrenz').filter({ hasText: 'Offene Klasse' });
  await konk.getByRole('button', { name: /Angezeigte melden/ }).click();
  await expect(konk.getByRole('heading', { name: /Meldungen \(4\)/ })).toBeVisible();

  /* ---------- Ohne Haken: nur Check-in ---------- */
  await reiterOeffnen(page, 'Check-in');
  await expect(page.locator('main h2').first()).toContainText('Check-in');
  await expect(page.getByTestId('kasse-fehlen')).toHaveText('4 fehlen');
  await expect(page.getByTestId('checkin')).toHaveCount(4);
  await expect(page.getByTestId('kassieren')).toHaveCount(0);
  await expect(page.getByTestId('kasse-betraege')).toHaveCount(0);
  await expect(page.getByTestId('kasse-praemien')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Offen', exact: true })).toHaveCount(0);
  await expect(page.getByTestId('kasse-liste')).not.toContainText('7,00');
  await expect(page.getByTestId('kasse-druck')).toHaveText('Check-in-Liste drucken');
  await page.getByTestId('kasse-liste').locator('li', { hasText: 'Lund, Ida' }).getByTestId('checkin').click();
  await expect(page.getByTestId('kasse-fehlen')).toHaveText('3 fehlen');
  await layoutPruefen(page, page.locator('main'));
  await bild(page, '25-nur-checkin');

  // Druck: Check-in-Liste ohne Beträge, keine Quittungen
  await page.getByTestId('kasse-druck').click();
  await expect(page.getByTestId('druck-checkinliste')).toBeVisible();
  await expect(page.getByTestId('druck-checkinliste')).not.toContainText('€');
  await expect(page.getByTestId('druck-art').locator('option', { hasText: 'Quittungen' })).toHaveCount(0);
  await expect(page.getByTestId('druck-art').locator('option', { hasText: 'Check-in-Liste' })).toHaveCount(1);
  await bild(page, '25-druck-checkinliste');
  await page.getByRole('link', { name: /Zurück/ }).first().click();

  // Einstellungen: ohne Haken kein Formular für Quittungen
  await reiterOeffnen(page, 'Einstellungen');
  await expect(page.getByTestId('startgeld-kassieren')).not.toBeChecked();
  await expect(page.getByTestId('kassieren-aus')).toBeVisible();
  await expect(page.getByTestId('kasse-einstellungen')).toHaveCount(0);

  /* ---------- Mit Haken: Kasse mit €-Knopf, Beträgen und Siegprämien ---------- */
  await kassierenEinschalten(page);
  await expect(page.getByTestId('kasse-einstellungen')).toBeVisible();
  await expect(page.getByTestId('kassieren-ohne-betrag')).toHaveCount(0);
  await layoutPruefen(page, page.getByTestId('kasse-einstellungen'));
  await bild(page, '25-einstellungen-kassieren');

  await reiterOeffnen(page, 'Kasse & Check-in');
  await expect(page.locator('main h2').first()).toContainText('Kasse & Check-in');
  await expect(page.getByTestId('kassieren')).toHaveCount(4);
  await expect(page.getByTestId('kasse-betraege')).toBeVisible();
  await expect(page.getByTestId('kasse-druck')).toHaveText('Kassenliste drucken');
  await expect(page.getByTestId('kasse-liste').locator('li', { hasText: 'Ek, Bo' })).toContainText('Offen: 7,00 €');

  // Alle €-Knöpfe einer Spalte stehen genau untereinander (gleiche linke und rechte Kante)
  const spalten = page.getByTestId('kasse-liste').locator('> ul');
  for (let i = 0; i < (await spalten.count()); i++) {
    const kanten = await spalten.nth(i).getByTestId('kassieren').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; }));
    for (const k of kanten) expect(k, `Spalte ${i + 1}: €-Knöpfe untereinander`).toEqual(kanten[0]);
    // ganz rechts in der Zeile
    const rechts = await spalten.nth(i).evaluate((ul) => Math.round(ul.getBoundingClientRect().right));
    expect(Math.abs(kanten[0]![1] - rechts), '€-Knopf am rechten Rand').toBeLessThanOrEqual(2);
  }
  await expect(page.getByTestId('kassieren').first()).toHaveAccessibleName(/Startgeld kassieren:/);
  const zeile = page.getByTestId('kasse-liste').locator('li', { hasText: 'Ek, Bo' });
  await zeile.getByTestId('kassieren').click();
  await zeile.getByTestId('kasse-buchen').click();
  await expect(zeile).toContainText('✓ Bezahlt 7,00 €');
  await layoutPruefen(page, page.locator('main'));
  await bild(page, '25-kasse-kassieren');

  // Druck: jetzt Kassenliste und Quittungen
  await page.getByTestId('kasse-druck').click();
  await expect(page.getByTestId('druck-art').locator('option', { hasText: 'Quittungen' })).toHaveCount(1);
  await expect(page.getByTestId('druck-checkinliste')).toHaveCount(0);
  await page.getByRole('link', { name: /Zurück/ }).first().click();

  /* ---------- Wieder aus: Buchungen bleiben, Ansicht nur Check-in ---------- */
  await reiterOeffnen(page, 'Einstellungen');
  await page.getByTestId('startgeld-kassieren').uncheck();
  await expect(page.getByText('Startgeld wird nicht mehr kassiert – nur noch Check-in.')).toBeVisible();
  await reiterOeffnen(page, 'Check-in');
  await expect(page.getByTestId('kassieren')).toHaveCount(0);
  await kassierenEinschalten(page);
  await reiterOeffnen(page, 'Kasse & Check-in');
  await expect(page.getByTestId('kasse-liste').locator('li', { hasText: 'Ek, Bo' })).toContainText('✓ Bezahlt 7,00 €');
  expect(fehler).toEqual([]);
});
