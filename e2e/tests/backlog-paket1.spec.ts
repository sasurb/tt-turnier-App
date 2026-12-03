import { expect, test } from '@playwright/test';
import { ADMIN } from './einrichten';
import { reiterOeffnen } from './hilfen';

test('Backlog 1: drei Spieler desselben Vereins, dann Vereinswechsel im Turnier-Spielerpool', async ({ page }, info) => {
  const verein = `Testverein ${info.project.name}`;
  const anderer = `Anderer Verein ${info.project.name}`;
  await page.goto('./#/anmelden');
  await page.getByLabel('E-Mail').fill(ADMIN.email);
  await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.passwort);
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
  await page.getByTestId('neues-turnier').click();
  await page.getByLabel('Name des Turniers').fill(`Backlog 1 ${info.project.name}`);
  await page.getByRole('button', { name: 'Turnier anlegen' }).click();
  await expect(page.getByText('Verbunden')).toBeVisible();
  await page.getByRole('button', { name: '+ Neuer Teilnehmer' }).click();
  await expect(page.getByLabel('Geschlecht')).toBeVisible();
  await expect(page.getByLabel('Leistungsklasse (optional)')).toBeVisible();
  await reiterOeffnen(page, 'Spielerpool');
  await page.getByRole('button', { name: '+ Spieler anlegen' }).click();
  const vor = page.getByLabel('Vorname', { exact: true });
  const nach = page.getByLabel('Nachname', { exact: true });
  const club = page.getByLabel('Verein', { exact: true });
  const ttr = page.getByLabel('TTR-Punkte', { exact: true });
  const serie = page.getByLabel(/Weitere Spieler vom gleichen Verein/);
  const speichern = page.getByRole('button', { name: 'Hinzufügen', exact: true });
  const liste = page.getByTestId('pool-liste');
  await serie.check();
  await club.fill(verein);
  await page.getByLabel('Vereinskürzel (max. 5 Zeichen)').fill('TEST');
  await page.getByLabel('Vereinsfarbe').selectOption('#be185d');
  for (const name of ['Anna', 'Ben', 'Cem']) {
    await vor.fill(name);
    await nach.fill('Backlogtest');
    await ttr.fill('1200');
    await speichern.click();
    await expect(liste.locator('li').filter({ hasText: name + ' Backlogtest' }).filter({ hasText: verein })).toContainText('TTR 1200');
    await expect(vor).toHaveValue('');
    await expect(nach).toHaveValue('');
    await expect(ttr).toHaveValue('');
    await expect(club).toHaveValue(verein);
    await expect(page.getByLabel('Vereinskürzel (max. 5 Zeichen)')).toHaveValue('TEST');
    await expect(page.getByLabel('Vereinsfarbe')).toHaveValue('#be185d');
    await expect(vor).toBeFocused();
    await expect(serie).toBeChecked();
  }
  await club.fill(anderer);
  await vor.fill('Dora');
  await nach.fill('Backlogtest');
  await serie.uncheck();
  await speichern.click();
  await expect(vor).toHaveCount(0);
  await page.reload();
  await expect(liste.locator('li').filter({ hasText: 'Dora Backlogtest' }).filter({ hasText: anderer })).toHaveCount(1);
  for (const name of ['Anna', 'Ben', 'Cem']) {
    await expect(liste.locator('li').filter({ hasText: name + ' Backlogtest' }).filter({ hasText: verein })).toContainText('TTR 1200');
  }
});

