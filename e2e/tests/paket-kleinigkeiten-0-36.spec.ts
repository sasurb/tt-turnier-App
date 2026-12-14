import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { ADMIN } from './einrichten';
import { reiterOeffnen, teilnehmerTab, tischeOeffnen } from './hilfen';

const API_URL = `http://127.0.0.1:${process.env.PORT ?? 8090}/api/index.php`;

/** Paket 0.36: Spielabbruch/Fortsetzen, Konkurrenztage, Kassenjahrgang, Startlogo und Baumdruck. */

async function api(request: APIRequestContext, aktion: string, daten: Record<string, unknown>, token?: string, query = '') {
  const r = await request.post(`${API_URL}?r=${aktion}${query}`, { data: daten, headers: token ? { 'X-TT-Token': token } : {} });
  const text = await r.text();
  let a: { fehler?: string; meldung?: string };
  try { a = JSON.parse(text); } catch { throw new Error(`${aktion}: HTTP ${r.status()} ${text.slice(0, 180)}`); }
  if (!r.ok() || a.fehler) throw new Error(`${aktion}: ${a.meldung ?? a.fehler ?? r.status()}`);
  return a;
}

let ereignisFolge = 0;
async function senden(request: APIRequestContext, token: string, turnier: string, art: string, daten: Record<string, unknown>) {
  const n = ereignisFolge++;
  const a = await api(request, 'events', {
    ereignisse: [{
      id: `p36-${test.info().project.name}-${Date.now()}-${n}`, art, daten, geraet: 'paket-036-test',
      zeit: new Date(Date.now() - 120_000 + n * 500).toISOString(),
    }],
  }, token, `&turnier=${turnier}`) as { abgelehnt?: unknown[] };
  if (a.abgelehnt?.length) throw new Error(`${art} abgelehnt: ${JSON.stringify(a.abgelehnt)}`);
  return a;
}

async function bild(page: Page, name: string) {
  const ordner = `bilder/${test.info().project.name}`;
  mkdirSync(ordner, { recursive: true });
  await page.screenshot({ path: `${ordner}/${name}.png`, fullPage: true, scale: 'css' });
}

async function layoutPruefen(page: Page) {
  const layout = await page.evaluate(() => {
    const el = document.scrollingElement!;
    return { breit: el.scrollWidth - el.clientWidth, breite: el.clientWidth };
  });
  expect(layout.breit, `waagerechter Scrollbalken bei ${layout.breite}px`).toBeLessThanOrEqual(1);
}

async function adminAnmelden(page: Page) {
  await page.goto('./#/anmelden');
  await page.getByLabel('E-Mail').fill(ADMIN.email);
  await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.passwort);
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Konto-Menü' })).toBeVisible();
}

async function lokalId(page: Page): Promise<string> {
  const id = await page.evaluate(() => {
    const liste = JSON.parse(localStorage.getItem('ttgpt:tt.turniere') ?? '[]') as { id: string; zuletzt: string }[];
    return liste.sort((a, b) => a.zuletzt < b.zuletzt ? 1 : -1)[0]?.id ?? '';
  });
  expect(id).toMatch(/^l/);
  return id;
}

async function schnellesSpiel(page: Page, namen: string[]) {
  await page.goto('./');
  await page.getByTestId('schnelles-spiel').click();
  await page.getByTestId('schnell-modus').selectOption('ko');
  await page.getByTestId('schnell-namen').fill(namen.join('\n'));
  await page.getByTestId('schnell-los').click();
  await expect(page.getByTestId('spiel').first()).toBeVisible();
}

/** Doppel-K.-o. wird bewusst nicht im Schnellspiel angeboten: reguläre Konkurrenz mit denselben Teilnehmern. */
async function doppelKoSpiel(page: Page, namen: string[]) {
  await page.goto('./');
  await page.getByTestId('schnelles-spiel').click();
  await page.getByLabel('Nur Teilnehmer anlegen, Konkurrenzen später einrichten').check();
  await page.getByTestId('schnell-namen').fill(namen.join('\n'));
  await page.getByTestId('schnell-los').click();
  await expect(page.getByRole('button', { name: /Neue Konkurrenz|Konkurrenz anlegen/ }).first()).toBeVisible();
  const neu = page.getByRole('button', { name: /Neue Konkurrenz/ });
  if (await neu.isVisible()) await neu.click();
  await page.getByLabel('Name', { exact: true }).fill('Doppel-K.-o.-Drucktest');
  await page.getByLabel(/Doppel-K\.-o\./).check();
  await page.getByRole('button', { name: 'Konkurrenz anlegen' }).click();
  const karte = page.getByTestId('konkurrenz');
  for (const name of namen) await karte.getByRole('checkbox', { name, exact: true }).check();
  await karte.getByRole('button', { name: 'Auslosen' }).click();
  page.once('dialog', (d) => void d.accept());
  await karte.getByTestId('starten').click();
  await expect(karte.getByTestId('starten')).toHaveCount(0);
}

async function tischStarten(page: Page) {
  await page.getByTestId('tisch-1').getByRole('button', { name: 'Tisch 1: frei' }).click();
  const auswahl = page.getByTestId('tisch-auswahl');
  await auswahl.getByTestId('tisch-belegen').click();
  await page.getByTestId('aufrufen').click();
  await expect(page.getByTestId('tisch-1')).toContainText('aufgerufen');
  await page.getByTestId('tisch-1').getByRole('button', { name: /^Tisch 1: .+ gegen .+/ }).click();
  await auswahl.getByTestId('tisch-start').click();
  await expect(page.getByTestId('tisch-1')).toContainText('läuft');
}

async function helferKontext(browser: Browser) {
  const u = test.info().project.use;
  return browser.newContext({
    viewport: u.viewport,
    isMobile: u.isMobile,
    hasTouch: u.hasTouch,
    deviceScaleFactor: u.deviceScaleFactor,
    userAgent: u.userAgent,
    baseURL: u.baseURL,
    locale: 'de-DE',
  });
}

test('Konkurrenztag überall, Kassenjahrgang nur mit Recht und exakte Sichtbarkeit der Spielverwaltung', async ({ page, request, browser }) => {
  test.setTimeout(240_000);
  const fehler: string[] = [];
  page.on('pageerror', (e) => fehler.push(e.message));
  const name = `Wochenende ${test.info().project.name} ${Date.now()}`;
  const a = await api(request, 'login', ADMIN);
  const kontoToken = (a as { token: string }).token;
  const neu = await api(request, 'turnier.anlegen', { name, datum: '2027-07-10' }, kontoToken) as { turnier: { id: string }; token: string };
  const id = neu.turnier.id;
  const token = neu.token;
  await senden(request, token, id, 'turnier.daten', { enddatum: '2027-07-11', tische: 2, startgeldKassieren: true });
  await senden(request, token, id, 'spieler.angelegt', { id: 'frei', vorname: 'Jana', nachname: 'Frei', verein: 'TTC Test', jahrgang: 2010 });
  await senden(request, token, id, 'spieler.angelegt', { id: 'voll', vorname: 'Vera', nachname: 'Voll', verein: 'TTC Test', jahrgang: 1980 });
  await senden(request, token, id, 'konkurrenz.angelegt', {
    id: 'samstag',
    einst: { name: 'Samstag Jugend', modus: 'jgj', tag: '2027-07-10', beginn: '09:30', startgeld: 1000, ermaessigung: { betrag: 0, abJahrgang: 2010, text: 'Jugend' } },
  });
  await senden(request, token, id, 'konkurrenz.angelegt', {
    id: 'sonntag', einst: { name: 'Sonntag Offen', modus: 'jgj', tag: '2027-07-11', beginn: '13:15' },
  });
  for (const spieler of ['frei', 'voll']) await senden(request, token, id, 'teilnehmer.gemeldet', { konkurrenz: 'samstag', id: spieler });
  await senden(request, token, id, 'auslosung.gesetzt', { konkurrenz: 'samstag', phase: 'gruppen', zufall: 'p36', gruppen: [['frei', 'voll']] });
  await senden(request, token, id, 'phase.gestartet', { konkurrenz: 'samstag', phase: 'gruppen' });

  await adminAnmelden(page);
  await page.goto(`./#/t/${id}/konkurrenzen`);
  await page.getByRole('tab', { name: /Samstag Jugend/ }).click();
  const samstag = page.getByTestId('konkurrenz');
  await expect(samstag.getByTestId('konkurrenz-termin')).toContainText('10.07.2027');
  await expect(samstag.getByTestId('konkurrenz-termin')).toContainText('ab 09:30');
  await page.getByRole('tab', { name: /Sonntag Offen/ }).click();
  const sonntag = page.getByTestId('konkurrenz');
  await expect(sonntag.getByTestId('konkurrenz-termin')).toContainText('11.07.2027');
  await expect(sonntag.getByTestId('konkurrenz-termin')).toContainText('ab 13:15');
  await page.getByRole('tab', { name: /Samstag Jugend/ }).click();
  await samstag.getByTestId('konkurrenz-bearbeiten').click();
  await expect(samstag.getByTestId('konkurrenz-tag')).toHaveValue('2027-07-10');
  await expect(samstag.getByTestId('konkurrenz-tag').locator('option')).toHaveCount(2);
  await samstag.getByRole('button', { name: 'Abbrechen', exact: true }).click();
  await bild(page, 'p36-01-konkurrenztage');

  await reiterOeffnen(page, /Check-in|Kasse/);
  const kasse = page.getByTestId('kasse-liste');
  await expect(kasse.getByTestId('kasse-ermaessigt')).toHaveText('ermäßigt laut Selbstauskunft (Jahrgang 2010)');
  await expect(kasse).not.toContainText('Jahrgang 1980');
  await bild(page, 'p36-02-kasse-jahrgang');
  await page.goto(`./#/druck/${id}/kasse`);
  await expect(page.getByText('ermäßigt laut Selbstauskunft (Jahrgang 2010)', { exact: true })).toBeVisible();
  await expect(page.getByTestId('druck-werkzeug')).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByTestId('druck-werkzeug')).toBeHidden();
  const kassenPasst = () => page.locator('.kassentab').evaluate((e) =>
    e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().right <= document.documentElement.clientWidth + 1,
  );
  expect(await kassenPasst()).toBe(true);
  await page.emulateMedia({ media: 'screen' });
  expect(await kassenPasst()).toBe(true);
  await bild(page, 'p36-03-kassendruck');

  await page.goto(`./#/druck/${id}/gruppen`);
  const gruppenKopf = page.getByRole('heading', { name: /Samstag Jugend/ });
  await expect(gruppenKopf).toContainText('10.07.2027');
  await expect(gruppenKopf).toContainText('ab 09:30');

  // Zeitplan und laufende Partie für die Rechteprüfung. Die zuvor geprüfte Startgeldkasse
  // wird hier ausgeschaltet, damit ihre Zahlungssperre den Spielstart nicht überlagert.
  await senden(request, token, id, 'turnier.daten', { startgeldKassieren: false });
  await page.goto(`./#/t/${id}/tische`);
  await expect(page.getByTestId('zeitplan')).toContainText('10.07.2027');
  await expect(page.getByTestId('zeitplan')).toContainText('09:30');
  await tischStarten(page);
  await page.getByTestId('tisch-1').getByRole('button', { name: /^Tisch 1: .+ gegen .+/ }).click();
  await expect(page.getByTestId('tisch-auswahl').getByTestId('tisch-abbrechen')).toBeVisible();
  await page.keyboard.press('Escape');

  const codes = await api(request, 'codes.anlegen', {
    turnier: id, eintraege: [{ rolle: 'helfer', bezug: 'h-alt', name: 'Nur Alt-Aufruf', aufgaben: ['tischaufruf'] }],
  }, token) as { codes: { rolle: string; bezug: string; code?: string }[] };
  const code = codes.codes.find((c) => c.rolle === 'helfer' && c.bezug === 'h-alt')?.code;
  expect(code).toMatch(/^\d{6}$/);

  const zweites = await helferKontext(browser);
  try {
    const helfer = await zweites.newPage();
    await helfer.goto(`./#/c/${id}/${code}`);
    await expect(helfer.getByText(/Willkommen, Nur Alt-Aufruf/)).toBeVisible();
    await expect(helfer.getByRole('link', { name: /Check-in|Kasse/ })).toHaveCount(0);
    await helfer.goto(`./#/t/${id}/tische`);
    await expect(helfer.locator('body')).not.toContainText('Jahrgang 2010');
    await helfer.getByTestId('tisch-1').getByRole('button', { name: /^Tisch 1: .+ gegen .+/ }).click();
    await expect(helfer.getByTestId('tisch-auswahl')).toBeVisible();
    await expect(helfer.getByTestId('tisch-auswahl').getByTestId('tisch-abbrechen')).toHaveCount(0);
    await helfer.keyboard.press('Escape');

    const gast = await zweites.newPage();
    await gast.goto(`./#/t/${id}/tische`);
    await expect(gast.getByTestId('tische')).toBeVisible();
    await expect(gast.getByRole('link', { name: /Check-in|Kasse/ })).toHaveCount(0);
    await expect(gast.locator('body')).not.toContainText('Jahrgang 2010');
    await gast.getByTestId('tisch-1').getByRole('button', { name: /^Tisch 1: .+ gegen .+/ }).click();
    await expect(gast.getByRole('dialog')).toBeVisible();
    await expect(gast.getByTestId('spiel-fortsetzen')).toHaveCount(0);
    await expect(gast.getByTestId('tisch-abbrechen')).toHaveCount(0);
    await gast.keyboard.press('Escape');

  } finally {
    await zweites.close();
  }

  // Online-Anmeldung öffnen und denselben Termin im tatsächlichen Anmeldefreigabe-Link prüfen.
  await page.goto(`./#/t/${id}/spieler`);
  await teilnehmerTab(page, /Online-Anmeldungen/);
  const anm = page.getByTestId('abschnitt-anmeldungen');
  await expect(anm.getByTestId('anmeldung-status')).toBeVisible();
  const oeffnen = anm.getByTestId('anmeldung-oeffnen');
  if (!(await oeffnen.isVisible())) await anm.getByText('Einrichten', { exact: true }).click();
  await oeffnen.click();
  await expect(anm.getByTestId('anmeldung-status')).toHaveText('Anmeldung geöffnet');
  await reiterOeffnen(page, 'Zugänge');
  await page.getByTestId('abschnitt-teilen').locator('summary').click();
  const anmelden = await page.getByTestId('teilen-anmeldung').getByRole('textbox').inputValue();
  await page.goto(anmelden);
  const karten = page.getByTestId('mk-termin');
  await expect(karten).toHaveCount(2);
  await expect(karten.nth(0)).toContainText('10.07.2027');
  await expect(karten.nth(0)).toContainText('ab 09:30');
  await expect(karten.nth(1)).toContainText('11.07.2027');
  await expect(karten.nth(1)).toContainText('ab 13:15');
  await bild(page, 'p36-04-anmeldekarten');
  await layoutPruefen(page);
  expect(fehler).toEqual([]);
});

test('Spiel abbrechen und ohne Ergebnis mit ursprünglichem Start fortsetzen', async ({ page }) => {
  await page.route(/api\/index\.php/, (r) => r.abort());
  await schnellesSpiel(page, ['Anna Abbruch', 'Ben Fortsetzung']);
  const id = await lokalId(page);
  await tischeOeffnen(page);
  await tischStarten(page);
  const auswahl = page.getByTestId('tisch-auswahl');
  await page.getByTestId('tisch-1').getByRole('button', { name: /^Tisch 1: .+ gegen .+/ }).click();
  await expect(auswahl.getByRole('button', { name: 'Aufruf zurücknehmen' })).toHaveCount(0);
  page.once('dialog', (d) => void d.accept());
  await auswahl.getByTestId('tisch-abbrechen').click();
  await expect(page.getByTestId('tisch-1')).toContainText('frei');
  await page.getByRole('link', { name: 'Spiele', exact: true }).click();
  await expect(page.getByTestId('spiel').first()).toContainText('offen');

  await tischeOeffnen(page);
  await tischStarten(page);
  const startEreignis = () => page.evaluate(async (tid) => {
    const db = await new Promise<IDBDatabase>((ok, fehler) => {
      const r = indexedDB.open('ttgpt-turnier');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => fehler(r.error);
    });
    const liste = await new Promise<{ id: string; art: string; zeit: string; turnier: string; daten: Record<string, unknown> }[]>((ok, fehler) => {
      const r = db.transaction('ereignisse', 'readonly').objectStore('ereignisse').index('turnier').getAll(tid);
      r.onsuccess = () => ok(r.result);
      r.onerror = () => fehler(r.error);
    });
    db.close();
    const e = liste.findLast((x) => x.art === 'spiel.gestartet');
    return e ? { id: e.id, art: e.art, zeit: e.zeit, daten: e.daten } : null;
  }, id);
  const gestartet = await startEreignis();
  expect(gestartet).toMatchObject({ art: 'spiel.gestartet' });
  await page.getByTestId('tisch-1').getByRole('button', { name: /^Tisch 1: .+ gegen .+/ }).click();
  await auswahl.getByTestId('tisch-ende').click();
  await expect(page.getByTestId('tisch-1')).toContainText('frei');
  await page.getByRole('link', { name: 'Spiele', exact: true }).click();
  await page.getByTestId('spiel').first().click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.getByTestId('spiel-fortsetzen')).toBeVisible();
  await bild(page, 'p36-05-spiel-fortsetzen');
  await dlg.getByTestId('spiel-fortsetzen').click();
  await expect(dlg).toBeHidden();
  await expect(page.getByTestId('spiel').first()).toContainText('läuft');
  await tischeOeffnen(page);
  await expect(page.getByTestId('tisch-1')).toContainText('läuft');
  expect(await startEreignis()).toEqual(gestartet);
  await page.getByTestId('tisch-1').getByRole('button', { name: /^Tisch 1: .+ gegen .+/ }).click();
  await expect(auswahl.getByTestId('tisch-abbrechen')).toBeVisible();
  await layoutPruefen(page);
  await bild(page, 'p36-06-nach-fortsetzen');
});

test('Startlogo ohne Überbreite und großer Hauptbaumdruck mehrseitig, quer und ohne Werkzeuge', async ({ page }) => {
  test.setTimeout(180_000);
  await page.route(/api\/index\.php/, (r) => r.abort());
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('./');
  const logo = page.locator('.gpt-hero .hero-grafik svg');
  await expect(logo).toBeVisible();
  const box = (await logo.boundingBox())!;
  expect(box.width).toBeLessThanOrEqual(96);
  expect(box.height).toBeLessThanOrEqual(96);
  for (const breite of [320, 390]) {
    await page.setViewportSize({ width: breite, height: 844 });
    const mobil = await logo.boundingBox();
    // Unter 640 px blendet der bewährte Startstil die Grafik aus; falls sie sichtbar ist, gilt dieselbe Begrenzung.
    if (mobil) {
      expect(mobil.width).toBeLessThanOrEqual(96);
      expect(mobil.height).toBeLessThanOrEqual(96);
    }
    await layoutPruefen(page);
  }
  await bild(page, 'p36-07-startlogo');

  const namen = Array.from({ length: 64 }, (_, i) => `Spieler ${String(i + 1).padStart(2, '0')} Test`);
  await schnellesSpiel(page, namen);
  const id = await lokalId(page);
  await page.goto(`./#/druck/${id}/baum`);
  const seiten = page.getByTestId('baum-druck-neu');
  await expect(seiten).toHaveCount(3);
  await expect(seiten.nth(0)).toContainText('Teil 1 von 2');
  await expect(seiten.nth(1)).toContainText('Teil 2 von 2');
  await expect(seiten.nth(2)).toContainText('Endrunde');
  for (const seite of await seiten.all()) await expect(seite).toHaveClass(/quer/);
  await expect(seiten.locator('.nr.gesetzt')).toHaveCount(2);
  const farbe = await seiten.first().locator('.nr.gesetzt').first().evaluate((e) => getComputedStyle(e).color);
  expect(farbe).not.toBe('rgb(0, 0, 0)');
  await expect(seiten.first().locator('button.box')).toHaveCount(0);
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByTestId('druck-werkzeug')).toBeHidden();
  const titelUeberlauf = await seiten.locator('.runde h3').evaluateAll((elemente) =>
    elemente
      .filter((e) => e.scrollWidth > e.clientWidth + 1)
      .map((e) => ({ text: e.textContent, breite: e.clientWidth, inhalt: e.scrollWidth, weissraum: getComputedStyle(e).whiteSpace, umbruch: getComputedStyle(e).overflowWrap })),
  );
  expect(titelUeberlauf).toEqual([]);
  await layoutPruefen(page);
  await bild(page, 'p36-08-baumdruck-64');
  await page.emulateMedia({ media: 'screen' });

  // Trost-/Verliererbäume behalten die bisherige Kästchen-Ansicht.
  await doppelKoSpiel(page, ['Anna Alt', 'Ben Berg', 'Cem Claus', 'Dora Dietz']);
  const doppelId = await lokalId(page);
  await page.goto(`./#/druck/${doppelId}/baum`);
  await expect(page.getByTestId('baum-druck-neu')).toHaveCount(1);
  const alt = page.locator('section.seite.quer.baum-seite:not(.neu)');
  await expect(alt.first()).toBeVisible();
  await expect(alt.first().locator('.baum .box').first()).toBeVisible();
  await expect(alt.first()).toContainText(/Verliererbaum|Finalrunde/);
  await bild(page, 'p36-09-verliererbaum-unveraendert');
});
