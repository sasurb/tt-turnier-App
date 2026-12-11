import { expect, test, type Browser, type Locator, type Page, type TestInfo } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { ADMIN } from './einrichten';
import { angabenSetzen, konkurrenzKarte, reiterOeffnen } from './hilfen';

/**
 * 0.24: Zweier-System mit gekreuzten Einzeln, Klassen nach Team-Wertung, Auslosung bei Änderungen (verwerfen bzw.
 * nur anpassen), „Zur Auslosung“ unter Spiele, Anzahl Tische in den Angaben, Namen eindeutig im Verein,
 * Zuschauer nur mit Live-Anzeige im Zeitfenster.
 */

async function bild(page: Page, name: string, bereich?: Locator) {
  const ordner = `bilder/${test.info().project.name}`;
  mkdirSync(ordner, { recursive: true });
  if (bereich) await bereich.screenshot({ path: `${ordner}/24-${name}.png` });
  else await page.screenshot({ path: `${ordner}/24-${name}.png`, fullPage: true });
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
        return r.height > 0 && r.width > 0 && r.height < 44;
      })
      .map((e) => `${e.tagName} ${(e.textContent ?? '').trim().slice(0, 30)} ${Math.round(e.getBoundingClientRect().height)}px`),
  );
  expect(zuKlein, 'Touch-Ziele unter 44 px').toEqual([]);
}

async function neuerKontext(browser: Browser, info: TestInfo) {
  const u = info.project.use;
  const ctx = await browser.newContext({ viewport: u.viewport, isMobile: u.isMobile, hasTouch: u.hasTouch, deviceScaleFactor: u.deviceScaleFactor, userAgent: u.userAgent, locale: 'de-DE', baseURL: u.baseURL });
  return ctx.newPage();
}

async function spieler(page: Page, liste: [string, string, string, string][]) {
  for (const [v, n, ve, ttr] of liste) {
    await page.getByLabel('Vorname').fill(v);
    await page.getByLabel('Nachname').fill(n);
    await page.getByLabel('Verein', { exact: true }).fill(ve);
    await page.getByLabel('TTR-Punkte', { exact: true }).fill(ttr);
    await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
    await expect(page.getByText(`${v} ${n}`.trim() + ' ✓')).toBeVisible();
  }
}

test('0.24: 2er-Teams in Klassen, Auslosung anpassen, Zur Auslosung, Namen eindeutig', async ({ page }) => {
  const fehler: string[] = [];
  page.on('pageerror', (e) => fehler.push(e.message));
  await page.route(/api\/index\.php/, (r) => r.abort());
  await page.goto('./');
  await page.getByTestId('neues-turnier').click();
  await page.getByLabel('Name des Turniers').fill('Teamcup');
  await page.getByLabel(/^Dein Name/).fill('Sascha');
  await page.getByRole('button', { name: 'Turnier anlegen' }).click();

  // Angaben: Anzahl Tische steht immer in der Überschrift
  await reiterOeffnen(page, 'Konkurrenzen');
  await expect(page.getByTestId('angaben-tische')).toHaveText('Anzahl Tische: noch offen');
  await angabenSetzen(page, { tische: '3', angaben: ['TTR-Punkte'] });
  await reiterOeffnen(page, 'Konkurrenzen');
  await expect(page.getByTestId('angaben-tische')).toHaveText('Anzahl Tische: 3');
  await reiterOeffnen(page, /^Teilnehmer/);

  await page.getByRole('button', { name: '+ Neuer Teilnehmer' }).click();
  await spieler(page, [
    ['Anna', 'Alpha', 'TTC A', '1600'],
    ['Arne', 'Asmus', 'TTC A', '1500'],
    ['Bea', 'Beta', 'TTC B', '1300'],
    ['Bodo', 'Bremer', 'TTC B', '1200'],
    ['Cora', 'Claus', 'TTC C', '1000'],
    ['Carl', 'Corn', 'TTC C', '900'],
    ['Dana', 'Dahl', 'TTC D', '1550'],
    ['Dirk', 'Dose', 'TTC D', '1500'],
    ['Hans', '', 'TTC A', '1100'],
  ]);
  // Gleicher Vorname im selben Verein: ohne Nachnamen abgewiesen, mit Anfangsbuchstabe erlaubt
  await page.getByLabel('Vorname').fill('Hans');
  await page.getByLabel('Verein', { exact: true }).fill('TTC A');
  await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
  await expect(page.getByText(/gibt es schon „Hans“\. Bitte mindestens den Anfangsbuchstaben/)).toBeVisible();
  await bild(page, 'namen-eindeutig', page.locator('form.spielerform'));
  await page.getByLabel('Nachname').fill('K.');
  await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
  await expect(page.getByText('Hans K. ✓')).toBeVisible();

  // Mannschafts-Konkurrenz mit dem neuen Spielsystem
  await reiterOeffnen(page, 'Konkurrenzen');
  await page.getByLabel('Name', { exact: true }).fill('2er-Teams');
  await page.getByRole('radio', { name: 'Mannschaft', exact: true }).check();
  await page.getByLabel('Spielsystem der Mannschaften').selectOption('zweier_kreuz');
  await page.getByLabel(/Jeder gegen jeden/).check();
  await page.getByRole('button', { name: 'Konkurrenz anlegen' }).click();
  const konk = page.getByTestId('konkurrenz').filter({ hasText: '2er-Teams' });
  for (const [name, verein, sp] of [
    ['Team A', 'TTC A', ['Anna Alpha', 'Arne Asmus']],
    ['Team B', 'TTC B', ['Bea Beta', 'Bodo Bremer']],
    ['Team C', 'TTC C', ['Cora Claus', 'Carl Corn']],
    ['Team D', 'TTC D', ['Dana Dahl', 'Dirk Dose']],
  ] as const) {
    await konk.getByTestId('mannschaft-neu').click();
    const f = konk.getByTestId('mannschaft-form');
    await f.getByLabel('Name der Mannschaft').fill(name);
    await f.getByLabel('Verein', { exact: true }).fill(verein);
    for (const s of sp) await f.getByRole('checkbox', { name: new RegExp(s) }).check();
    await f.getByRole('button', { name: 'Mannschaft speichern' }).click();
    await expect(konk.getByTestId('mannschaften')).toContainText(name);
  }

  // Klassen nach Team-Wertung: A 3100 + D 3050 → A, B 2500 → B, C 1900 → D
  const tk = konk.getByTestId('teamklassen');
  await tk.locator('summary').click();
  const vorschau = tk.getByTestId('teamklassen-vorschau');
  await expect(vorschau.locator('li')).toHaveCount(4);
  await expect(vorschau.locator('li').nth(3)).toContainText('Team A (3100)');
  await expect(vorschau.locator('li').nth(3)).toContainText('Team D (3050)');
  await expect(vorschau.locator('li').nth(2)).toContainText('Team B (2500)');
  await expect(vorschau.locator('li').nth(0)).toContainText('Team C (1900)');
  await expect(tk.getByTestId('teamklassen-ungeprueft')).toBeVisible(); // LivePZ noch nicht abgeglichen
  await layoutPruefen(page, tk);
  await bild(page, 'teamklassen', tk);
  page.once('dialog', (d) => void d.accept());
  await tk.getByTestId('teamklassen-anlegen').click();
  await expect(page.getByTestId('konk-reiter').getByRole('tab')).toHaveCount(3);
  await expect(await konkurrenzKarte(page, '2er-Teams – A')).toContainText('2 Mannschaften');

  // Einzel: auslosen, dann fehlt jemand → „Nur anpassen“
  await page.getByRole('button', { name: '+ Neue Konkurrenz' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Offene Klasse');
  await page.getByLabel(/Gruppen, dann K\.-o\./).first().check();
  await page.getByRole('button', { name: 'Konkurrenz anlegen' }).click();
  await konkurrenzKarte(page, 'Offene Klasse');
  const ein = page.getByTestId('konkurrenz').filter({ has: page.locator('summary', { hasText: 'Offene Klasse' }) });
  await ein.getByRole('button', { name: /Angezeigte melden/ }).click();
  await expect(ein.getByRole('heading', { name: /Meldungen \(10\)/ })).toBeVisible();
  await ein.getByRole('button', { name: 'Auslosen' }).click();
  await expect(ein.getByTestId('starten')).toBeVisible();
  await ein.locator('.meldeliste').getByRole('checkbox', { name: /Carl Corn/ }).uncheck();
  await expect(ein.getByTestId('auslosung-veraltet')).toBeVisible();
  await expect(ein.getByTestId('starten')).toHaveCount(0);
  await layoutPruefen(page, ein);
  await bild(page, 'auslosung-veraltet', ein);
  await ein.getByTestId('auslosung-anpassen').click();
  await expect(ein.getByTestId('anpassen-ok')).toContainText('Heraus: Carl Corn');
  await expect(ein.getByTestId('starten')).toBeVisible();
  await bild(page, 'auslosung-angepasst', ein);
  // Geänderte Einstellungen (Modus) verwerfen die Auslosung
  await ein.getByTestId('konkurrenz-bearbeiten').click();
  await ein.getByLabel(/Jeder gegen jeden/).check();
  await ein.getByRole('button', { name: 'Speichern' }).click();
  await expect(ein.getByTestId('auslosung-verworfen')).toBeVisible();
  await expect(ein.getByTestId('starten')).toHaveCount(0);

  // Spiele: „Zur Auslosung“ für Konkurrenzen, die noch nicht begonnen haben
  await reiterOeffnen(page, 'Spiele');
  const karte = page.getByTestId('zur-auslosung-karte');
  await expect(karte).toContainText('2er-Teams – A');
  await expect(karte).toContainText('Offene Klasse');
  await layoutPruefen(page, karte);
  await bild(page, 'zur-auslosung', karte);
  await karte.locator('li', { hasText: 'Offene Klasse' }).getByTestId('zur-auslosung').click();
  await expect(page).toHaveURL(/konkurrenzen\//);
  await expect(ein.getByTestId('auslosen')).toBeInViewport();
  expect(fehler).toEqual([]);
});

test('0.24: Zuschauer ohne Kennung sehen nur die Live-Anzeige, solange das Turnier läuft', async ({ page, browser }, info) => {
  const geraet = info.project.name;
  await page.goto('./#/anmelden');
  await page.getByLabel('E-Mail').fill(ADMIN.email);
  await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.passwort);
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await page.getByTestId('neues-turnier').click();
  await page.getByLabel('Name des Turniers').fill(`Fenstercup ${geraet}`);
  await page.getByRole('button', { name: 'Turnier anlegen' }).click();
  await expect(page.getByText('Verbunden')).toBeVisible();
  const tid = page.url().match(/#\/t\/([A-Z0-9-]+)/)![1]!;
  await page.getByRole('button', { name: '+ Neuer Teilnehmer' }).click();
  for (const [v, n] of [['Ida', 'Iversen'], ['Jan', 'Jensen']]) {
    await page.getByLabel('Vorname').fill(v!);
    await page.getByLabel('Nachname').fill(n!);
    await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
    await expect(page.getByText(`${v} ${n} ✓`)).toBeVisible();
  }
  await reiterOeffnen(page, 'Konkurrenzen');
  await page.getByLabel('Name', { exact: true }).fill('Einzel');
  await page.getByLabel(/Jeder gegen jeden/).check();
  await page.getByRole('button', { name: 'Konkurrenz anlegen' }).click();
  const konk = page.getByTestId('konkurrenz');
  await konk.getByRole('button', { name: /Angezeigte melden/ }).click();
  await expect(konk.getByRole('heading', { name: /Meldungen \(2\)/ })).toBeVisible();
  await konk.getByRole('button', { name: 'Auslosen' }).click();

  // Vor dem Start: nur ein Hinweis, keine Bereiche, keine Namen vom Server
  const z = await neuerKontext(browser, info);
  const antworten: string[] = [];
  z.on('response', async (r) => {
    if (r.url().includes('r=events')) antworten.push(await r.text().catch(() => ''));
  });
  await z.goto(`./#/t/${tid}`);
  await expect(z.getByTestId('zuschauer-vor')).toBeVisible();
  await expect(z.getByRole('navigation', { name: 'Bereiche' })).toHaveCount(0);
  await expect(z.getByText('Mitmachen').first()).toBeVisible();
  expect(antworten.join('')).not.toContain('Iversen');
  await layoutPruefen(z, z.locator('main'));
  await bild(z, 'zuschauer-vor');

  // Nach dem Start: Knopf zur Live-Anzeige
  page.once('dialog', (d) => void d.accept());
  await konk.getByTestId('starten').click();
  await expect(konk.getByText('Gruppenphase')).toBeVisible();
  await z.reload();
  await expect(z.getByTestId('zuschauer-live')).toBeVisible();
  await bild(z, 'zuschauer-laeuft');
  await z.getByTestId('zuschauer-live').click();
  await expect(z.getByTestId('live')).toBeVisible();
  await expect(z.getByTestId('live-fenster')).toHaveCount(0);
  await expect(z.getByTestId('live')).toContainText('Iversen');
  await z.context().close();
});
