import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { ADMIN } from './einrichten';

/** Oberflächenpaket 0.35: gemeinsamer Ziffernblock und eigene Kennung ändern. */

const NEUTRAL = 'Diese Kennung ist nicht möglich, bitte eine andere wählen';

type Code = { rolle: string; bezug: string; name: string; code: string; aufgaben?: string[] };

async function post(page: Page, route: string, data: unknown, token?: string, query = '') {
  const antwort = await page.request.post(`./api/index.php?r=${route}${query}`, {
    data,
    headers: token ? { 'X-TT-Token': token } : {},
  });
  expect(antwort.ok(), `${route}: HTTP ${antwort.status()} ${await antwort.text()}`).toBe(true);
  return antwort.json();
}

async function turnier(page: Page, name: string, mitStation = false) {
  const login = await post(page, 'login', ADMIN);
  const angelegt = await post(page, 'turnier.anlegen', {
    name: `${name} ${test.info().project.name}`, datum: null,
  }, login.token);
  const tid = angelegt.turnier.id as string;
  const seed: [string, Record<string, unknown>][] = [['turnier.daten', { tische: 2, satzMinuten: 4, pause: 0 }]];
  for (const [id, vorname, nachname] of [['a', 'Anna', 'Alpha'], ['b', 'Ben', 'Beta'], ['c', 'Cem', 'Gamma']]) {
    seed.push(['spieler.angelegt', { id, vorname, nachname, verein: 'TTC Test' }]);
  }
  if (mitStation) {
    seed.push(['konkurrenz.angelegt', { id: 'k', einst: { name: 'Einzel', modus: 'jgj', bestOf: 3, eingabe: 'punkte' } }]);
    for (const id of ['a', 'b', 'c']) seed.push(['teilnehmer.gemeldet', { konkurrenz: 'k', id }]);
    seed.push(
      ['auslosung.gesetzt', { konkurrenz: 'k', phase: 'gruppen', zufall: 42, gruppen: [['a', 'b', 'c']] }],
      ['phase.gestartet', { konkurrenz: 'k', phase: 'gruppen' }],
      ['spiel.aufgerufen', { konkurrenz: 'k', spiel: 'g0-a-b', tisch: 1 }],
    );
  }
  const gesendet = await post(page, 'events', {
    ereignisse: seed.map(([art, daten], i) => ({
      id: `k035-${test.info().project.name}-${String(i).padStart(4, '0')}`,
      art, daten,
      zeit: new Date(Date.now() - 120_000 + i * 500).toISOString(),
      geraet: 'paket-035-test',
    })),
  }, angelegt.token, `&turnier=${tid}`);
  expect(gesendet.abgelehnt ?? []).toEqual([]);
  const angelegteCodes = await post(page, 'codes.anlegen', {
    turnier: tid,
    eintraege: [
      ...['a', 'b', 'c'].map((bezug) => ({ rolle: 'spieler', bezug, name: bezug })),
      { rolle: 'helfer', bezug: 'hilfe', name: 'Hilfe', aufgaben: ['ergebnisse', 'aufruf'] },
    ],
  }, angelegt.token);
  const codes = Object.fromEntries(angelegteCodes.codes.map((x: Code) => [x.bezug, x.code])) as Record<string, string>;
  return { tid, leitung: angelegt.leitung.code as string, token: angelegt.token as string, codes };
}

async function blockFuellen(page: Page, id: string, code: string) {
  for (const ziffer of code) await page.getByTestId(`${id}-taste-${ziffer}`).click();
}

async function bild(page: Page, name: string) {
  const ordner = `bilder/${test.info().project.name}`;
  mkdirSync(ordner, { recursive: true });
  await page.screenshot({ path: `${ordner}/${name}.png`, fullPage: true });
}

async function ziffernblockPruefen(page: Page, id: string) {
  const block = page.getByTestId(`${id}-ziffernblock`);
  await expect(block).toBeVisible();
  const tasten = block.getByRole('button');
  await expect(tasten).toHaveCount(11);
  const zuKlein = await tasten.evaluateAll((els) => els.map((e) => {
    const r = e.getBoundingClientRect();
    return { name: e.getAttribute('data-testid'), breite: r.width, hoehe: r.height };
  }).filter((r) => r.breite < 56 || r.hoehe < 56));
  expect(zuKlein, `${id}: alle Zifferntasten mindestens 56 × 56 px`).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'kein horizontaler Überlauf').toBe(true);
}

test('Anmeldung, Tastatur und Selbständerung mit neutralen Fehlern und Tageslimit', async ({ page }) => {
  const t = await turnier(page, 'Kennung ändern');
  await page.goto('./#/beitreten');
  await page.getByLabel('Turnierkennung', { exact: true }).fill(t.tid);
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  const feld = page.locator('#ek');
  await expect(feld).toBeVisible();
  await ziffernblockPruefen(page, 'ek');

  // PC-Tastatur, führende Null, automatische Gruppierung und gemeinsame Rücktaste.
  await feld.fill('004271');
  await expect(feld).toHaveValue('004 271');
  await page.getByTestId('ek-loeschen').click();
  await expect(feld).toHaveValue('00427');
  await feld.fill(t.codes.a!);
  await expect(feld).toHaveValue(`${t.codes.a!.slice(0, 3)} ${t.codes.a!.slice(3)}`);
  await bild(page, '035-ziffernblock-anmeldung');
  await page.getByTestId('mit-kennung').click();
  await expect(page.getByTestId('turnier-raster')).toBeVisible();

  const karte = page.getByTestId('kennung-aendern');
  await karte.locator('summary').click();
  await ziffernblockPruefen(page, 'kennung-alt');
  await ziffernblockPruefen(page, 'kennung-neu');
  await page.getByTestId('kennung-alt').fill(t.codes.a!);

  // 1: turnierweit vergeben; 2: einfache Wiederholung; 3: gültige Änderung.
  await page.getByTestId('kennung-neu').fill(t.codes.b!);
  await page.getByTestId('kennung-aendern-senden').click();
  await expect(page.getByTestId('kennung-aendern-fehler')).toHaveText(NEUTRAL);
  await page.getByTestId('kennung-neu').fill('121212');
  await page.getByTestId('kennung-aendern-senden').click();
  await expect(page.getByTestId('kennung-aendern-fehler')).toHaveText(NEUTRAL);
  await page.getByTestId('kennung-neu').fill('');
  await blockFuellen(page, 'kennung-neu', '482916');
  await page.getByTestId('kennung-aendern-senden').click();
  await expect(page.getByTestId('kennung-geaendert')).toContainText('482 916');
  await bild(page, '035-kennung-geaendert');

  const altLogin = await page.request.post('./api/index.php?r=turnier.zugang', { data: { turnier: t.tid, code: t.codes.a } });
  expect(altLogin.ok(), 'alte Kennung ist sofort ungültig').toBe(false);
  const neuLogin = await post(page, 'turnier.zugang', { turnier: t.tid, code: '482916' });
  expect(neuLogin.spieler).toBe('a');

  // Neue aktuelle Kennung: gesperrte Altsperre, Muster und Kollision bleiben nicht unterscheidbar.
  for (const neu of [t.codes.a!, '121212', t.codes.b!]) {
    await page.getByTestId('kennung-alt').fill('482916');
    await page.getByTestId('kennung-neu').fill(neu);
    await page.getByTestId('kennung-aendern-senden').click();
    await expect(page.getByTestId('kennung-aendern-fehler')).toHaveText(NEUTRAL);
  }
  await page.getByTestId('kennung-alt').fill('482916');
  await page.getByTestId('kennung-neu').fill('654321');
  await page.getByTestId('kennung-aendern-senden').click();
  await expect(page.getByTestId('kennung-aendern-fehler')).toHaveText(NEUTRAL);

  const liste = await page.request.get(`./api/index.php?r=codes&turnier=${t.tid}`, { headers: { 'X-TT-Token': t.token } });
  expect(liste.ok()).toBe(true);
  const daten = await liste.json() as { codes: Code[] };
  expect(daten.codes.find((c) => c.bezug === 'a')?.code).toBe('482916');
  expect(daten.codes.some((c) => c.code === t.codes.a)).toBe(false);
});

test('Spielfeld: Freigabe, Spielstart, Ergebnisfreigabe und Stationsende mit Ziffernblock', async ({ page }) => {
  const t = await turnier(page, 'Ziffernblock Spielfeld', true);
  await page.goto(`./#/station/${t.tid}/spielfeld`);
  const kiosk = page.getByTestId('kiosk');
  await ziffernblockPruefen(page, 'station-start-kennung');
  await blockFuellen(page, 'station-start-kennung', t.leitung);
  await expect(page.locator('#station-start-kennung')).toHaveValue(`${t.leitung.slice(0, 3)} ${t.leitung.slice(3)}`);
  expect(await page.locator('#station-start-kennung').evaluate((e: HTMLInputElement) => ({ gueltig: e.checkValidity(), fehler: e.validationMessage, muster: e.pattern }))).toEqual({ gueltig: true, fehler: '', muster: '[0-9][0-9][0-9] ?[0-9][0-9][0-9]' });
  await kiosk.getByRole('button', { name: 'Station freigeben', exact: true }).click();
  await expect(page.getByTestId('station-start-g0-a-b')).toBeVisible();
  await page.getByTestId('station-start-g0-a-b').click();
  await ziffernblockPruefen(page, 'station-start-code');
  await blockFuellen(page, 'station-start-code', t.codes.a!);
  await bild(page, '035-station-spielstart');
  await page.getByTestId('station-start-senden').click();
  await expect(page.getByTestId('station-start-form')).toHaveCount(0);

  await kiosk.locator('button.spiel').filter({ hasText: 'Tisch 1' }).click();
  for (let satz = 0; satz < 2; satz++) {
    await kiosk.getByRole('button', { name: /Anna.*gewinnt/ }).last().click();
    await kiosk.getByRole('group', { name: 'Verliererpunkte', exact: true }).last().getByRole('button', { name: '5', exact: true }).click();
    if (satz === 0) await kiosk.getByRole('button', { name: 'Weiterer Satz', exact: true }).click();
  }
  await ziffernblockPruefen(page, 'station-ergebnis-code');
  await page.locator('#station-ergebnis-code').fill(t.codes.hilfe!);
  await kiosk.getByRole('button', { name: 'Kennung prüfen', exact: true }).click();
  await expect(kiosk.getByText('Kennung berechtigt zur alleinigen Ergebnisfreigabe.')).toBeVisible();

  await kiosk.getByRole('button', { name: 'Station beenden', exact: true }).click();
  await ziffernblockPruefen(page, 'station-ende-kennung');
  await blockFuellen(page, 'station-ende-kennung', t.leitung);
  await kiosk.getByRole('dialog').getByRole('button', { name: 'Station beenden', exact: true }).click();
  await expect(page.getByTestId('station-beendet')).toBeVisible();
});

test('Pausenkiosk: Freigabe und Spielerkennung mit gemeinsamem Ziffernblock', async ({ page }) => {
  const t = await turnier(page, 'Ziffernblock Pausenkiosk');
  await page.goto(`./#/station/${t.tid}/pausenraum`);
  const kiosk = page.getByTestId('kiosk');
  await page.locator('#station-start-kennung').fill(t.leitung);
  await kiosk.getByRole('button', { name: 'Station freigeben', exact: true }).click();
  await expect(page.getByTestId('kiosk-pause-anmelden')).toBeVisible();
  await page.getByTestId('kiosk-pause-anmelden').click();
  await page.getByTestId('kiosk-zeit-5').click();
  await ziffernblockPruefen(page, 'kiosk-code');
  await blockFuellen(page, 'kiosk-code', t.codes.b!);
  await expect(page.getByTestId('kiosk-kennung')).toHaveValue(`${t.codes.b!.slice(0, 3)} ${t.codes.b!.slice(3)}`);
  await page.getByTestId('kiosk-code-loeschen').click();
  await expect(page.getByTestId('kiosk-kennung')).toHaveValue(t.codes.b!.slice(0, 5));
  await page.getByTestId(`kiosk-code-taste-${t.codes.b!.at(-1)}`).click();
  await bild(page, '035-pausenkiosk-ziffernblock');
  await page.getByTestId('kiosk-weiter').click();
  await expect(kiosk.getByText(/zurück um/)).toBeVisible();
});
