import { expect, test, type Browser, type Locator, type Page, type TestInfo } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { reiterOeffnen, teilnehmerTab } from './hilfen';
import { ADMIN, anmeldeIpZaehlerZuruecksetzen } from './einrichten';
import { letzteMail } from './mails';

/**
 * Paket 08.12.2026: Anmeldung mit Konkurrenz-Karten, drei Meldewege (allein, als Doppel, Mannschaft mit Auswahl je
 * Spieler) und ermäßigtes Startgeld nach Jahrgang („5 € Erwachsene / Jugend frei“) – auf Handy, Tablet und PC.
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
  const zuKlein = await bereich.locator('button:visible:not(.knopf-hilfe), select:visible, a.knopf:visible, input:visible:not([type=checkbox]):not([type=radio])').evaluateAll((els) =>
    els.filter((e) => { const h = e.getBoundingClientRect().height; return h > 0 && h < 44; }).map((e) => `${e.tagName} ${(e.textContent ?? '').trim().slice(0, 30)} ${Math.round(e.getBoundingClientRect().height)}px`),
  );
  expect(zuKlein, 'Touch-Ziele unter 44 px').toEqual([]);
}

async function neuerKontext(browser: Browser, info: TestInfo) {
  const u = info.project.use;
  const ctx = await browser.newContext({ viewport: u.viewport, isMobile: u.isMobile, hasTouch: u.hasTouch, deviceScaleFactor: u.deviceScaleFactor, userAgent: u.userAgent, locale: 'de-DE', baseURL: u.baseURL });
  return ctx.newPage();
}

async function alsAdmin(page: Page) {
  await page.goto('./#/anmelden');
  await page.getByLabel('E-Mail').fill(ADMIN.email);
  await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.passwort);
  await page.getByRole('button', { name: 'Anmelden' }).click();
}

test('Konkurrenz-Karten, Doppel über die Karte, Mannschaft mit Auswahl je Spieler, Jugend frei', async ({ page, browser }, info) => {
  anmeldeIpZaehlerZuruecksetzen();
  const geraet = info.project.name;
  const stamp = Date.now();
  await alsAdmin(page);
  await page.getByTestId('neues-turnier').click();
  await page.getByLabel('Name des Turniers').fill(`Kartencup ${geraet}`);
  await page.getByLabel('Startdatum', { exact: true }).fill('2027-03-20');
  await page.getByRole('button', { name: 'Turnier anlegen' }).click();
  await expect(page.getByText('Verbunden')).toBeVisible();
  const tid = page.url().match(/#\/t\/([A-Z0-9-]+)/)![1]!;

  // Einzel mit 5 € Startgeld, Jugend (ab Jahrgang 2008) frei; Doppel mit 3 €
  await reiterOeffnen(page, 'Konkurrenzen');
  await page.getByLabel('Name', { exact: true }).fill('Herren A');
  await page.getByLabel(/Jeder gegen jeden/).check();
  await page.getByTestId('startgeld').fill('5');
  await page.getByTestId('erm-an').check();
  await expect(page.getByTestId('erm-text')).toHaveValue('Jugend');
  await page.getByTestId('erm-betrag').fill('0');
  await page.getByTestId('erm-ab').fill('2008');
  await layoutPruefen(page, page.getByTestId('erm-felder'));
  await bild(page, 'k1-konkurrenz-ermaessigung');
  await page.getByRole('button', { name: 'Konkurrenz anlegen' }).click();
  await expect(page.getByTestId('konkurrenz')).toHaveCount(1);
  await page.getByRole('button', { name: '+ Neue Konkurrenz' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Doppel');
  await page.getByRole('radio', { name: 'Doppel', exact: true }).check();
  await page.getByLabel(/Jeder gegen jeden/).check();
  await page.getByTestId('startgeld').fill('3');
  await page.getByRole('button', { name: 'Konkurrenz anlegen' }).click();
  await expect(page.getByTestId('konk-reiter').getByRole('tab')).toHaveCount(2);

  await reiterOeffnen(page, /^Teilnehmer/);
  await teilnehmerTab(page, /Online-Anmeldungen/);
  await page.getByTestId('anmeldung-oeffnen').click();
  await expect(page.getByTestId('anmeldung-status')).toHaveText('Anmeldung geöffnet');

  // Anmeldeseite: Karten mit Startgeld, Zulassung, Plätzen; drei Meldewege
  const p = await neuerKontext(browser, info);
  await p.goto(`./#/meldung/${tid}`);
  const karten = p.getByTestId('melde-karte');
  await expect(karten).toHaveCount(2);
  const herren = karten.filter({ hasText: 'Herren A' });
  const doppel = karten.filter({ hasText: 'Doppel' }).last();
  await expect(herren.getByTestId('mk-startgeld')).toHaveText('5 € · Jugend (Jg. 2008 und jünger) frei');
  await expect(herren.getByTestId('mk-zulassung')).toHaveText('offen für alle');
  await expect(herren.getByTestId('mk-doppel')).toHaveCount(0);
  await expect(doppel.getByTestId('mk-doppel')).toBeVisible();
  await expect(p.getByTestId('meldung-art-doppel')).toBeVisible();
  await layoutPruefen(p, p.locator('main'));
  await bild(p, 'k2-anmeldung-karten');

  // Als Doppel über die Karte: Doppel ist vorausgewählt, Partnerin bestätigt per Mail
  await doppel.getByTestId('mk-doppel').click();
  await expect(p.getByTestId('meldung-art-doppel')).toBeChecked();
  const form = p.getByTestId('meldung-formular');
  await expect(form.getByTestId('meldung-konkurrenz')).toHaveCount(1);
  await expect(form.getByTestId('meldung-konkurrenz')).toBeChecked();
  await form.getByLabel('Vorname', { exact: true }).fill('Dana');
  await form.getByLabel('Nachname', { exact: true }).fill('Doppel');
  await form.locator('#m-email').fill(`dana-${geraet}-${stamp}@example.org`);
  await form.getByTestId('meldung-partner').fill('Petra Partner');
  await form.getByTestId('meldung-partner-email').fill(`petra-${geraet}-${stamp}@example.org`);
  await form.getByTestId('meldung-datenschutz').check();
  await form.getByTestId('meldung-volljaehrig').check();
  await expect(form.getByTestId('meldung-startgeld-vorschau')).toHaveText('Startgeld voraussichtlich: 3,00 €');
  await layoutPruefen(p, form);
  await bild(p, 'k3-anmeldung-doppel');
  await form.getByTestId('meldung-senden').click();
  await expect(p.getByTestId('meldung-gesendet')).toBeVisible();
  await expect.poll(() => letzteMail(`dana-${geraet}-${stamp}@example.org`, /Bitte bestätigen/)?.text ?? '').toContain('#/meldung/');

  // Allein: Jahrgang freiwillig wegen der Ermäßigung, Jugend zahlt nichts
  const a = await neuerKontext(browser, info);
  await a.goto(`./#/meldung/${tid}`);
  await a.getByTestId('meldung-art-einzel').check();
  const fa = a.getByTestId('meldung-formular');
  await expect(fa.getByTestId('meldung-partner-block')).toHaveCount(0);
  await fa.getByTestId('meldung-konkurrenz').first().check();
  await expect(fa.getByTestId('meldung-startgeld-vorschau')).toHaveText('Startgeld voraussichtlich: 5,00 €');
  await fa.getByTestId('meldung-jahrgang-erm').fill('2008');
  await expect(fa.getByTestId('meldung-startgeld-vorschau')).toHaveCount(0);
  await layoutPruefen(a, fa);
  await a.context().close();

  // Mannschaft über die Karte: Konkurrenzen je Spieler, Doppelpartner erscheint beim anderen von selbst
  const m = await neuerKontext(browser, info);
  await m.goto(`./#/meldung/${tid}`);
  await m.getByTestId('melde-karte').filter({ hasText: 'Herren A' }).getByTestId('mk-mannschaft').click();
  await expect(m.getByTestId('meldung-art-gruppe')).toBeChecked();
  const g = m.getByTestId('gruppen-meldung');
  await g.getByLabel('Vorname').first().fill('Mia');
  await g.getByLabel('Nachname').first().fill('Führerin');
  await g.getByLabel('Verein', { exact: true }).fill('TSV Karte');
  await g.locator('#g-email').fill(`mia-${geraet}-${stamp}@example.org`);
  const pers = g.getByTestId('g-person');
  await pers.nth(0).getByTestId('g-vorname').fill('Kai');
  await pers.nth(0).getByTestId('g-nachname').fill('Klein');
  await pers.nth(0).getByTestId('g-jahrgang').fill('2012');
  await pers.nth(1).getByTestId('g-vorname').fill('Uwe');
  await pers.nth(1).getByTestId('g-nachname').fill('Groß');
  await expect(pers.nth(0).getByTestId('g-k-einzel')).toBeChecked(); // von der Karte „Herren A“ vorausgewählt
  await pers.nth(1).getByTestId('g-k-einzel').check();
  await pers.nth(0).getByTestId('g-k-doppel').selectOption({ label: 'mit Uwe Groß' });
  await expect(pers.nth(1).getByTestId('g-k-doppel')).toHaveValue('1');
  await expect(g.getByTestId('g-startgeld-vorschau')).toHaveText('Startgeld voraussichtlich: 11,00 €'); // Kai frei + Uwe 5 € + Doppel 2 × 3 €
  await expect(g.getByTestId('g-zusammenfassung')).toHaveText('2 Personen, 3 Meldungen');
  await g.getByTestId('g-volljaehrig').check();
  await g.getByTestId('g-eltern').check();
  await g.getByTestId('g-datenschutz').check();
  await layoutPruefen(m, g);
  await bild(m, 'k4-anmeldung-mannschaft');
  await g.getByTestId('g-senden').click();
  await expect(m.getByTestId('meldung-gesendet')).toBeVisible();
  const link = /#\/meldung\/[A-Z0-9-]+\/[a-f0-9]{64}/.exec(letzteMail(`mia-${geraet}-${stamp}@example.org`, /Gruppenanmeldung/)?.text ?? '')?.[0];
  expect(link).toBeTruthy();
  await m.goto(`./${link}`);
  await m.getByTestId('meldung-jetzt-bestaetigen').click();
  await expect(m.getByTestId('meldung-stand')).toContainText('Doppel: Kai Klein / Uwe Groß');
  await expect(m.getByText('Startgeld: 11,00 €')).toBeVisible();
  await m.context().close();
  await p.context().close();
});
