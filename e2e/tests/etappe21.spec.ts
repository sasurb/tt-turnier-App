import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { angabenSetzen, reiterOeffnen, namensform, tischeOeffnen, teilnehmerKonkurrenz } from './hilfen';

/**
 * 0.21 Wünsche zur Desktopansicht: Leitstand mit Schaltern im dunklen Kopf (Spielerliste, Farberklärung, Zahnrad
 * für Reihen/Seite/Tischzahl), verständliche Kacheln („Vorname N.“, „seit 1 Std. 5 Min.“, Knöpfe neben den Namen),
 * offene Spiele mehrspaltig mit „ca. HH:MM“ und „Planen“, Spielerliste mit Textwahl; Menü „Tabellen“ unter dem
 * Leitstand erst nach dem Start; Postfach und „Verbunden“ neben der Überschrift; Teilnehmer mit Karteireitern;
 * Kasse mit aufklappbaren Beträgen; Tische mehrspaltig; Spieler ersetzen; Tischzahl im laufenden Turnier.
 * Einzelgerät-Betrieb (ohne Server), auf Handy, Tablet und PC.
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
  const zuKlein = await bereich.locator('button:visible:not(.knopf-hilfe), select:visible, a.knopf:visible, input[type=search]:visible').evaluateAll((els) =>
    els
      .filter((e) => {
        const r = e.getBoundingClientRect();
        if ((e as HTMLElement).closest('.kwahl')) return false;
        // Beleg-Automatik (Rahmen 44 px) und kleine Knöpfe der Spielerliste (Wunsch 07.12.2026): in leitstand.spec.ts geprüft
        if ((e as HTMLElement).closest('.auto, .sp-knoepfe')) return false;
        return r.height > 0 && r.width > 0 && r.height < 44;
      })
      .map((e) => `${e.tagName} ${(e.textContent ?? '').trim().slice(0, 30)} ${Math.round(e.getBoundingClientRect().height)}px`),
  );
  expect(zuKlein, 'Touch-Ziele unter 44 px').toEqual([]);
}

const SPIELER: [string, string, string][] = [
  ['Arne', 'Asmussen', 'TTC Husum'],
  ['Bernd', 'Brandt', 'TSV Flensburg'],
  ['Carl', 'Clausen', 'TTC Husum'],
  ['Dirk', 'Dahl', 'SV Schleswig'],
  ['Eva', 'Ehlers', 'TSV Flensburg'],
  ['Frida', 'Friis', 'SV Schleswig'],
  ['Gesa', 'Groth', 'TTC Husum'],
  ['Hanna', 'Hansen', 'TSV Flensburg'],
  ['Xaver', 'Xylander', 'SV Schleswig'],
];

async function turnierAnlegen(page: Page) {
  await page.route(/api\/index\.php/, (r) => r.abort());
  await page.goto('./');
  await page.getByTestId('neues-turnier').click();
  await page.getByLabel('Name des Turniers').fill('Wintercup');
  await page.getByLabel(/^Dein Name/).fill('Sascha');
  await page.getByRole('button', { name: 'Turnier anlegen' }).click();
  await angabenSetzen(page, { tische: '6' });
  await page.getByRole('button', { name: '+ Neuer Teilnehmer' }).click();
  for (const [v, n, ve] of SPIELER) {
    await page.getByLabel('Vorname').fill(v);
    await page.getByLabel('Nachname').fill(n);
    await page.getByLabel('Verein', { exact: true }).fill(ve);
    await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
    await expect(page.getByText(`${v} ${n} ✓`)).toBeVisible();
  }
  // Vor dem Start gibt es weder „Tabellen“ noch „Leitstand“ im Menü der Leitung
  const nav = page.getByRole('navigation', { name: 'Bereiche' });
  await expect(nav.getByRole('link', { name: 'Tabellen', exact: true })).toHaveCount(0);
  await reiterOeffnen(page, 'Konkurrenzen');
  for (const [name, wer] of [
    ['Herren', ['Arne Asmussen', 'Bernd Brandt', 'Carl Clausen', 'Dirk Dahl']],
    ['Damen', ['Eva Ehlers', 'Frida Friis', 'Gesa Groth', 'Hanna Hansen']],
  ] as const) {
    const neu = page.getByRole('button', { name: '+ Neue Konkurrenz' });
    if (await neu.isVisible()) await neu.click();
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByLabel(/Jeder gegen jeden/).check();
    await page.getByRole('button', { name: 'Konkurrenz anlegen' }).click();
    const konk = page.getByTestId('konkurrenz').filter({ hasText: name }).last();
    for (const n of wer) await konk.getByRole('checkbox', { name: n }).check();
    await konk.getByRole('button', { name: 'Auslosen' }).click();
    page.once('dialog', (d) => void d.accept());
    await konk.getByTestId('starten').click();
    await expect(konk.getByText('Gruppenphase')).toBeVisible();
    await page.goto(page.url().replace(/#\/t\/([^/]+)\/.*/, '#/t/$1/konkurrenzen'));
  }
}

test('0.21 Leitstand, Menü, Kopf, Teilnehmer, Kasse, Tische, Ersetzen, Tischzahl', async ({ page }) => {
  const fehler: string[] = [];
  page.on('pageerror', (e) => fehler.push(e.message));
  await turnierAnlegen(page);
  const breite = page.viewportSize()?.width ?? 0;
  const pc = breite >= 1100;

  // Menü: „Tabellen“ direkt unter „Leitstand“ (2. Punkt), sobald eine Konkurrenz läuft
  const nav = page.getByRole('navigation', { name: 'Bereiche' });
  const links = (await nav.locator('a').allTextContents()).map((x) => x.trim());
  expect(links.slice(0, 3)).toEqual(['Leitstand', 'Tabellen', 'Spiele']);

  // Kopf: Postfach (nur online) und „Nur dieses Gerät“/„Verbunden“ stehen neben der Überschrift.
  // Am PC liegt derselbe vollständige Turnierkopf in der oberen App-Leiste.
  const kopf = pc ? page.getByTestId('turniername-oben') : page.locator('section.kopf').first();
  await expect(kopf.locator('h1')).toHaveText('Wintercup');
  const h1 = await kopf.locator('h1').boundingBox();
  const status = await kopf.getByText('Nur dieses Gerät').boundingBox();
  expect(Math.abs(h1!.y + h1!.height / 2 - (status!.y + status!.height / 2))).toBeLessThan(pc ? 20 : 400);

  await reiterOeffnen(page, 'Leitstand');
  const ls = page.getByTestId('leitstand');
  // Ab 0.23: Turniername, Postfach und Verbindung im dunklen Balken (keine eigene Zeile darüber), Farben im ⓘ der Tische
  await expect(ls.getByRole('heading', { name: 'Leitstand' })).toHaveCount(1);
  if (pc) {
    await expect(page.getByTestId('turniername-oben').locator('h1')).toHaveText('Wintercup');
    await expect(ls.locator('.kopf h1')).toHaveCount(0);
  } else {
    await expect(ls.locator('.kopf h1')).toHaveText('Wintercup');
  }
  // Seit 07.12.2026: Verbindungsstand (und Postfach) stehen im App-Balken neben „tt-turnier-App“
  await expect(page.getByTestId('kopf-ablage')).toContainText('Nur dieses Gerät');
  await expect(ls.locator('.kopf')).not.toContainText('Nur dieses Gerät');
  await expect(page.locator('section.kopf')).toHaveCount(0);
  await expect(ls.getByTestId('ls-legende')).toContainText('Spiel läuft');
  if (!pc) await ls.getByTestId('ls-liste-umschalten').click();
  await expect(ls.getByTestId('ls-liste-umschalten')).toHaveAttribute('aria-label', 'Spielerliste ausblenden');
  const liste = ls.getByTestId('ls-spielerliste');
  await expect(liste).toBeVisible();
  // Sortierung als Textwahl, „Niemand ausgewählt“ gibt es nicht mehr
  await expect(liste.getByRole('button', { name: 'Verein', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(liste).not.toContainText('Niemand ausgewählt');
  await namensform(page, 'Nachname');
  await expect(liste.locator('.sp-name').first()).toHaveText(/^[A-Z][a-z]+ [A-Z]\.$/); // ab 0.27: „Nachname V.“
  await namensform(page, 'Vorname');
  await liste.locator('.sp label', { hasText: 'Xaver X.' }).click();
  await expect(liste.getByTestId('ls-ausgewaehlt')).toHaveText('1 ausgewählt');
  await liste.getByRole('button', { name: 'Keine', exact: true }).click();
  await expect(liste.getByTestId('ls-ausgewaehlt')).toHaveCount(0);
  // Suchfeld steht neben der Beschriftung
  const lbl = await liste.getByText('Spieler suchen').boundingBox();
  const feld = await liste.getByRole('searchbox').boundingBox();
  expect(Math.abs(lbl!.y + lbl!.height / 2 - (feld!.y + feld!.height / 2))).toBeLessThan(12);
  // Pause: Dauer und beide Knöpfe je in einer Reihe
  const pause = liste.getByTestId('ls-pause');
  const ende = liste.getByRole('button', { name: 'Pause beenden' });
  expect(Math.abs((await pause.boundingBox())!.y - (await ende.boundingBox())!.y)).toBeLessThan(4);

  // Zahnrad: Reihen, Seite, Tischzahl
  await ls.getByTestId('ls-zahnrad').click();
  const menue = ls.getByTestId('ls-menue');
  await expect(menue).toBeVisible();
  await expect(menue.getByTestId('ls-tischanzahl')).toHaveText('6');
  await menue.getByRole('button', { name: '3 Reihen' }).click();
  await bild(page, '80-leitstand-zahnrad');
  await page.keyboard.press('Escape');
  await expect(menue).toBeHidden();

  // Offene Spiele mit voraussichtlichem Beginn und „Planen“
  const herren = ls.getByTestId(/^ls-spalte-/).filter({ hasText: 'Herren' });
  await expect(herren.getByTestId('ls-spiel')).toHaveCount(6);
  await expect(herren.getByTestId('ls-plan').first()).toContainText(/ca\. \d\d:\d\d/);
  const spalten = Number(await ls.locator('.spalten').getAttribute('data-spalten'));
  // ab 07.12.2026 stehen die offenen Spiele neben den Tischen (schmaler) – mehr Spalten erst auf breiten Bildschirmen
  if (breite >= 1800) expect(spalten).toBeGreaterThanOrEqual(2);
  else expect(spalten).toBeGreaterThanOrEqual(1);
  // Vorplanen im Dialog
  const zweites = herren.getByTestId('ls-spiel').nth(1);
  await zweites.getByTestId('ls-planen').click();
  const dlg = page.getByTestId('ls-planen-dialog');
  await dlg.getByLabel('Tisch').selectOption({ label: 'Tisch 5' });
  await dlg.getByTestId('ls-planen-speichern').click();
  await expect(dlg).toBeHidden();
  await expect(herren.getByTestId('ls-plan').filter({ hasText: 'geplant an Tisch 5' })).toHaveCount(1);

  // Aufruf: Kachel mit „Aufgerufen · seit …“, Kurzname, Konkurrenz, Knöpfe neben den Namen (breite Kachel)
  const erstes = herren.getByTestId('ls-spiel').first();
  await erstes.getByTestId('ls-auf-tisch').selectOption({ label: 'Tisch 1' });
  const t1 = ls.getByTestId('ls-tisch-1');
  await expect(t1).toHaveClass(/\bauf\b/);
  await expect(t1.locator('.status')).toContainText('Aufgerufen');
  await expect(t1.getByTestId('ls-seit-1')).toHaveText(/^(gerade aufgerufen|aufgerufen seit \d+ Min\.)$/);
  await expect(t1.locator('.nm').first()).toHaveText(/^[A-Z][a-z]+ [A-Z]\.$/);
  // ab 08.12.2026: Konkurrenz des Spiels oben im Band (Kürzel, voller Name im Tooltip)
  await expect(t1.getByTestId('ls-tisch-ort-1')).toHaveAttribute('title', /^Herren/);
  // Knöpfe neben den Namen, sobald die Kachel breit genug ist (ab 17rem; seit 07.12.2026 teilen sich Tische und offene Spiele die Breite)
  const koerperBreite = await t1.locator('.koerper').evaluate((el) => el.getBoundingClientRect().width / parseFloat(getComputedStyle(document.documentElement).fontSize));
  if (koerperBreite >= 17) {
    const name = await t1.locator('.nm').first().boundingBox();
    const start = await t1.getByTestId('ls-start-1').boundingBox();
    expect(start!.x).toBeGreaterThan(name!.x + name!.width - 2);
  }
  await layoutPruefen(page, ls);
  await bild(page, '81-leitstand');

  // Tischzahl im laufenden Turnier: weniger als der belegte Tisch → Tisch bleibt gestrichelt bis Spielende
  await ls.getByTestId('ls-zahnrad').click();
  for (let n = 5; n >= 1; n--) {
    await menue.getByTestId('ls-tische-weniger').click();
    await expect(menue.getByTestId('ls-tischanzahl')).toHaveText(String(n));
  }
  await expect(menue.getByTestId('ls-tischanzahl')).toHaveText('1');
  await page.keyboard.press('Escape');
  await expect(ls.getByTestId('ls-tisch-1')).toBeVisible();
  await expect(ls.getByTestId('ls-tisch-2')).toHaveCount(0);
  await ls.getByTestId('ls-zahnrad').click();
  for (let n = 2; n <= 4; n++) {
    await menue.getByTestId('ls-tische-mehr').click();
    await expect(menue.getByTestId('ls-tischanzahl')).toHaveText(String(n));
  }
  await expect(menue.getByTestId('ls-tischanzahl')).toHaveText('4');
  await page.keyboard.press('Escape');
  await expect(ls.getByTestId('ls-tisch-4')).toBeVisible();

  // Reiter „Tische“: nächste Spiele mehrspaltig am PC
  await tischeOeffnen(page);
  const naechste = page.getByTestId('naechste');
  await expect(naechste).toBeVisible();
  if (pc) {
    const boxen = await naechste.locator('> li').evaluateAll((els) => els.slice(0, 2).map((e) => e.getBoundingClientRect().top));
    expect(Math.abs(boxen[0]! - boxen[1]!)).toBeLessThan(4);
  }
  await layoutPruefen(page);
  await bild(page, '82-tische');

  // Teilnehmer: Karteireiter und dieselben Einträge als Tabelle oder Karten
  await reiterOeffnen(page, /^Teilnehmer/);
  const tabs = page.getByRole('navigation', { name: 'Karteireiter Teilnehmer' });
  await expect(tabs.getByRole('link', { name: /Alle Teilnehmer/ })).toHaveAttribute('aria-current', 'page');
  const alle = page.getByTestId('abschnitt-spieler');
  // ab 07.12.2026: Karten in mehreren Spalten, sobald der Platz reicht (je Spalte mind. 22rem)
  await expect(alle.getByTestId('teilnehmer-liste').locator('thead')).toBeHidden();
  const karten = alle.getByTestId('teilnehmer-eintrag');
  const xWerte = new Set(await karten.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left))));
  if (breite >= 1100) expect(xWerte.size).toBeGreaterThan(1);
  if (breite < 700) expect(xWerte.size).toBe(1);
  await alle.getByRole('button', { name: 'SV Schleswig – nur diese zeigen' }).click();
  await expect(alle.getByTestId('teilnehmer-eintrag')).toHaveCount(3);
  await alle.getByRole('button', { name: 'Alle', exact: true }).click();
  await expect(alle.getByTestId('teilnehmer-eintrag')).toHaveCount(9);
  await layoutPruefen(page);
  await bild(page, '83-teilnehmer');
  // Fehler behoben: „Spielerpool verwalten“ bleibt im Turnier
  await alle.getByRole('button', { name: 'Aus Spielerpool hinzufügen' }).click();
  await alle.getByRole('link', { name: /Spielerpool/ }).first().click();
  await expect(nav.getByRole('link', { name: 'Spielerpool', exact: true })).toHaveAttribute('aria-current', 'page');

  // Je Konkurrenz: Spieler ersetzen (Krankheit, Gegner einverstanden)
  await reiterOeffnen(page, /^Teilnehmer/);
  await tabs.getByRole('link', { name: 'Teilnehmer je Konkurrenz' }).click();
  const absch = await teilnehmerKonkurrenz(page, 'Herren');
  if (await absch.evaluate((e) => e.tagName === 'DETAILS' && !(e as HTMLDetailsElement).open)) await absch.locator('summary').click();
  const ers = absch.getByTestId('ersetzen');
  // Dirk steht noch an Tisch 1: erst Aufruf zurücknehmen
  await ers.getByLabel('Wer fällt aus?').selectOption({ label: 'Dirk Dahl' });
  await ers.getByLabel('Wer spielt weiter?').selectOption({ label: 'Xaver Xylander' });
  await expect(absch.getByText(/steht gerade an einem Tisch/)).toBeVisible();
  await expect(ers.getByTestId('ersetzen-knopf')).toBeDisabled();
  await ers.getByLabel('Wer fällt aus?').selectOption({ label: 'Carl Clausen' });
  page.once('dialog', (d) => void d.accept());
  await ers.getByTestId('ersetzen-knopf').click();
  await expect(absch.getByTestId('ersetzungen')).toContainText('Xaver Xylander für Carl Clausen');
  await expect(absch.getByTestId('teilnehmerliste')).toContainText('Xaver Xylander');
  await expect(absch.getByTestId('teilnehmerliste')).not.toContainText('Carl Clausen');
  await bild(page, '84-ersetzen');

  // Kasse: Meldungen zuerst, Beträge und Siegprämien aufklappbar darunter
  await reiterOeffnen(page, 'Check-in');
  // ohne Startgeld gibt es keinen Abschnitt „Beträge“ (mit Startgeld: etappe18.spec.ts)
  await expect(page.getByTestId('kasse-liste')).toBeVisible();
  await expect(page.getByTestId('kasse-betraege')).toHaveCount(0);
  if (pc) {
    // ab 0.23 spaltenweise: erst nach unten, dann nach rechts – die Spalten beginnen auf gleicher Höhe
    const tops = await page.getByTestId('kasse-liste').locator('> ul').evaluateAll((els) => els.slice(0, 2).map((e) => e.getBoundingClientRect().top));
    expect(tops.length).toBe(2);
    expect(Math.abs(tops[0]! - tops[1]!)).toBeLessThan(4);
  }
  await layoutPruefen(page);
  await bild(page, '85-kasse');

  expect(fehler).toEqual([]);
});
