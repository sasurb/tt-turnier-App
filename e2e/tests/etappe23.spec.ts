import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { ADMIN } from './einrichten';
import { angabenSetzen, namensform, reiterOeffnen, tischeOeffnen } from './hilfen';
import { letzteMail } from './mails';

/**
 * 0.23 Wünsche 30.11. nachmittags: Leitstand-Kopf in einer Zeile mit dem Turniernamen, Farben im ⓘ der Tische,
 * Namensform im Zahnrad, Hallenplan; Tabellen wahlweise als Turnierbaum; Kasse alphabetisch spaltenweise mit „x fehlen“;
 * Zugang per Mail; Wertungsskala der Sparte in den Konto-Einstellungen. Online-Turnier mit dem Administrator-Konto.
 */

async function bild(page: Page, name: string, bereich?: Locator) {
  const ordner = `bilder/${test.info().project.name}`;
  mkdirSync(ordner, { recursive: true });
  if (bereich) await bereich.screenshot({ path: `${ordner}/23-${name}.png` });
  else await page.screenshot({ path: `${ordner}/23-${name}.png`, fullPage: true });
}

async function layoutPruefen(page: Page, bereich: Locator) {
  const breit = await page.evaluate(() => {
    const el = document.scrollingElement!;
    return el.scrollWidth - el.clientWidth;
  });
  expect(breit, 'waagerechter Scrollbalken').toBeLessThanOrEqual(1);
  const zuKlein = await bereich.locator('button:visible:not(.knopf-hilfe), select:visible, a.knopf:visible, input:not([type=checkbox]):not([type=radio]):visible').evaluateAll((els) =>
    els
      .filter((e) => {
        const r = e.getBoundingClientRect();
        // Leitstand: Beleg-Automatik, kleine Knöpfe der Spielerliste, Konkurrenzfeld am Tisch (Wunsch 07.12.2026)
        if ((e as HTMLElement).closest('.auto, .sp-knoepfe, .kwahl')) return false;
        return r.height > 0 && r.width > 0 && r.height < 44;
      })
      .map((e) => `${e.tagName} ${(e.textContent ?? '').trim().slice(0, 30)} ${Math.round(e.getBoundingClientRect().height)}px`),
  );
  expect(zuKlein, 'Touch-Ziele unter 44 px').toEqual([]);
}

const istPc = (page: Page) => page.evaluate(() => matchMedia('(min-width: 1100px)').matches);

test('0.23: Leitstand-Kopf, Hallenplan, Turnierbaum, Kasse, Zugang per Mail, Wertungsskala', async ({ page }, info) => {
  const geraet = info.project.name;
  const fehler: string[] = [];
  page.on('pageerror', (e) => fehler.push(e.message));
  await page.goto('./#/anmelden');
  await page.getByLabel('E-Mail').fill(ADMIN.email);
  await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.passwort);
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.getByTestId('neues-turnier')).toBeVisible();
  const pc = await istPc(page);

  // Kopfmenü ohne „Sparte“
  await page.getByRole('button', { name: 'Konto-Menü' }).click();
  await expect(page.getByTestId('menue-sparte')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('navigation', { name: 'Schnellzugriff' }).getByRole('link', { name: 'Sparte' })).toHaveCount(0);

  await page.getByTestId('neues-turnier').click();
  await page.getByLabel('Name des Turniers').fill(`Hallencup ${geraet}`);
  await page.getByRole('button', { name: 'Turnier anlegen' }).click();
  await expect(page.getByText('Verbunden')).toBeVisible();
  await angabenSetzen(page, { tische: '4' });
  await page.getByRole('button', { name: '+ Neuer Teilnehmer' }).click();
  const namen: [string, string, string][] = [
    ['Gesa', 'Groth', 'TTC Husum'],
    ['Arne', 'Asmussen', 'TTC Husum'],
    ['Eva', 'Ehlers', 'TSV Flensburg'],
    ['Carl', 'Clausen', 'TTC Husum'],
    ['Hans', 'Hansen', 'TSV Flensburg'],
    ['Bernd', 'Brandt', 'TSV Flensburg'],
    ['Frida', 'Friis', 'SV Schleswig'],
    ['Dirk', 'Dahl', 'SV Schleswig'],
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
  await page.getByLabel(/Gruppen, dann K\.-o\./).first().check();
  await page.getByRole('button', { name: 'Konkurrenz anlegen' }).click();
  const konk = page.getByTestId('konkurrenz').filter({ hasText: 'Offene Klasse' });
  await konk.getByRole('button', { name: /Angezeigte melden/ }).click();
  await expect(konk.getByRole('heading', { name: /Meldungen \(8\)/ })).toBeVisible();
  await expect(konk.getByRole('checkbox', { checked: true })).toHaveCount(8);
  await konk.getByRole('button', { name: 'Auslosen' }).click();
  page.once('dialog', (d) => void d.accept());
  await konk.getByTestId('starten').click();
  await expect(konk.getByText('Gruppenphase')).toBeVisible();

  /* ---------- Leitstand: eine Zeile weniger, Farben im ⓘ, Namensform im Zahnrad ---------- */
  await reiterOeffnen(page, 'Leitstand');
  const ls = page.getByTestId('leitstand');
  await expect(page.locator('section.kopf')).toHaveCount(0);
  if (pc) {
    await expect(page.getByTestId('turniername-oben')).toContainText(`Hallencup ${geraet}`);
    await expect(ls.locator('.kopf h1')).toHaveCount(0);
  } else {
    await expect(ls.locator('.kopf h1')).toHaveText(`Hallencup ${geraet}`);
  }
  // Seit 07.12.2026: Verbindung und Postfach stehen im App-Balken neben „tt-turnier-App“
  await expect(page.getByTestId('kopf-ablage')).toContainText('Verbunden');
  await expect(page.getByTestId('kopf-ablage').locator('.glocke')).toHaveCount(1);
  await expect(ls.locator('.kopf .glocke')).toHaveCount(0);
  await expect(ls.locator('.kopf .legende')).toHaveCount(0);
  await expect(ls.getByTestId('ls-legende')).toContainText('Tisch gesperrt');
  if (pc) {
    // App-Kopf und Leitstand-Balken: höchstens zwei Zeilen über den Tischen
    await bild(page, 'leitstand-kopf', ls.locator('.kopf'));
    await bild(page, 'leitstand-oben');
    const balken = (await ls.locator('.kopf').boundingBox())!;
    expect(balken.height, 'Leitstand-Balken einzeilig').toBeLessThan(80);
    const hilfe = ls.locator('.tische-karte .reihe').getByRole('button', { name: 'Hilfe und Farben der Tische' });
    await hilfe.click();
    await expect(ls.getByTestId('ls-legende')).toBeVisible();
    await bild(page, 'leitstand-legende');
    await page.keyboard.press('Escape');
  }
  if (!pc) await ls.getByTestId('ls-liste-umschalten').click();
  const liste = ls.getByTestId('ls-spielerliste');
  await expect(liste.getByRole('button', { name: 'Nachname', exact: true })).toHaveCount(0);
  await liste.getByRole('button', { name: 'A–Z' }).click();
  await namensform(page, 'Nachname');
  await expect(liste.locator('.sp-name').first()).toHaveText('Asmussen A.'); // ab 0.27 Kurzform
  await namensform(page, 'Vorname');
  await expect(liste.locator('.sp-name').first()).toHaveText('Arne A.');

  /* ---------- Hallenplan: Tisch 1 und 3 tauschen, Lücke vor Tisch 4 ---------- */
  await ls.getByTestId('ls-zahnrad').click();
  await ls.getByTestId('ls-plan-bearbeiten').click();
  const raster = ls.getByTestId('ls-plan-raster');
  await expect(raster).toBeVisible();
  await raster.getByTestId('ls-plan-feld-0').click();
  await expect(ls.getByTestId('ls-hallenplan')).toContainText('Tisch 1 gewählt');
  await raster.getByTestId('ls-plan-feld-2').click();
  await expect(raster.getByTestId('ls-plan-feld-0')).toHaveText('3');
  await expect(raster.getByTestId('ls-plan-feld-2')).toHaveText('1');
  await raster.getByTestId('ls-plan-feld-3').click();
  await ls.getByRole('button', { name: 'Lücke davor' }).click();
  await expect(raster.getByTestId('ls-plan-feld-4')).toHaveText('4');
  await layoutPruefen(page, ls);
  await bild(page, 'hallenplan-bearbeiten', ls);
  await ls.getByTestId('ls-plan-speichern').click();
  await expect(ls.getByTestId('ls-meldung')).toContainText('Hallenplan gespeichert');
  // erst nach dem Neuzeichnen lesen (war unter Last gelegentlich zu früh)
  await expect
    .poll(() => ls.getByTestId('ls-tische').locator('> li').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.lsTisch ?? '-')))
    .toEqual(['3', '2', '1', '-', '4']);
  await layoutPruefen(page, ls);
  await bild(page, 'leitstand');
  // Reiter „Tische“ in derselben Reihenfolge (ohne Lücke)
  await tischeOeffnen(page);
  const tischNr = await page.getByTestId('tische').locator('> li').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.tisch));
  expect(tischNr).toEqual(['3', '2', '1', '4']);

  /* ---------- Tabellen: Turnierbaum als Vorschau ---------- */
  await reiterOeffnen(page, 'Tabellen');
  const wahl = page.getByTestId('tabellen-ansicht');
  await expect(wahl).toBeVisible();
  await page.getByTestId('ansicht-baum').click();
  await expect(page.getByTestId('baum-vorschau')).toContainText('Halbfinale');
  await expect(page.getByTestId('baum-vorschau')).toContainText('Endspiel');
  await expect(page.getByTestId('baum-qualifiziert').locator('li')).toHaveCount(4);
  await expect(page.getByTestId('tabelle-A')).toHaveCount(0);
  await layoutPruefen(page, page.locator('main'));
  await bild(page, 'turnierbaum');
  await wahl.getByRole('button', { name: 'Gruppentabellen' }).click();
  await expect(page.getByTestId('tabelle-A')).toBeVisible();
  await expect(page.getByTestId('baum-vorschau')).toHaveCount(0);
  await wahl.getByRole('button', { name: 'Beides' }).click();

  /* ---------- Kasse: „8 fehlen“, Knöpfe an der Überschrift, alphabetisch spaltenweise ---------- */
  // ab 0.25 ohne „Startgeld kassieren“: Bereich „Check-in“, Druck als Check-in-Liste
  await reiterOeffnen(page, 'Check-in');
  await expect(page.getByTestId('kasse-fehlen')).toHaveText('8 fehlen');
  const kl = page.getByTestId('kasse-liste');
  const erste = await kl.locator('li .name strong').allTextContents();
  const sortiert = [...erste].sort((a, b) => a.localeCompare(b, 'de'));
  if (pc) {
    // Spalten: innerhalb jeder Spalte alphabetisch, Spalte 2 beginnt nach dem letzten Namen von Spalte 1
    expect(await kl.locator('> ul').count()).toBeGreaterThan(1);
  }
  expect(erste).toEqual(sortiert);
  expect(erste[0]).toBe('Asmussen, Arne');
  const titel = (await page.locator('.titel-zeile h2').boundingBox())!;
  const druck = (await page.getByRole('link', { name: 'Check-in-Liste drucken' }).boundingBox())!;
  const streichen = (await page.getByTestId('kasse-streichen').boundingBox())!;
  if (pc) {
    expect(Math.abs(titel.y + titel.height / 2 - (druck.y + druck.height / 2)), 'Kassenliste neben der Überschrift').toBeLessThan(20);
    expect(streichen.x, '„streichen“ ganz rechts').toBeGreaterThan(druck.x + druck.width);
  }
  await kl.locator('li', { hasText: 'Brandt, Bernd' }).getByTestId('checkin').click();
  await expect(page.getByTestId('kasse-fehlen')).toHaveText('7 fehlen');
  await layoutPruefen(page, page.locator('main'));
  await bild(page, 'kasse');

  /* ---------- Zugänge: E-Mail neben dem Namen, Versand ohne Speichern ---------- */
  await reiterOeffnen(page, 'Zugänge');
  const helfer = page.getByTestId('zugaenge-helfer');
  await helfer.locator('summary').click();
  await helfer.getByLabel('Name des Helfers').fill('Tina Tisch');
  const adresse = `tina-${geraet}@example.org`;
  await helfer.getByLabel('E-Mail-Adresse (optional), Zugang für Helfer per Mail').fill(adresse);
  await helfer.getByRole('button', { name: 'Hinzufügen und per Mail senden' }).click();
  await expect(helfer.getByTestId('zugang-mail-stand')).toHaveText(`Zugang an ${adresse} gesendet.`);
  const mail = letzteMail(adresse, /Dein Zugang/);
  expect(mail?.text).toMatch(/#\/c\/[A-Z0-9-]+\/\d{6}/);
  expect(mail?.text).toContain('Tina Tisch');
  const spieler = page.getByTestId('zugaenge-spieler');
  await spieler.locator('summary').click();
  await expect(spieler.getByTestId('zugang-mail')).toHaveCount(8);
  const zeile = spieler.getByTestId('zugang-mail').first();
  await expect(zeile.getByRole('button', { name: 'Zugang per Mail versenden' })).toBeDisabled();
  await zeile.getByRole('textbox').fill('keine-adresse');
  await expect(zeile.getByRole('button', { name: 'Zugang per Mail versenden' })).toBeDisabled();
  await layoutPruefen(page, page.locator('main'));
  await bild(page, 'zugaenge');

  /* ---------- Einstellungen: Wertungsskala der Sparte ---------- */
  await reiterOeffnen(page, 'Einstellungen');
  const skala = page.getByTestId('skala');
  await skala.locator('summary').click();
  await skala.getByLabel('Name von H1').fill('Anfänger');
  await skala.getByLabel('Startwert von H1').fill('960');
  await expect(skala.getByTestId('skala-fehler')).toContainText('Startwert darf nicht über der Obergrenze');
  await skala.getByLabel('Obergrenze von H1').fill('980');
  await expect(skala.getByTestId('skala-fehler')).toHaveCount(0);
  await skala.getByTestId('skala-speichern').click();
  await expect(skala.getByText('Gespeichert.')).toBeVisible();
  await expect(skala.locator('summary')).toContainText('angepasst');
  await layoutPruefen(page, skala);
  await bild(page, 'skala', skala);
  // wieder Standard (andere Tests rechnen mit den Standardwerten)
  page.once('dialog', (d) => void d.accept());
  await skala.getByRole('button', { name: 'Standard wiederherstellen' }).click();
  await expect(skala.getByText('Es gelten wieder die Standardwerte.')).toBeVisible();
  await expect(skala.getByLabel('Name von H1')).toHaveValue('H1 Einsteiger');

  expect(fehler).toEqual([]);
});
