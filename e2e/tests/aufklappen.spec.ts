import { expect, test, type Page } from '@playwright/test';
import { reiterOeffnen } from './hilfen';
import { mkdirSync } from 'node:fs';
import { ADMIN } from './einrichten';

/**
 * Paket 0.15b: Zugeklappte Konkurrenzen bleiben zu (auch nach Änderungen und Reiterwechsel),
 * und „Konkurrenzen zusammenlegen“ hat schon am Knopf eine Hilfe-ⓘ – auf Handy, Tablet und PC.
 */

async function bild(page: Page, name: string) {
  const ordner = `bilder/${test.info().project.name}`;
  mkdirSync(ordner, { recursive: true });
  await page.screenshot({ path: `${ordner}/${name}.png`, fullPage: true });
}


async function konkurrenzAnlegen(page: Page, name: string) {
  const neu = page.getByRole('button', { name: /Neue Konkurrenz/ });
  if (await neu.isVisible()) await neu.click();
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel(/Jeder gegen jeden/).check();
  await page.getByRole('button', { name: 'Konkurrenz anlegen' }).click();
  await expect(page.getByTestId('konkurrenz').filter({ hasText: name })).toBeVisible();
}

test('Konkurrenz bleibt zugeklappt, Zusammenlegen mit Hilfe', async ({ page }, info) => {
  const geraet = info.project.name;
  const fehler: string[] = [];
  page.on('pageerror', (e) => fehler.push(e.message));
  await page.goto('./#/anmelden');
  await page.getByLabel('E-Mail').fill(ADMIN.email);
  await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.passwort);
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await page.getByTestId('neues-turnier').click();
  await page.getByLabel('Name des Turniers').fill(`Aufklappen ${geraet}`);
  await page.getByLabel('Startdatum', { exact: true }).fill('2027-12-11');
  await page.getByRole('button', { name: 'Turnier anlegen' }).click();
  await expect(page.getByText('Verbunden')).toBeVisible();

  await reiterOeffnen(page, 'Konkurrenzen');
  await konkurrenzAnlegen(page, 'Herren A');
  await konkurrenzAnlegen(page, 'Herren B');

  // Hilfe-ⓘ steht direkt neben dem Knopf, nicht erst im aufgeklappten Formular
  const knopf = page.getByTestId('zusammenlegen');
  await expect(knopf).toBeVisible();
  const hilfe = page.getByTestId('zusammenlegen-hilfe').getByRole('button', { name: 'Hilfe' });
  await expect(hilfe).toBeVisible();
  await hilfe.click();
  const blase = page.getByTestId('zusammenlegen-hilfe').getByRole('tooltip');
  await expect(blase).toBeVisible();
  await expect(blase).toContainText('aus zwei Konkurrenzen eine einzige');
  // Blase ragt nicht über den Bildschirmrand (ⓘ steht am Handy ganz rechts)
  const breite = page.viewportSize()!.width;
  await expect.poll(async () => { const r = (await blase.boundingBox())!; return r.x >= 0 && r.x + r.width <= breite; }).toBe(true);
  await bild(page, 'zusammenlegen-hilfe');
  await page.keyboard.press('Escape');
  await expect(blase).toBeHidden();

  // Ab 09.12.2026: mehrere Konkurrenzen als Karteireiter – die Karte ist immer offen, die Wahl bleibt beim Reiterwechsel
  const reiter = page.getByTestId('konk-reiter');
  await expect(reiter.getByRole('tab')).toHaveCount(2);
  await reiter.getByRole('tab').filter({ hasText: 'Herren A' }).click();
  await expect(page.getByTestId('konkurrenz')).toHaveCount(1);
  await expect(page.getByTestId('konkurrenz')).toContainText('Herren A');
  await konkurrenzAnlegen(page, 'Herren C');
  await expect(reiter.getByRole('tab').filter({ hasText: 'Herren C' })).toHaveAttribute('aria-selected', 'true');
  await reiter.getByRole('tab').filter({ hasText: 'Herren B' }).click();
  await reiterOeffnen(page, /^Teilnehmer/);
  await reiterOeffnen(page, 'Konkurrenzen');
  await expect(reiter.getByRole('tab').filter({ hasText: 'Herren B' })).toHaveAttribute('aria-selected', 'true');
  await bild(page, 'konkurrenz-reiter');

  const ueber = await page.evaluate(() => document.scrollingElement!.scrollWidth - document.scrollingElement!.clientWidth);
  expect(ueber, 'waagerechter Scrollbalken').toBeLessThanOrEqual(1);
  const hoehe = await knopf.evaluate((e) => e.getBoundingClientRect().height);
  expect(hoehe).toBeGreaterThanOrEqual(44);
  expect(fehler).toEqual([]);
});
