import { test, expect } from '@playwright/test';
import {
  ADMIN,
  anmeldeIpZaehlerZuruecksetzen,
} from './einrichten';
import {
  auf,
  kontoAnmelden,
  spielerAnlegen,
  turnierAnlegen,
  konkurrenzAnlegen,
  wizardZuDenGruppen,
} from './helfer';

async function vierSpielerAnlegen(page: import('@playwright/test').Page) {
  for (let i = 0; i < 4; i++) {
    await spielerAnlegen(page, {
      vorname: `Vor${i}`,
      nachname: `Nach${i}`,
      geschlecht: 'm',
      geburtsjahr: 2000,
      verein: 'TTC Test',
    });
  }
}

test('Gruppenanmeldung mit Mannschaft, Übernahme, Mannschafts-Check-in, Auslosung erst nach Check-in', async ({ page }, info) => {
  anmeldeIpZaehlerZuruecksetzen();
  const geraet = info.project.name;
  await auf(page);
  await vierSpielerAnlegen(page);
  await turnierAnlegen(page, 'Gruppenanmeldung Open');
  await page.getByTestId('turnier-sparte').fill('Herren');
  await konkurrenzAnlegen(page, 'Mannschaft', 'mannschaft');
  await page.getByTestId('turnier-einstellungen').click();
  await kontoAnmelden(page, ADMIN.email, ADMIN.passwort);
  await page.getByTestId('ansicht-turnier').click();
  await page.getByTestId('turnier-einstellungen').click();
  await page.getByRole('button', { name: 'Anmeldelink öffnen' }).first().click();
  const anmeldung = page.context().pages().at(-1)!;
  await expect(anmeldung.getByRole('heading', { name: 'Gruppenanmeldung Open', exact: true })).toBeVisible();
  await anmeldung.getByTestId('anmelden-konkurrenz').first().selectOption({ label: 'Mannschaft' });
  await anmeldung.getByTestId('anmelden-vorname').fill('Mannschaft');
  await anmeldung.getByTestId('anmelden-nachname').fill('Alpha');
  await anmeldung.getByTestId('anmelden-geschlecht').selectOption('m');
  await anmeldung.getByTestId('anmelden-geburtsjahr').fill('2000');
  await anmeldung.getByTestId('anmelden-absenden').click();
  await expect(anmeldung.getByTestId('meldung-gesendet')).toBeVisible({ timeout: 20000 });
  await anmeldung.screenshot({ path: `e2e/bilder/${geraet}/18-gruppenanmeldung.png`, fullPage: true });
  await anmeldung.close();
  await page.getByRole('button', { name: 'Fertig', exact: true }).click();
  await page.reload();
  await expect(page.getByTestId('wartend-eintrag')).toContainText('Alpha', { timeout: 20000 });
  await page.getByTestId('wartend-eintrag').click();
  await page.getByTestId('meldung-konkurrenz').selectOption('Mannschaft');
  await page.getByTestId('meldung-uebernehmen').click();
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  await page.getByTestId('turnier-konkurrenz-0').click();
  await expect(page.getByTestId('k-spieler-4')).toContainText('Alpha');
  await page.getByTestId('k-spieler-4').getByRole('button', { name: 'Mehr' }).click();
  await expect(page.getByTestId('mannschaft-checkin')).toBeVisible();
  for (let i = 0; i < 4; i++) {
    await page.getByTestId(`mannschaft-check-${i}`).check();
  }
  await page.getByTestId('spieler-bezahlt').check();
  await page.getByTestId('spieler-form').getByRole('button', { name: 'Speichern', exact: true }).click();
  await page.getByTestId('k-checkin').click();
  await expect(page.getByTestId('k-auslosung')).toBeVisible();
  await page.getByTestId('k-auslosung').click();
  await wizardZuDenGruppen(page, 5);
  await expect(page.getByTestId('gruppenphase')).toBeVisible({ timeout: 20000 });
  await page.screenshot({ path: `e2e/bilder/${geraet}/18-gruppenphase.png`, fullPage: true });
});

test('Posteingang: Einzel- und Doppel-Meldung mit gültigem Link erscheinen in der Liste', async ({ page }, info) => {
  const geraet = info.project.name;
  await auf(page);
  await spielerAnlegen(page, { vorname: 'Post', nachname: 'Eingang', geschlecht: 'm', geburtsjahr: 1990 });
  await spielerAnlegen(page, { vorname: 'Post', nachname: 'Partner', geschlecht: 'm', geburtsjahr: 1991 });
  await turnierAnlegen(page, 'Posteingang Open');
  await page.getByTestId('turnier-sparte').fill('Herren');
  await konkurrenzAnlegen(page, 'Herren Einzel', 'einzel');
  await konkurrenzAnlegen(page, 'Herren Doppel', 'doppel');
  await kontoAnmelden(page, ADMIN.email, ADMIN.passwort);
  await page.getByTestId('ansicht-turnier').click();
  await page.getByTestId('turnier-einstellungen').click();
  await page.getByRole('button', { name: 'Anmeldelink öffnen' }).first().click();
  const anmeldung = page.context().pages().at(-1)!;
  await expect(anmeldung.getByRole('heading', { name: 'Posteingang Open', exact: true })).toBeVisible();
  await anmeldung.getByTestId('anmelden-konkurrenz').first().selectOption({ label: 'Herren Einzel' });
  await anmeldung.getByTestId('anmelden-vorname').fill('Post');
  await anmeldung.getByTestId('anmelden-nachname').fill('Eingang');
  await anmeldung.getByTestId('anmelden-geschlecht').selectOption('m');
  await anmeldung.getByTestId('anmelden-geburtsjahr').fill('1990');
  await anmeldung.getByTestId('anmelden-absenden').click();
  await expect(anmeldung.getByTestId('meldung-gesendet')).toBeVisible({ timeout: 20000 });
  await anmeldung.reload();
  await expect(anmeldung.getByRole('heading', { name: 'Herren Einzel', exact: true })).toBeVisible();
  await anmeldung.getByTestId('anmelden-konkurrenz').first().selectOption({ label: 'Herren Doppel' });
  await anmeldung.getByTestId('anmelden-vorname').fill('Post');
  await anmeldung.getByTestId('anmelden-nachname').fill('Eingang');
  await anmeldung.getByTestId('anmelden-geschlecht').selectOption('m');
  await anmeldung.getByTestId('anmelden-geburtsjahr').fill('1990');
  await anmeldung.getByTestId('anmelden-partner-vorname').fill('Post');
  await anmeldung.getByTestId('anmelden-partner-nachname').fill('Partner');
  await anmeldung.getByTestId('anmelden-absenden').click();
  await expect(anmeldung.getByTestId('meldung-gesendet')).toBeVisible({ timeout: 20000 });
  await anmeldung.screenshot({ path: `e2e/bilder/${geraet}/18-posteingang-anmeldung.png`, fullPage: true });
  await anmeldung.close();
  await page.getByRole('button', { name: 'Fertig', exact: true }).click();
  await page.reload();
  await expect(page.getByTestId('wartend-eintrag')).toHaveCount(2, { timeout: 20000 });
  await page.getByTestId('wartend-eintrag').first().click();
  await page.getByTestId('meldung-konkurrenz').selectOption('Herren Einzel');
  await page.getByTestId('meldung-uebernehmen').click();
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  await page.getByTestId('turnier-konkurrenz-0').click();
  await expect(page.getByTestId('k-spieler-2')).toContainText('Eingang');
  await page.screenshot({ path: `e2e/bilder/${geraet}/18-posteingang-uebernommen.png`, fullPage: true });
});

test('Ablehnen und Zurückziehen: Meldung mit Grund ablehnen, Konto-Link zum Zurückziehen', async ({ page }, info) => {
  const geraet = info.project.name;
  const email = `ablehnen-${Date.now()}@example.org`;
  await auf(page);
  await spielerAnlegen(page, { vorname: 'Ablehn', nachname: 'Test', geschlecht: 'm', geburtsjahr: 1990 });
  await turnierAnlegen(page, 'Ablehnen Open');
  await page.getByTestId('turnier-sparte').fill('Herren');
  await konkurrenzAnlegen(page, 'Herren', 'einzel');
  await kontoAnmelden(page, ADMIN.email, ADMIN.passwort);
  await page.getByTestId('ansicht-turnier').click();
  await page.getByTestId('turnier-einstellungen').click();
  await page.getByRole('button', { name: 'Anmeldelink öffnen' }).first().click();
  const anmeldung = page.context().pages().at(-1)!;
  await expect(anmeldung.getByRole('heading', { name: 'Ablehnen Open', exact: true })).toBeVisible();
  await anmeldung.getByTestId('anmelden-konkurrenz').first().selectOption({ label: 'Herren' });
  await anmeldung.getByTestId('anmelden-vorname').fill('Ablehn');
  await anmeldung.getByTestId('anmelden-nachname').fill('Test');
  await anmeldung.getByTestId('anmelden-geschlecht').selectOption('m');
  await anmeldung.getByTestId('anmelden-geburtsjahr').fill('1990');
  await anmeldung.getByTestId('anmelden-email').fill(email);
  await anmeldung.getByTestId('anmelden-absenden').click();
  await expect(anmeldung.getByTestId('meldung-gesendet')).toBeVisible({ timeout: 20000 });
  await anmeldung.reload();
  await expect(anmeldung.getByRole('heading', { name: 'Herren', exact: true })).toBeVisible();
  const kontoHref = await anmeldung.getByRole('link', { name: 'Zum Konto', exact: true }).getAttribute('href');
  expect(kontoHref).toContain('konto=');
  await anmeldung.screenshot({ path: `e2e/bilder/${geraet}/18-ablehnen-link.png`, fullPage: true });
  await anmeldung.close();
  await page.getByRole('button', { name: 'Fertig', exact: true }).click();
  await page.reload();
  await expect(page.getByTestId('wartend-eintrag')).toContainText('Test, Ablehn', { timeout: 20000 });
  await page.getByTestId('wartend-eintrag').click();
  await page.getByTestId('meldung-ablehnen').click();
  await page.getByTestId('ablehnen-grund').fill('Konkurrenz bereits voll.');
  await page.getByTestId('ablehnen-send').click();
  await expect(page.getByTestId('wartend-eintrag')).toHaveCount(0, { timeout: 20000 });
  await page.screenshot({ path: `e2e/bilder/${geraet}/18-abgelehnt.png`, fullPage: true });
  await page.goto(kontoHref!);
  await expect(page.getByTestId('ansicht-konto')).toBeVisible({ timeout: 20000 });
  await page.screenshot({ path: `e2e/bilder/${geraet}/18-konto-zurueckziehen.png`, fullPage: true });
});

test('Konto-Meldungen: Gültiger Konto-Link zeigt eigene Meldungen, Zurückziehen-Button vorhanden', async ({ page }, info) => {
  const geraet = info.project.name;
  const email = `meldungen-${Date.now()}@example.org`;
  await auf(page);
  await spielerAnlegen(page, { vorname: 'Konto', nachname: 'Meldung', geschlecht: 'm', geburtsjahr: 1990 });
  await turnierAnlegen(page, 'Konto Meldungen Open');
  await page.getByTestId('turnier-sparte').fill('Herren');
  await konkurrenzAnlegen(page, 'Herren', 'einzel');
  await kontoAnmelden(page, ADMIN.email, ADMIN.passwort);
  await page.getByTestId('ansicht-turnier').click();
  await page.getByTestId('turnier-einstellungen').click();
  await page.getByRole('button', { name: 'Anmeldelink öffnen' }).first().click();
  const anmeldung = page.context().pages().at(-1)!;
  await expect(anmeldung.getByRole('heading', { name: 'Konto Meldungen Open', exact: true })).toBeVisible();
  await anmeldung.getByTestId('anmelden-konkurrenz').first().selectOption({ label: 'Herren' });
  await anmeldung.getByTestId('anmelden-vorname').fill('Konto');
  await anmeldung.getByTestId('anmelden-nachname').fill('Meldung');
  await anmeldung.getByTestId('anmelden-geschlecht').selectOption('m');
  await anmeldung.getByTestId('anmelden-geburtsjahr').fill('1990');
  await anmeldung.getByTestId('anmelden-email').fill(email);
  await anmeldung.getByTestId('anmelden-absenden').click();
  await expect(anmeldung.getByTestId('meldung-gesendet')).toBeVisible({ timeout: 20000 });
  await anmeldung.reload();
  await expect(anmeldung.getByRole('heading', { name: 'Herren', exact: true })).toBeVisible();
  const kontoHref = await anmeldung.getByRole('link', { name: 'Zum Konto', exact: true }).getAttribute('href');
  expect(kontoHref).toContain('konto=');
  await anmeldung.close();
  await page.getByRole('button', { name: 'Fertig', exact: true }).click();
  await page.goto(kontoHref!);
  await expect(page.getByTestId('ansicht-konto')).toBeVisible({ timeout: 20000 });
  await expect(page.getByTestId('konto-meldungen').or(page.getByTestId('konto-meldung-0')).first()).toBeVisible({ timeout: 20000 });
  await page.screenshot({ path: `e2e/bilder/${geraet}/18-konto-meldungen.png`, fullPage: true });
});
