import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { reiterOeffnen } from './hilfen';
import { ADMIN } from './einrichten';

/**
 * 0.22: LivePZ-Abgleich (TTVSH/TischtennisLive) und TTVSH-Vereinsliste – auf Handy, Tablet und PC.
 * TischtennisLive wird nie wirklich aufgerufen: Anfragen dorthin fängt der Test ab.
 */

async function bild(page: Page, name: string, bereich?: Locator) {
  const ordner = `bilder/${test.info().project.name}`;
  mkdirSync(ordner, { recursive: true });
  if (bereich) await bereich.screenshot({ path: `${ordner}/${name}.png` });
  else await page.screenshot({ path: `${ordner}/${name}.png`, fullPage: true });
}

async function layoutPruefen(page: Page, bereich?: Locator) {
  const breit = await page.evaluate(() => document.scrollingElement!.scrollWidth - document.scrollingElement!.clientWidth);
  expect(breit, 'waagerechter Scrollbalken').toBeLessThanOrEqual(1);
  if (!bereich) return;
  const zuKlein = await bereich.locator('button:visible:not(.knopf-hilfe), select:visible, a.knopf:visible, input:visible:not([type=checkbox]):not([type=radio]), textarea:visible, summary:visible').evaluateAll((els) =>
    els.filter((e) => { const h = e.getBoundingClientRect().height; return h > 0 && h < 44; }).map((e) => `${e.tagName} ${(e.textContent ?? '').trim().slice(0, 30)} ${Math.round(e.getBoundingClientRect().height)}px`),
  );
  expect(zuKlein, 'Touch-Ziele unter 44 px').toEqual([]);
}

/** So kommt die Vereins-Rangliste beim Kopieren aus dem Browser in die Zwischenablage (text/html) */
const LISTE = `<table><tr><th>#</th><th>Spieler</th><th>Geschlecht</th><th>Verein</th><th>LivePZ</th></tr>
<tr><td>1</td><td><a href="default.aspx?L1=Public&amp;L2=Kontakt&amp;L2P=22496&amp;Page1=Bilanz">Jensen, Hans-Peter</a></td><td>m</td><td>TuS Collegia Jübek</td><td>1612</td></tr>
<tr><td>2</td><td><a href="default.aspx?L1=Public&amp;L2=Kontakt&amp;L2P=71902">Müller, Anna</a></td><td>w</td><td>TuS Collegia Jübek</td><td><img src="Stern.png"> 1388</td></tr>
<tr><td>3</td><td><a href="default.aspx?L1=Public&amp;L2=Kontakt&amp;L2P=5555">Schmidt, Uwe</a></td><td>m</td><td>TuS Collegia Jübek</td><td>[829]</td></tr>
<tr><td>4</td><td><a href="default.aspx?L1=Public&amp;L2=Kontakt&amp;L2P=6666">Schmidt, Uwe</a></td><td>m</td><td>TuS Collegia Jübek</td><td>1201</td></tr>
<tr><td>5</td><td><a href="default.aspx?L1=Public&amp;L2=Kontakt&amp;L2P=7777">Fremd, Fritz</a></td><td>m</td><td>TuS Collegia Jübek</td><td>1100</td></tr></table>`;

/** <details> aufklappen, falls zu (links in die Zeile klicken, nicht auf ein ⓘ) */
async function aufklappen(d: Locator) {
  // Bei einer Konkurrenzkarte trägt seit 0.33 nur noch ihr Kopf das open-Attribut.
  const kopf = d.getByTestId('konkurrenz-kopf');
  const ziel = (await kopf.count()) ? kopf : d;
  if (!(await ziel.evaluate((e) => (e as HTMLDetailsElement).open))) await ziel.locator('summary').first().click({ position: { x: 12, y: 12 } });
  await expect(ziel).toHaveAttribute('open', '');
}

async function einfuegen(feld: Locator, html: string, text = '') {
  await feld.evaluate((el, [h, t]) => {
    const dt = new DataTransfer();
    dt.setData('text/html', h!);
    dt.setData('text/plain', t || 'x');
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, [html, text]);
}

test('LivePZ-Abgleich: Vereinsliste öffnen, einfügen, zuordnen, übernehmen', async ({ page }, info) => {
  const geraet = info.project.name;
  const fehler: string[] = [];
  page.on('pageerror', (e) => fehler.push(e.message));
  // Anfragen an TischtennisLive abfangen (POST des Formulars)
  const anTtlive: { methode: string; daten: string; adresse: string }[] = [];
  await page.context().route('https://ttvsh.tischtennislive.de/**', async (r) => {
    anTtlive.push({ methode: r.request().method(), daten: r.request().postData() ?? '', adresse: r.request().url() });
    await r.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Vereins-Rangliste</h1>' });
  });

  await page.goto('./#/anmelden');
  await page.getByLabel('E-Mail').fill(ADMIN.email);
  await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.passwort);
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await page.getByTestId('neues-turnier').click();
  await page.getByLabel('Name des Turniers').fill(`LivePZ-Cup ${geraet}`);
  await page.getByLabel('Startdatum', { exact: true }).fill('2027-12-11');
  await page.getByRole('button', { name: 'Turnier anlegen' }).click();
  await expect(page.getByText('Verbunden')).toBeVisible();

  await reiterOeffnen(page, 'Konkurrenzen');
  await page.getByLabel('Name', { exact: true }).fill('Herren');
  await page.getByLabel(/Jeder gegen jeden/).check();
  await page.getByRole('button', { name: 'Konkurrenz anlegen' }).click();
  await expect(page.getByTestId('konkurrenz').filter({ hasText: 'Herren' })).toBeVisible();

  // Teilnehmer anlegen; der Verein wird aus der TTVSH-Liste vorgeschlagen
  await reiterOeffnen(page, /^Teilnehmer/);
  await page.getByRole('button', { name: '+ Neuer Teilnehmer' }).click();
  const form = page.locator('form.spielerform');
  const vereinFeld = form.getByLabel('Verein', { exact: true });
  const liste = await vereinFeld.getAttribute('list');
  expect(await page.locator(`datalist#${liste} option[value="TuS Collegia Jübek"]`).count()).toBe(1);
  expect(await page.locator(`datalist#${liste} option[value="Gastverein"]`).count()).toBe(0);
  await page.getByRole('group', { name: /Gleich melden für/ }).getByRole('checkbox', { name: 'Herren' }).check();
  await form.getByLabel(/Weitere Spieler vom gleichen Verein/).check();
  for (const [vn, nn, ttr] of [['Hans-Peter', 'Jensen', '1500'], ['Anna', 'Müller', '1400'], ['Uwe', 'Schmidt', '1200']] as const) {
    await form.getByLabel('Vorname').fill(vn);
    await form.getByLabel('Nachname').fill(nn);
    if (!(await vereinFeld.inputValue())) await vereinFeld.fill('TuS Collegia Jübek');
    await form.getByRole('textbox', { name: 'TTR-Punkte' }).fill(ttr);
    await form.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
    await expect(page.getByText(`${vn} ${nn}`).first()).toBeVisible();
  }

  // Vor der Auslosung: Hinweis auf 3 ungeprüfte
  await reiterOeffnen(page, 'Konkurrenzen');
  await aufklappen(page.getByTestId('konkurrenz').filter({ hasText: 'Herren' }));
  await expect(page.getByTestId('abgleich-warnung')).toContainText('3 Teilnehmende sind noch nicht mit der LivePZ abgeglichen');
  await page.getByTestId('abgleich-warnung').getByRole('link', { name: 'Zum Abgleich →' }).click();

  const abschnitt = page.getByTestId('abschnitt-abgleich');
  await expect(abschnitt).toBeVisible();
  await expect(abschnitt.getByTestId('abgleich-offen')).toHaveText('3 offen');
  const verein = abschnitt.getByTestId('abgleich-verein');
  await expect(verein).toHaveCount(1);
  await expect(verein.getByTestId('abgleich-vereinwahl')).toHaveValue('368');

  // Vereinsliste öffnen: neues Fenster, Formular per POST wie auf TischtennisLive
  const [fenster] = await Promise.all([page.waitForEvent('popup'), verein.getByTestId('abgleich-oeffnen').click()]);
  await fenster.waitForLoadState();
  await fenster.close();
  expect(anTtlive).toHaveLength(1);
  expect(anTtlive[0]!.methode).toBe('POST');
  expect(anTtlive[0]!.adresse).toBe('https://ttvsh.tischtennislive.de/default.aspx?L1=Ergebnisse&L2=LivePZ&Action=Filter');
  expect(new URLSearchParams(anTtlive[0]!.daten).get('Verein')).toBe('368');
  expect(new URLSearchParams(anTtlive[0]!.daten).get('Typ')).toBe('1');

  // Tabelle einfügen
  await einfuegen(verein.getByTestId('abgleich-einfuegen'), LISTE);
  await expect(verein.getByTestId('abgleich-gelesen')).toHaveText('5 Zeilen gelesen');
  await expect(verein.getByTestId('abgleich-einfuegen')).toHaveValue('');
  const person = (n: string) => abschnitt.getByTestId('abgleich-person').filter({ hasText: n });
  await expect(person('Hans-Peter Jensen').getByTestId('abgleich-gefunden')).toHaveText('1612');
  await expect(person('Hans-Peter Jensen').getByTestId('abgleich-abweichung')).toHaveText('+112');
  await expect(person('Anna Müller').getByText('★ unter 10 Spiele')).toBeVisible();
  await expect(person('Anna Müller').getByTestId('abgleich-abweichung')).toHaveText('−12');
  // Fremde aus der Liste erscheinen nicht
  await expect(abschnitt.getByText('Fritz')).toHaveCount(0);
  // Zwei gleichnamige: Auswahl nötig
  const wahl = person('Uwe Schmidt').getByTestId('abgleich-wahl');
  await expect(wahl).toBeVisible();
  await expect(abschnitt.getByTestId('abgleich-alle')).toHaveText('Alle übernehmen (2)');
  await layoutPruefen(page, abschnitt);
  await bild(page, '95-livepz-abgleich', abschnitt);
  await wahl.selectOption({ label: 'Schmidt, Uwe · TuS Collegia Jübek · 1201' });
  await expect(abschnitt.getByTestId('abgleich-alle')).toHaveText('Alle übernehmen (3)');
  await abschnitt.getByTestId('abgleich-alle').click();
  await expect(abschnitt.getByText('3 Werte übernommen.')).toBeVisible();
  await expect(abschnitt.getByTestId('abgleich-offen')).toHaveText('alle geprüft');
  // ab 0.23: Übernommene verschwinden, Zahl am Karteireiter nur noch offene
  await expect(abschnitt.getByTestId('abgleich-person')).toHaveCount(0);
  await expect(abschnitt.getByTestId('abgleich-verein-fertig')).toBeVisible();
  await expect(page.getByTestId('tab-abgleich')).toHaveText('Wertung abgleichen');
  await expect(abschnitt.getByTestId('abgleich-verein-chip')).toContainText('✓');
  await abschnitt.getByTestId('abgleich-fertige').check();
  await expect(person('Hans-Peter Jensen').getByTestId('abgleich-geprueft')).toContainText('✓ LivePZ geprüft am');
  await expect(person('Hans-Peter Jensen').getByRole('link', { name: 'LivePZ-Verlauf ↗' })).toHaveAttribute('href', /L2P=22496/);
  await bild(page, '96-livepz-uebernommen', abschnitt);

  // ab 0.23: Wertung neu starten – Vermerke offen, bisherige Werte als Vorschlag
  await expect(abschnitt.getByTestId('abgleich-anleitung')).not.toHaveAttribute('open', '');
  await abschnitt.getByRole('button', { name: 'Eingefügte Listen verwerfen' }).click();
  page.once('dialog', (d) => void d.accept());
  await abschnitt.getByTestId('abgleich-neustart').click();
  await expect(abschnitt.getByTestId('abgleich-offen')).toHaveText('3 offen');
  await expect(page.getByTestId('tab-abgleich')).toHaveText('Wertung abgleichen (3)');
  await expect(person('Hans-Peter Jensen').getByTestId('abgleich-bisher')).toHaveText('1612');
  await expect(abschnitt.getByTestId('abgleich-alle')).toHaveText('Alle übernehmen (3)');
  await layoutPruefen(page, abschnitt);
  await bild(page, '96b-livepz-neustart', abschnitt);
  await abschnitt.getByTestId('abgleich-alle').click();
  await expect(abschnitt.getByTestId('abgleich-offen')).toHaveText('alle geprüft');

  // Kein Hinweis mehr vor der Auslosung
  await reiterOeffnen(page, 'Konkurrenzen');
  await aufklappen(page.getByTestId('konkurrenz').filter({ hasText: 'Herren' }));
  await expect(page.getByTestId('auslosen')).toBeVisible();
  await expect(page.getByTestId('abgleich-warnung')).toHaveCount(0);

  // Einstellungen: Q-TTR → wieder offen; eigene Werte → kein Abgleich
  await reiterOeffnen(page, 'Einstellungen');
  const einst = page.getByTestId('abschnitt-wertung');
  await expect(einst.getByTestId('wertung-livepz')).toBeChecked();
  await expect(einst.getByTestId('wertung-stand').locator('option')).toHaveCount(6);
  // 0.24: eigener Stichtag laut Ausschreibung
  await einst.getByTestId('wertung-stand').selectOption('eigen');
  await einst.getByTestId('wertung-stichtag').fill('2027-03-31');
  await layoutPruefen(page, einst);
  await bild(page, '97-livepz-einstellung', einst);
  await einst.getByTestId('wertung-stichtag-ok').click();
  await expect(einst.getByTestId('wertung-stand')).toHaveValue('20270331');
  await expect(einst.getByTestId('wertung-stand').locator('option:checked')).toHaveText('Stichtag 31.03.2027');
  await einst.getByTestId('wertung-stand').selectOption('aktuell');
  await expect(einst.getByTestId('wertung-stand')).toHaveValue('aktuell');
  await einst.getByTestId('wertung-qttr').check();
  await expect(einst.getByText('Gespeichert.')).toBeVisible();
  await reiterOeffnen(page, /^Teilnehmer/);
  await expect(page.getByTestId('tab-abgleich')).toHaveText('Wertung abgleichen (3)');
  await page.getByTestId('tab-abgleich').click();
  await expect(abschnitt.getByTestId('abgleich-offen')).toHaveText('3 offen');
  await expect(abschnitt.getByRole('link', { name: 'myTischtennis.de öffnen ↗' })).toBeVisible();
  await reiterOeffnen(page, 'Einstellungen');
  await einst.getByTestId('wertung-eigen').check();
  await expect(einst.getByTestId('wertung-stand')).toHaveCount(0);
  await reiterOeffnen(page, /^Teilnehmer/);
  await page.getByTestId('tab-abgleich').click();
  await expect(abschnitt.getByText('Für dieses Turnier gelten eigene Werte')).toBeVisible();

  expect(fehler).toEqual([]);
});

test('Verwaltung: TTVSH-Vereinsliste prüfen und als Datei herunterladen', async ({ page }) => {
  await page.goto('./#/anmelden');
  await page.getByLabel('E-Mail').fill(ADMIN.email);
  await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.passwort);
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.getByTestId('neues-turnier')).toBeVisible();
  await page.goto('./#/verwaltung');
  const k = page.getByTestId('admin-vereinsliste');
  await aufklappen(k);
  await expect(k.getByTestId('vereinsliste-stand')).toContainText('Stand 28.11.2026');
  await k.getByTestId('vereinsliste-feld').fill('<select name="Verein"><option value="0">bitte wählen</option>' + Array.from({ length: 25 }, (_, i) => `<option value="${9000 + i}">Verein ${i}</option>`).join('') + '<option value="368">TuS Collegia J&uuml;bek</option></select>');
  await k.getByTestId('vereinsliste-pruefen').click();
  await expect(k.getByTestId('vereinsliste-vergleich')).toContainText('25 neu');
  await expect(k.getByTestId('vereinsliste-feld')).toHaveValue('');
  await expect(k.getByTestId('vereinsliste-vielesweg')).toBeVisible();
  await layoutPruefen(page, k);
  await bild(page, '98-vereinsliste', k);
  const [download] = await Promise.all([page.waitForEvent('download'), k.getByTestId('vereinsliste-herunterladen').click()]);
  expect(download.suggestedFilename()).toBe('ttvsh-vereine.json');
});
