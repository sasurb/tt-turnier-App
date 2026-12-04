import { expect, test } from '@playwright/test';
import { ADMIN } from './einrichten';
import { reiterOeffnen, teilnehmerTab } from './hilfen';

test('Backlog 2: Ansichtslink, Anmeldelinks und Freigabe an beiden Einstellorten', async ({ browser, page }, info) => {
  await page.goto('./#/anmelden');
  await page.getByLabel('E-Mail').fill(ADMIN.email);
  await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.passwort);
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
  await page.getByTestId('neues-turnier').click();
  await page.getByLabel('Name des Turniers').fill(`Backlog Anmeldung ${info.project.name}`);
  const morgen = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);
  await page.getByLabel('Startdatum', { exact: true }).fill(morgen);
  await page.getByRole('button', { name: 'Turnier anlegen' }).click();
  await expect(page.getByText('Verbunden')).toBeVisible();

  await reiterOeffnen(page, 'Konkurrenzen');
  for (const name of ['Einzel Blau', 'Einzel Rot']) {
    const feld = page.getByLabel('Name', { exact: true });
    if (!(await feld.isVisible())) await page.getByRole('button', { name: /Neue Konkurrenz/ }).click();
    await feld.fill(name);
    await page.getByRole('button', { name: 'Konkurrenz anlegen' }).click();
    await expect(page.getByTestId('konkurrenz').filter({ hasText: name })).toBeVisible();
  }
  await reiterOeffnen(page, /^Teilnehmer/);
  await teilnehmerTab(page, /Online-Anmeldungen/);
  const anm = page.getByTestId('abschnitt-anmeldungen');
  await expect(anm.getByTestId('anmeldung-status')).toBeVisible();
  const oeffnen = anm.getByTestId('anmeldung-oeffnen');
  if (!(await oeffnen.isVisible())) await anm.getByText('Einrichten', { exact: true }).click();
  await oeffnen.click();
  await expect(anm.getByTestId('anmeldung-status')).toHaveText('Anmeldung geöffnet');

  await reiterOeffnen(page, 'Zugänge');
  const blau = page.getByLabel('Online-Anmeldung für Einzel Blau');
  const rot = page.getByLabel('Online-Anmeldung für Einzel Rot');
  await expect(blau).toBeChecked();
  await expect(rot).toBeChecked();
  await blau.uncheck();
  await expect(blau).not.toBeChecked();
  await reiterOeffnen(page, 'Konkurrenzen');
  await expect(blau).not.toBeChecked();
  await expect(rot).toBeChecked();
  await rot.uncheck();
  await blau.check();
  await expect(blau).toBeChecked();
  await reiterOeffnen(page, 'Zugänge');
  await expect(blau).toBeChecked();
  await expect(rot).not.toBeChecked();

  const ansehen = await page.getByTestId('teilen-link').getByRole('textbox').inputValue();
  const anmelden = await page.getByTestId('teilen-anmeldung').getByRole('textbox').inputValue();
  expect(ansehen).not.toEqual(anmelden);
  await page.getByTestId('anmeldungsfreigaben').screenshot({ path: `bilder/${info.project.name}/backlog2-freigaben.png` });

  const zuschauer = await browser.newContext({ ...info.project.use });
  try {
    const gast = await zuschauer.newPage();
    await gast.goto(ansehen);
    const anmeldung = gast.getByTestId('oeffentliche-anmeldung');
    await expect(anmeldung.getByRole('link', { name: 'Einzelanmeldung' })).toBeVisible();
    await anmeldung.getByRole('link', { name: /Sammelanmeldung/ }).click();
    await expect(gast).toHaveURL(/\/gruppe$/);
    await expect(gast.getByTestId('meldung-art-gruppe')).toBeChecked();
    await gast.goto(anmelden);
    await expect(gast.getByRole('checkbox', { name: /Einzel Blau/ })).toBeVisible();
    await expect(gast.getByRole('checkbox', { name: /Einzel Rot/ })).toHaveCount(0);
    await gast.getByLabel('Vorname', { exact: true }).fill('Elli');
    await gast.getByLabel('Nachname', { exact: true }).fill('Ohne Mail');
    await gast.getByTestId('meldung-volljaehrig').check();
    await gast.getByTestId('meldung-datenschutz').check();
    await gast.getByTestId('meldung-senden').click();
    await expect(gast.getByTestId('meldung-jetzt-bestaetigen')).toBeVisible();
    await expect(gast.getByText('Bitte bestätige die Anmeldung direkt hier.')).toBeVisible();
    await gast.getByTestId('meldung-jetzt-bestaetigen').click();
    await expect(gast.getByTestId('meldung-bestaetigt')).toBeVisible();

    await gast.goto(anmelden.replace(/\/einzel$/, '') + '/gruppe');
    const formular = gast.getByTestId('gruppen-meldung');
    await formular.getByLabel('Vorname', { exact: true }).first().fill('Mara');
    await formular.getByLabel('Nachname', { exact: true }).first().fill('Mannschaftsleitung');
    await formular.getByLabel('Verein', { exact: true }).fill('TTC Blau');
    await formular.getByTestId('g-person-neu').click();
    for (const [i, vorname] of ['Tim', 'Tina', 'Tom'].entries()) {
      await formular.getByTestId('g-vorname').nth(i).fill(vorname);
      await formular.getByTestId('g-nachname').nth(i).fill('Test');
      await formular.getByRole('checkbox', { name: vorname + ' Test' }).check();
    }
    await formular.getByTestId('g-volljaehrig').check();
    await formular.getByTestId('g-eltern').check();
    await formular.getByTestId('g-datenschutz').check();
    await formular.getByTestId('g-senden').click();
    await gast.getByTestId('meldung-jetzt-bestaetigen').click();
    await expect(gast.getByTestId('meldung-bestaetigt')).toBeVisible();
    await expect(gast.getByTestId('meldung-stand').getByRole('listitem')).toHaveCount(3);
    await expect(gast.getByTestId('meldung-stand')).toContainText('Einzel Blau');
  } finally {
    await zuschauer.close();
  }
});
