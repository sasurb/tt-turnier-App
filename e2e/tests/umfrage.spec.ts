import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { ADMIN } from './einrichten';
import { letzteMail, mails } from './mails';

/**
 * Fragebogen für Turnierleitungen: Kernteil, ausführlicher Teil mit Sprunglogik, Zwischenstand,
 * Kontaktwunsch mit Double-Opt-In und Widerruf, Auswertung für den Administrator.
 * Online gegen den PHP-Server (Mindestzeit in der Testkonfiguration 2 Sekunden).
 */

async function bild(page: Page, name: string) {
  const ordner = `bilder/${test.info().project.name}`;
  mkdirSync(ordner, { recursive: true });
  await page.screenshot({ path: `${ordner}/${name}.png`, fullPage: true });
}

async function layoutPruefen(page: Page, bereich?: Locator) {
  const breit = await page.evaluate(() => {
    const el = document.scrollingElement!;
    return el.scrollWidth - el.clientWidth;
  });
  expect(breit, 'waagerechter Scrollbalken').toBeLessThanOrEqual(1);
  if (!bereich) return;
  const zuKlein = await bereich
    .locator('button:visible:not(.knopf-hilfe), select:visible, a.knopf:visible, input:visible:not([type=checkbox]):not([type=radio]), label.option:visible')
    .evaluateAll((els) =>
      els.filter((e) => { const h = e.getBoundingClientRect().height; return h > 0 && h < 44; }).map((e) => `${e.tagName} ${(e.textContent ?? '').trim().slice(0, 30)} ${Math.round(e.getBoundingClientRect().height)}px`),
    );
  expect(zuKlein, 'Touch-Ziele unter 44 px').toEqual([]);
}

const opt = (page: Page, frage: string, option: string) => page.getByTestId(`opt-${frage}-${option}`);

async function weiterBisAbsenden(page: Page, antworten: (titel: string) => Promise<void>) {
  for (let i = 0; i < 15; i++) {
    const titel = (await page.getByTestId('umfrage-titel').textContent()) ?? '';
    await antworten(titel);
    if (await page.getByTestId('umfrage-absenden').isVisible()) return;
    await page.getByTestId('umfrage-weiter').click();
  }
  throw new Error('Letzter Abschnitt nicht erreicht');
}

test('Fragebogen ausführlich, Zwischenstand, Kontaktwunsch mit Bestätigung, Auswertung', async ({ page }, info) => {
  test.setTimeout(240_000);
  const geraet = info.project.name;
  const email = `interessiert-${geraet}@example.org`;
  const freitext = `Gedanken vom ${geraet}`;

  await page.goto('./#/umfrage');
  await expect(page.getByRole('heading', { name: 'Fragebogen für Turnierleitungen' })).toBeVisible();
  await layoutPruefen(page, page.getByTestId('umfrage'));
  await bild(page, 'umfrage-01-start');
  await page.getByTestId('umfrage-start').click();

  // Kernteil
  await expect(page.getByTestId('umfrage-titel')).toHaveText('Das Wichtigste in Kürze');
  await opt(page, 'rolle', 'a').click();
  await expect(opt(page, 'rolle', 'a')).toBeChecked();
  for (const o of ['a', 'b', 'j']) await opt(page, 'zeitfresser', o).click();
  // höchstens drei: weitere Optionen gesperrt
  await expect(opt(page, 'zeitfresser', 'c')).toBeDisabled();
  await page.getByTestId('frei-zeitfresser-j').fill('Urkunden von Hand');
  await opt(page, 'muss', 'c').click();
  await opt(page, 'hindernis', 'a').click();
  await opt(page, 'hindernis', 'g').click();
  await expect(opt(page, 'hindernis', 'a')).not.toBeChecked();
  await expect(opt(page, 'hindernis', 'g')).toBeChecked();
  await layoutPruefen(page, page.getByTestId('umfrage'));
  await bild(page, 'umfrage-02-kern');

  // Zwischenstand bleibt nach dem Neuladen erhalten
  await page.reload();
  await page.getByTestId('umfrage-fortsetzen').click();
  await expect(opt(page, 'rolle', 'a')).toBeChecked();
  await expect(page.getByTestId('frei-zeitfresser-j')).toHaveValue('Urkunden von Hand');

  await page.getByTestId('umfrage-ausfuehrlich').click();
  await expect(page.getByTestId('umfrage-titel')).toHaveText('Zu dir und deinen Turnieren');
  await expect(page.getByTestId('frage-helferaufgaben')).toBeVisible();
  await opt(page, 'helfer', 'a').click();
  // „Keine Helfer“ blendet die Frage nach den Aufgaben aus
  await expect(page.getByTestId('frage-helferaufgaben')).toHaveCount(0);
  await opt(page, 'arten', 'b').click();
  await opt(page, 'teilnehmer', 'd').click();
  await layoutPruefen(page, page.getByTestId('umfrage'));
  await bild(page, 'umfrage-03-turniere');

  let sahAnmeldung = false;
  await weiterBisAbsenden(page, async (titel) => {
    if (titel === 'Anmeldung') {
      sahAnmeldung = true;
      // ohne Jugendturniere keine Jugendfrage
      await expect(page.getByTestId('frage-jugend')).toHaveCount(0);
      await opt(page, 'startgeld', 'a').click();
      await opt(page, 'startgeld', 'd').click();
      await expect(opt(page, 'startgeld', 'a')).not.toBeChecked();
    }
    if (titel === 'Ergebnisse') {
      await opt(page, 'selbst', 'd').click();
      await page.getByTestId('frei-selbst-d').fill('Streit am Tisch');
      await bild(page, 'umfrage-04-ergebnisse');
    }
    if (titel === 'Zum Schluss') {
      await page.getByTestId('text-sonstiges').fill(freitext);
      await layoutPruefen(page, page.getByTestId('umfrage'));
      await bild(page, 'umfrage-05-schluss');
    }
  });
  expect(sahAnmeldung).toBe(true);
  const vorher = mails().length;
  await page.getByTestId('umfrage-absenden').click();
  await expect(page.getByTestId('umfrage-danke')).toBeVisible({ timeout: 30_000 });
  // Benachrichtigungen kommen gesammelt (höchstens stündlich) und nie mit Inhalten
  for (const m of mails().filter((x) => x.an === 'betreiber@example.org' && /Fragebogen/.test(x.betreff))) expect(m.text).not.toContain(freitext);
  void vorher;

  // Kontaktwunsch, getrennt von den Antworten
  await page.getByTestId('umfrage-wunsch-test').check();
  await page.getByTestId('umfrage-email').fill(email);
  await page.getByLabel('Verein (freiwillig)').fill('TSV Musterdorf');
  await page.getByTestId('umfrage-datenschutz').check();
  await layoutPruefen(page, page.getByTestId('umfrage-kontakt'));
  await bild(page, 'umfrage-06-kontakt');
  await page.getByTestId('umfrage-kontakt-senden').click();
  await expect(page.getByTestId('umfrage-kontakt-fertig')).toBeVisible({ timeout: 30_000 });
  const mail = letzteMail(email, /bestätige/);
  const link = mail?.text.match(/#\/umfrage\/b\/[a-f0-9]{64}/);
  expect(link, 'Bestätigungslink').toBeTruthy();
  await page.goto('./' + link![0]);
  await layoutPruefen(page, page.locator('main'));
  await page.getByTestId('umfrage-bestaetigen-knopf').click();
  await expect(page.getByTestId('umfrage-bestaetigt')).toBeVisible();
  await expect(page.getByTestId('umfrage-widerrufen-knopf')).toBeVisible();
  await bild(page, 'umfrage-07-bestaetigt');

  // Auswertung als Administrator
  await page.goto('./#/anmelden');
  await page.getByLabel('E-Mail').fill(ADMIN.email);
  await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.passwort);
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.getByText('Hallo Sascha Admin!')).toBeVisible();
  await page.goto('./#/verwaltung');
  await page.getByTestId('admin-auswertung').click();
  await expect(page.getByTestId('auswertung-anzahl')).toBeVisible();
  await expect(page.getByTestId('auswertung-sonstiges')).toContainText(freitext);
  await expect(page.getByTestId('auswertung-kontakt').filter({ hasText: email })).toContainText('TSV Musterdorf');
  // Filter: nur Turnierleitungen mit mehr als 100 Teilnehmern
  await page.getByTestId('auswertung-filter-frage').selectOption('teilnehmer');
  await page.getByTestId('auswertung-filter-option').selectOption('d');
  await expect(page.getByTestId('auswertung-gefiltert')).toBeVisible();
  await expect(page.getByTestId('auswertung-sonstiges')).toContainText(freitext);
  await layoutPruefen(page, page.locator('main'));
  await bild(page, 'umfrage-08-auswertung');
  const download = page.waitForEvent('download');
  await page.getByTestId('auswertung-csv').click();
  expect((await download).suggestedFilename()).toMatch(/^fragebogen-.*\.csv$/);

  // Testzugang erledigt → ohne weiteren Zweck wird der Eintrag gelöscht
  await page.getByTestId('auswertung-kontakt').filter({ hasText: email }).getByRole('button', { name: 'Testzugang erledigt' }).click();
  await expect(page.getByTestId('auswertung-kontakt').filter({ hasText: email })).toHaveCount(0);

  // Einzelne Antwort löschen (z. B. aus Spaß ausgefüllt); „Alle löschen“ lässt sich abbrechen
  const anzahlVorher = Number(((await page.getByTestId('auswertung-anzahl').textContent()) ?? '').match(/\d+/)![0]);
  await page.getByTestId('auswertung-einzeln-auf').click();
  const meine = page.getByTestId('auswertung-antwort').filter({ hasText: freitext });
  await expect(meine).toHaveCount(1);
  await layoutPruefen(page, page.getByTestId('auswertung-einzeln'));
  await bild(page, 'umfrage-13-einzelne-antworten');
  page.once('dialog', (d) => void d.dismiss());
  await page.getByTestId('auswertung-alle-loeschen').click();
  await expect(meine).toHaveCount(1);
  page.once('dialog', (d) => void d.accept());
  await meine.getByRole('button', { name: 'Löschen' }).click();
  await expect(meine).toHaveCount(0);
  await expect(page.getByText('1 Antwort gelöscht.')).toBeVisible();
  // War es die einzige Antwort (die Geräte laufen nacheinander gegen denselben Server), steht dort „Noch keine Antworten“
  if (anzahlVorher === 1) {
    await expect(page.getByTestId('auswertung-keine')).toBeVisible();
  } else {
    await expect(page.getByTestId('auswertung-anzahl')).toHaveText(anzahlVorher - 1 === 1 ? '1 Antwort' : `${anzahlVorher - 1} Antworten`);
  }
  await expect(page.getByTestId('auswertung-sonstiges').filter({ hasText: freitext })).toHaveCount(0);
});

test('Spieler: nur Kernteil absenden, Kontaktformular direkt, Widerruf', async ({ page }, info) => {
  const email = `spieler-${info.project.name}@example.org`;
  await page.goto('./#/umfrage');
  await page.getByTestId('umfrage-start').click();
  await opt(page, 'rolle', 'c').click();
  // Spieler bekommen keine Fragen zur Turnierorganisation
  await expect(page.getByTestId('frage-zeitfresser')).toHaveCount(0);
  await opt(page, 'muss', 'c').click();
  await page.waitForTimeout(2100);
  await page.getByTestId('umfrage-kern-absenden').click();
  await expect(page.getByTestId('umfrage-danke')).toBeVisible({ timeout: 30_000 });
  // Ein zweiter Besuch zeigt, dass schon abgeschickt wurde
  await page.goto('./#/');
  await page.getByTestId('fuss-umfrage').click();
  await expect(page.getByTestId('umfrage-schon')).toBeVisible();

  await page.getByTestId('umfrage-nur-kontakt').click();
  await page.getByTestId('umfrage-wunsch-info').check();
  await page.getByTestId('umfrage-email').fill(email);
  await page.getByTestId('umfrage-datenschutz').check();
  await page.getByTestId('umfrage-kontakt-senden').click();
  await expect(page.getByTestId('umfrage-kontakt-fertig')).toBeVisible({ timeout: 30_000 });
  const link = letzteMail(email, /bestätige/)?.text.match(/#\/umfrage\/b\/[a-f0-9]{64}/);
  await page.goto('./' + link![0]);
  await page.getByTestId('umfrage-bestaetigen-knopf').click();
  await expect(page.getByTestId('umfrage-bestaetigt')).toBeVisible();
  await page.getByTestId('umfrage-widerrufen-knopf').click();
  await expect(page.getByTestId('umfrage-widerrufen')).toBeVisible();
  await layoutPruefen(page, page.locator('main'));
  await bild(page, 'umfrage-09-widerrufen');
});

test('Ohne Mailversand: keine Sackgasse bei Kontaktwunsch und Kontaktseite', async ({ page }) => {
  // Testsystem ohne eingerichteten Mailversand (Server meldet kein Kontaktformular und keine Kontaktwünsche)
  await page.route('**/api/index.php?r=info', async (route) => {
    const antwort = await route.fetch();
    const info = await antwort.json();
    await route.fulfill({ response: antwort, json: { ...info, mail: false, kontaktformular: false, umfrage: { kontakt: false } } });
  });
  await page.route('**/api/index.php?r=umfrage.info', async (route) => {
    const antwort = await route.fetch();
    const info = await antwort.json();
    await route.fulfill({ response: antwort, json: { ...info, kontakt: false } });
  });

  // Einleitung verspricht keinen Kontaktwunsch und verlinkt keine tote Seite
  await page.goto('./#/umfrage');
  await expect(page.getByTestId('umfrage-start')).toBeVisible();
  await expect(page.getByTestId('umfrage-nur-kontakt')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText('Am Ende kannst du');
  await layoutPruefen(page, page.locator('main'));
  await bild(page, 'umfrage-10-ohne-mail');

  // Alter Link zum Kontaktwunsch: Ersatzweg per Mail statt Verweis auf ein totes Formular
  await page.goto('./#/umfrage/kontakt');
  await expect(page.getByTestId('umfrage-kontakt-aus')).toContainText('turnier@example.org');
  await expect(page.getByTestId('umfrage-kontakt-aus').getByRole('link', { name: 'Kontakt', exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Testzugang oder Infos zur App' })).toHaveCount(1);
  await bild(page, 'umfrage-11-kontakt-aus');

  // Kontaktseite bietet kein Formular an, das beim Absenden scheitern würde
  await page.goto('./#/kontakt');
  await expect(page.getByTestId('kontakt-ohne-formular')).toContainText('turnier@example.org');
  await expect(page.locator('form')).toHaveCount(0);
  await layoutPruefen(page, page.locator('main'));
  await bild(page, 'umfrage-12-kontaktseite-ohne-formular');
});
