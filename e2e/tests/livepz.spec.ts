import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { reiterOeffnen } from './hilfen';
import { ADMIN } from './einrichten';

/**
 * 0.22, ab 0.38 nur Handeingabe: Wertung prüfen – auf Handy, Tablet und PC. Die App liest aus rechtlichen Gründen
 * nichts aus TischtennisLive, myTischtennis oder click-TT aus. TischtennisLive wird nie wirklich aufgerufen:
 * Anfragen dorthin fängt der Test ab.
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

/** <details> aufklappen, falls zu (links in die Zeile klicken, nicht auf ein ⓘ) */
async function aufklappen(d: Locator) {
  // Bei einer Konkurrenzkarte trägt seit 0.33 nur noch ihr Kopf das open-Attribut.
  const kopf = d.getByTestId('konkurrenz-kopf');
  const ziel = (await kopf.count()) ? kopf : d;
  if (!(await ziel.evaluate((e) => (e as HTMLDetailsElement).open))) await ziel.locator('summary').first().click({ position: { x: 12, y: 12 } });
  await expect(ziel).toHaveAttribute('open', '');
}

test('Wertung prüfen: Werte von Hand, Vereinsnummer von Hand, Hinweis statt Anleitung', async ({ page }, info) => {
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

  // Teilnehmer anlegen; Vereinsnamen kommen als Vorschlag (ohne Sammelposten)
  await reiterOeffnen(page, /^Teilnehmer/);
  await page.getByRole('button', { name: '+ Neuer Teilnehmer' }).click();
  const form = page.locator('form.spielerform');
  const vereinFeld = form.getByLabel('Verein', { exact: true });
  const liste = await vereinFeld.getAttribute('list');
  expect(await page.locator(`datalist#${liste} option[value="TuS Collegia Jübek"]`).count()).toBe(1);
  expect(await page.locator(`datalist#${liste} option[value="Gastverein"]`).count()).toBe(0);
  // Im Turnier gibt es kein Feld für die Spieler-Nr. (nur im Spielerpool)
  await expect(form.getByTestId('pool-ttlive')).toHaveCount(0);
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
  await expect(page.getByTestId('abgleich-warnung')).toContainText('3 Teilnehmende haben noch keinen geprüften LivePZ-Wert.');
  await page.getByTestId('abgleich-warnung').getByRole('link', { name: 'Zur Prüfung →' }).click();

  const abschnitt = page.getByTestId('abschnitt-abgleich');
  await expect(abschnitt).toBeVisible();
  await expect(abschnitt.getByRole('heading', { name: 'Wertung prüfen' })).toBeVisible();
  await expect(abschnitt.getByTestId('abgleich-rechtshinweis')).toHaveText('Aus rechtlichen Gründen kann die App keine Daten aus TischtennisLive, myTischtennis oder click-TT auslesen. Bitte tragt die geprüften Werte von Hand ein.');
  // Kein Einfügefeld, keine Anleitung, keine Quellenlinks
  await expect(abschnitt.locator('textarea')).toHaveCount(0);
  await expect(abschnitt.getByText(/Strg\+V|einfügen|Anleitung/i)).toHaveCount(0);
  await expect(abschnitt.locator('a[href*="mytischtennis"]')).toHaveCount(0);
  await expect(abschnitt.getByTestId('abgleich-offen')).toHaveText('3 offen');
  const verein = abschnitt.getByTestId('abgleich-verein');
  await expect(verein).toHaveCount(1);

  // Vereinsnummer von Hand: erst dann gibt es „Vereins-Rangliste öffnen“ (Formular per POST)
  await expect(verein.getByTestId('abgleich-oeffnen')).toHaveCount(0);
  await verein.getByTestId('abgleich-vereinsnr').fill('368');
  await verein.getByTestId('abgleich-vereinsnr').blur();
  const [fenster] = await Promise.all([page.waitForEvent('popup'), verein.getByTestId('abgleich-oeffnen').click()]);
  await fenster.waitForLoadState();
  await fenster.close();
  expect(anTtlive).toHaveLength(1);
  expect(anTtlive[0]!.methode).toBe('POST');
  expect(anTtlive[0]!.adresse).toBe('https://ttvsh.tischtennislive.de/default.aspx?L1=Ergebnisse&L2=LivePZ&Action=Filter');
  expect(new URLSearchParams(anTtlive[0]!.daten).get('Verein')).toBe('368');

  // Geprüfte Werte von Hand eintragen
  const person = (n: string) => abschnitt.getByTestId('abgleich-person').filter({ hasText: n });
  await person('Hans-Peter Jensen').getByTestId('abgleich-hand').fill('abc');
  await expect(person('Hans-Peter Jensen').getByRole('alert')).toHaveText('Bitte eine Zahl von 0 bis 4000 eingeben.');
  await person('Hans-Peter Jensen').getByTestId('abgleich-hand').fill('1612');
  await expect(person('Hans-Peter Jensen').getByTestId('abgleich-abweichung')).toHaveText('+112');
  await person('Anna Müller').getByTestId('abgleich-hand').fill('1388');
  await expect(person('Anna Müller').getByTestId('abgleich-abweichung')).toHaveText('−12');
  await expect(person('Uwe Schmidt').getByTestId('abgleich-bestaetigen')).toHaveText('Wert stimmt');
  await expect(abschnitt.getByTestId('abgleich-alle')).toHaveText('Eingetragene übernehmen (2)');
  await layoutPruefen(page, abschnitt);
  await bild(page, '95-wertung-pruefen', abschnitt);
  await abschnitt.getByTestId('abgleich-alle').click();
  await expect(abschnitt.getByText('2 Werte übernommen.')).toBeVisible();
  await expect(abschnitt.getByTestId('abgleich-offen')).toHaveText('1 offen');
  await person('Uwe Schmidt').getByTestId('abgleich-bestaetigen').click();
  await expect(abschnitt.getByTestId('abgleich-offen')).toHaveText('alle geprüft');
  await expect(abschnitt.getByTestId('abgleich-person')).toHaveCount(0);
  await expect(abschnitt.getByTestId('abgleich-verein-fertig')).toBeVisible();
  await expect(page.getByTestId('tab-abgleich')).toHaveText('Wertung prüfen');
  await expect(abschnitt.getByTestId('abgleich-verein-chip')).toContainText('✓');
  await abschnitt.getByTestId('abgleich-fertige').check();
  await expect(person('Hans-Peter Jensen').getByTestId('abgleich-geprueft')).toContainText('✓ LivePZ geprüft am');
  await expect(person('Uwe Schmidt').getByText('angegeben: 1200')).toBeVisible();
  await bild(page, '96-wertung-geprueft', abschnitt);
  await abschnitt.getByTestId('abgleich-fertige').uncheck();

  // Prüfung neu starten – Vermerke offen, Werte bleiben
  page.once('dialog', (d) => void d.accept());
  await abschnitt.getByTestId('abgleich-neustart').click();
  await expect(abschnitt.getByTestId('abgleich-offen')).toHaveText('3 offen');
  await expect(page.getByTestId('tab-abgleich')).toHaveText('Wertung prüfen (3)');
  await expect(person('Hans-Peter Jensen').getByText('angegeben: 1612')).toBeVisible();
  await layoutPruefen(page, abschnitt);
  await bild(page, '96b-wertung-neustart', abschnitt);
  for (let i = 0; i < 3; i++) await abschnitt.getByTestId('abgleich-bestaetigen').first().click();
  await expect(abschnitt.getByTestId('abgleich-offen')).toHaveText('alle geprüft');

  // Kein Hinweis mehr vor der Auslosung
  await reiterOeffnen(page, 'Konkurrenzen');
  await aufklappen(page.getByTestId('konkurrenz').filter({ hasText: 'Herren' }));
  await expect(page.getByTestId('auslosen')).toBeVisible();
  await expect(page.getByTestId('abgleich-warnung')).toHaveCount(0);

  // Einstellungen: Q-TTR → wieder offen; eigene Werte → keine Prüfung
  await reiterOeffnen(page, 'Einstellungen');
  const einst = page.getByTestId('abschnitt-wertung');
  await expect(einst.getByTestId('wertung-livepz')).toBeChecked();
  await expect(einst.getByTestId('wertung-stand').locator('option')).toHaveCount(6);
  await einst.getByTestId('wertung-stand').selectOption('eigen');
  await einst.getByTestId('wertung-stichtag').fill('2027-03-31');
  await layoutPruefen(page, einst);
  await bild(page, '97-wertung-einstellung', einst);
  await einst.getByTestId('wertung-stichtag-ok').click();
  await expect(einst.getByTestId('wertung-stand')).toHaveValue('20270331');
  await expect(einst.getByTestId('wertung-stand').locator('option:checked')).toHaveText('Stichtag 31.03.2027');
  await einst.getByTestId('wertung-stand').selectOption('aktuell');
  await expect(einst.getByTestId('wertung-stand')).toHaveValue('aktuell');
  await einst.getByTestId('wertung-qttr').check();
  await expect(einst.getByText('Gespeichert.')).toBeVisible();
  await reiterOeffnen(page, /^Teilnehmer/);
  await expect(page.getByTestId('tab-abgleich')).toHaveText('Wertung prüfen (3)');
  await page.getByTestId('tab-abgleich').click();
  await expect(abschnitt.getByTestId('abgleich-offen')).toHaveText('3 offen');
  await expect(abschnitt.getByTestId('abgleich-rechtshinweis')).toBeVisible();
  await expect(abschnitt.getByTestId('abgleich-vereinsnr')).toHaveCount(0);
  await reiterOeffnen(page, 'Einstellungen');
  await einst.getByTestId('wertung-eigen').check();
  await expect(einst.getByTestId('wertung-stand')).toHaveCount(0);
  await reiterOeffnen(page, /^Teilnehmer/);
  await page.getByTestId('tab-abgleich').click();
  await expect(abschnitt.getByText('Für dieses Turnier gelten eigene Werte')).toBeVisible();

  expect(fehler).toEqual([]);
});

test('Spielerpool: Spieler-Nr. auf TischtennisLive von Hand, kein Werkzeug für die Vereinsliste', async ({ page }, info) => {
  await page.goto('./#/anmelden');
  await page.getByLabel('E-Mail').fill(ADMIN.email);
  await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.passwort);
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.getByTestId('neues-turnier')).toBeVisible();
  await page.goto('./#/verwaltung');
  await expect(page.getByRole('heading').first()).toBeVisible();
  await expect(page.getByTestId('admin-vereinsliste')).toHaveCount(0);
  await expect(page.getByText('Seitenquelltext')).toHaveCount(0);

  await page.goto('./#/');
  await page.getByTestId('neues-turnier').click();
  await page.getByLabel('Name des Turniers').fill(`Pool-Nr ${info.project.name}`);
  await page.getByRole('button', { name: 'Turnier anlegen' }).click();
  await expect(page.getByText('Verbunden')).toBeVisible();
  await reiterOeffnen(page, 'Spielerpool');
  await page.getByRole('button', { name: '+ Spieler anlegen' }).click();
  const nachname = `Nummer${info.project.name}`;
  await page.getByLabel('Vorname', { exact: true }).fill('Lena');
  await page.getByLabel('Nachname', { exact: true }).fill(nachname);
  await page.getByLabel('TTR-Punkte', { exact: true }).fill('1450');
  const nr = page.getByTestId('pool-ttlive');
  await nr.fill('12ab');
  await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Spieler-Nr.: bitte nur Ziffern eingeben.');
  await nr.fill('22496');
  await layoutPruefen(page, page.locator('form.spielerform'));
  await bild(page, '98-pool-spielernr', page.locator('form.spielerform'));
  await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
  const zeile = page.getByTestId('pool-liste').locator('li').filter({ hasText: `Lena ${nachname}` });
  await expect(zeile.getByRole('link', { name: /^LivePZ-Verlauf/ })).toHaveAttribute('href', /L2P=22496/);
  // Nummer wieder entfernen
  await zeile.getByRole('button', { name: 'Bearbeiten' }).click();
  await expect(page.getByTestId('pool-ttlive')).toHaveValue('22496');
  await page.getByTestId('pool-ttlive').fill('');
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(zeile.getByRole('link', { name: /^LivePZ-Verlauf/ })).toHaveCount(0);
  // Aufräumen (wiederholte Läufe gegen denselben Server)
  page.once('dialog', (d) => void d.accept());
  await zeile.getByRole('button', { name: /^Löschen/ }).click();
  await expect(zeile).toHaveCount(0);
});
