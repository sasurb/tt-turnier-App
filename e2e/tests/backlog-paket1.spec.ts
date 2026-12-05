import { expect, test, type Page } from '@playwright/test';
import { ADMIN } from './einrichten';
import { reiterOeffnen } from './hilfen';

async function anmelden(page: Page, zugang = ADMIN) {
  await page.goto('./#/anmelden');
  await page.getByLabel('E-Mail').fill(zugang.email);
  await page.getByLabel('Passwort', { exact: true }).fill(zugang.passwort);
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
}

async function turnierAnlegen(page: Page, name: string) {
  await page.getByTestId('neues-turnier').click();
  await page.getByLabel('Name des Turniers').fill(name);
  await page.getByRole('button', { name: 'Turnier anlegen' }).click();
  await expect(page.getByText('Verbunden')).toBeVisible();
}

test('Backlog 1: drei Spieler desselben Vereins, dann Vereinswechsel im Turnier-Spielerpool', async ({ page, context }, info) => {
  const verein = `Testverein ${info.project.name}`;
  const anderer = `Anderer Verein ${info.project.name}`;
  await anmelden(page);
  await turnierAnlegen(page, `Backlog 1 ${info.project.name}`);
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
  await page.screenshot({ path: `bilder/${info.project.name}/backlog1-spielerserie.png`, fullPage: true });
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

  const neu = await context.browser()!.newContext({ baseURL: info.project.use.baseURL });
  try {
    const anderesGeraet = await neu.newPage();
    await anmelden(anderesGeraet);
    await turnierAnlegen(anderesGeraet, `Backlog 1 Zweitgerät ${info.project.name}`);
    await anderesGeraet.getByRole('button', { name: '+ Neuer Teilnehmer' }).click();
    await anderesGeraet.getByLabel('Verein', { exact: true }).fill(verein);
    await expect(anderesGeraet.getByLabel('Vereinskürzel (max. 5 Zeichen)')).toHaveValue('TEST');
    await expect(anderesGeraet.getByLabel('Vereinsfarbe')).toHaveValue('#be185d');

    await neu.setOffline(true);
    await anderesGeraet.getByLabel('Vorname', { exact: true }).fill('Ellen');
    await anderesGeraet.getByLabel('Nachname', { exact: true }).fill('Offline');
    await anderesGeraet.getByLabel('Vereinskürzel (max. 5 Zeichen)').fill('OFF');
    await anderesGeraet.getByLabel(/Auch im Spielerpool/).uncheck();
    await anderesGeraet.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
    await expect(anderesGeraet.getByTestId('teilnehmer-eintrag').filter({ hasText: 'Ellen Offline' })).toContainText('OFF');

    const gespeichert = anderesGeraet.waitForResponse(r => r.url().includes('r=konto.einstellungen')
      && r.request().method() === 'POST' && r.ok());
    await neu.setOffline(false);
    await gespeichert;
    await page.reload();
    await page.getByRole('button', { name: '+ Spieler anlegen' }).click();
    await page.getByLabel('Verein', { exact: true }).fill(verein);
    await expect(page.getByLabel('Vereinskürzel (max. 5 Zeichen)')).toHaveValue('OFF');
  } finally {
    await neu.close();
  }
});


test('Backlog 1: zwei Leitungskonten behalten ihre Einstufung getrennt', async ({ browser, page, request }, info) => {
  const format = info.project.name;
  const api = (route: string) => `./api/index.php?r=${route}`;
  const adminAntwort = await request.post(api('login'), { data: ADMIN });
  expect(adminAntwort.ok()).toBe(true);
  const admin = { 'X-TT-Token': (await adminAntwort.json()).token };
  const b = { email: `leitung-${format}@example.org`, passwort: 'backlog-test-1234' };
  const angelegt = await request.post(api('konto.anlegen'), { data: { ...b, name: `Leitung ${format}` }, headers: admin });
  expect(angelegt.ok()).toBe(true);
  const login = await request.post(api('login'), { data: b });
  expect(login.ok()).toBe(true);
  const bedingungen = await request.post(api('konto.bedingungen'), {
    data: { zustimmung: true, volljaehrig: true }, headers: { 'X-TT-Token': (await login.json()).token },
  });
  expect(bedingungen.ok()).toBe(true);

  async function skalaOeffnen(tab: Page) {
    await reiterOeffnen(tab, 'Einstellungen');
    const skala = tab.getByTestId('skala');
    await skala.locator('summary').click();
    return skala;
  }
  async function skalaAendern(tab: Page, name: string) {
    const skala = await skalaOeffnen(tab);
    await skala.getByLabel('Name von H1').fill(name);
    await skala.getByTestId('skala-speichern').click();
    await expect(skala.getByText('Gespeichert.')).toBeVisible();
  }
  await anmelden(page);
  await turnierAnlegen(page, `Backlog Skala A ${format}`);
  const nameA = `Einstufung A ${format}`;
  const nameB = `Einstufung B ${format}`;
  await skalaAendern(page, nameA);
  const anderesKonto = await browser.newContext({ baseURL: info.project.use.baseURL });
  try {
    const tabB = await anderesKonto.newPage();
    await anmelden(tabB, b);
    await turnierAnlegen(tabB, `Backlog Skala B ${format}`);
    await skalaAendern(tabB, nameB);
    await tabB.reload();
    await expect((await skalaOeffnen(tabB)).getByLabel('Name von H1')).toHaveValue(nameB);

    await page.reload();
    const skalaA = await skalaOeffnen(page);
    await expect(skalaA.getByLabel('Name von H1')).toHaveValue(nameA);
    await skalaA.screenshot({ path: `bilder/${format}/backlog1-einstufung.png` });

    page.once('dialog', (d) => void d.accept());
    await skalaA.getByRole('button', { name: 'Standard wiederherstellen' }).click();
    await expect(skalaA.getByText('Es gelten wieder die Standardwerte.')).toBeVisible();
  } finally {
    await anderesKonto.close();
  }
});
