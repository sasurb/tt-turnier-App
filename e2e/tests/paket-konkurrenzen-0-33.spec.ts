import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { ADMIN } from './einrichten';

/** Oberflächenpaket 0.33: Konkurrenzen, Turnierkopf und Meldeliste auf Handy, Tablet und PC. */

const DATEN = [
  ['a', 'Zoe', 'Alpha', 'TTC B', 1400, 'B'],
  ['b', 'Adam', 'Zulu', 'TTC A', 1600, 'A'],
  ['c', 'Ben', 'Beta', 'TTC C', 1200, ''],
  ['d', 'Adam', 'Beta', 'TTC A', 1500, 'A'],
  ['e', 'Eva', 'Epsilon', 'TTC B', 1550, 'B'],
  ['f', 'Fritz', 'Phi', 'TTC C', 1700, 'C'],
  ['g', 'Greta', 'Gamma', 'TTC A', 1350, 'B'],
  ['h', 'Hugo', 'Eta', 'TTC B', 1450, 'B'],
  ['i', 'Ida', 'Iota', 'TTC C', 1650, 'A'],
] as const;

async function turnier(page: Page, name: string, zulassung: Record<string, unknown> = {}) {
  const post = async (route: string, data: unknown, token?: string, query = '') => {
    const a = await page.request.post(`./api/index.php?r=${route}${query}`, { data, headers: token ? { 'X-TT-Token': token } : {} });
    expect(a.ok(), `${route}: HTTP ${a.status()}`).toBe(true);
    return a.json();
  };
  const login = await post('login', ADMIN);
  const angelegt = await post('turnier.anlegen', { name: `${name} ${test.info().project.name}`, datum: null }, login.token);
  const tid = angelegt.turnier.id as string;
  const seed: [string, Record<string, unknown>][] = [['turnier.daten', { tische: 2, angaben: ['ttr', 'klasse'] }]];
  for (const [id, vorname, nachname, verein, ttr, klasse] of DATEN) {
    seed.push(['spieler.angelegt', { id, vorname, nachname, verein, ttr, klasse }]);
  }
  seed.push(['konkurrenz.angelegt', { id: 'k', einst: { name: 'Herren B', modus: 'jgj', bestOf: 3, eingabe: 'punkte', zulassung } }]);
  const gesendet = await post('events', {
    ereignisse: seed.map(([art, daten], i) => ({ id: `k033-${String(i).padStart(4, '0')}`, art, daten, zeit: new Date(Date.now() - 60_000 + i * 1000).toISOString(), geraet: 'k033-test' })),
  }, angelegt.token, `&turnier=${tid}`);
  expect(gesendet.abgelehnt ?? []).toEqual([]);
  return { tid, name: `${name} ${test.info().project.name}` };
}

async function oeffnen(page: Page, tid: string, bereich = 'konkurrenzen') {
  await page.goto('./#/anmelden');
  await page.getByLabel('E-Mail').fill(ADMIN.email);
  await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.passwort);
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
  await expect(page.getByTestId('neues-turnier')).toBeVisible();
  await page.goto(`./#/t/${tid}/${bereich}`);
  await expect(page.getByTestId('turnier-raster')).toBeVisible();
}

async function bild(page: Page, name: string) {
  const ordner = `bilder/${test.info().project.name}`;
  mkdirSync(ordner, { recursive: true });
  await page.screenshot({ path: `${ordner}/${name}.png`, fullPage: true });
}

async function ohneHorizontalScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
}

test('Turnierangaben und Konkurrenzen stehen untereinander, Knöpfe bleiben bei zugeklappten Angaben sichtbar', async ({ page }) => {
  const t = await turnier(page, 'Layout Konkurrenzen');
  await oeffnen(page, t.tid);
  const block = page.getByTestId('turnierangaben-konkurrenzen');
  await expect(block.getByRole('heading', { name: 'Turnierangaben und Konkurrenzen' })).toBeVisible();
  const angaben = page.getByTestId('abschnitt-angaben');
  await expect(angaben).not.toHaveAttribute('open', '');
  await expect(page.getByTestId('konkurrenz-anlage-umschalten')).toBeVisible();
  await expect(page.getByTestId('konkurrenz-liste')).toBeVisible();
  const bloecke = await page.evaluate(() => {
    const a = document.querySelector('[data-testid="turnierangaben-konkurrenzen"]')!.getBoundingClientRect();
    const b = document.querySelector('[data-testid="konkurrenz-liste"]')!.getBoundingClientRect();
    return { unten: b.top >= a.bottom - 1, voll: Math.abs(a.width - b.width) < 2 };
  });
  expect(bloecke.unten).toBe(true);
  if (test.info().project.name === 'pc') expect(bloecke.voll).toBe(true);
  await ohneHorizontalScroll(page);
  await bild(page, '033-konkurrenzen-layout');
});

test('Meldeliste sortiert, filtert und meldet nur die Angezeigten', async ({ page }) => {
  const t = await turnier(page, 'Meldeliste Werkzeuge');
  await oeffnen(page, t.tid);
  const karte = page.getByTestId('konkurrenz');
  const sortierung = karte.getByTestId('meldeliste-sortierung');
  await sortierung.selectOption('ttr_ab');
  const liste = karte.getByTestId('meldeliste');
  await expect(liste.locator('li').first()).toContainText('Fritz Phi');
  await expect(liste.locator('li').last()).toContainText('Ben Beta');
  await karte.getByTestId('meldeliste-verein').selectOption('TTC A');
  await expect(karte.getByRole('status').filter({ hasText: '3 von 9 angezeigt' })).toBeVisible();
  await expect(liste.locator('li')).toHaveCount(3);
  await karte.getByTestId('angezeigte-melden').click();
  await expect(karte.getByTestId('angezeigte-melden')).toHaveText('Angezeigte melden (0)');
  await karte.getByTestId('meldeliste-verein').selectOption('');
  await expect(karte.getByTestId('angezeigte-melden')).toHaveText('Angezeigte melden (6)');
  // Sortierung bleibt je Gerät gespeichert, der Vereinsfilter dagegen nicht.
  await page.reload();
  await expect(page.getByTestId('konkurrenz')).toBeVisible();
  await expect(page.getByTestId('meldeliste-sortierung')).toHaveValue('ttr_ab');
  await expect(page.getByTestId('meldeliste-verein')).toHaveValue('');
  if (test.info().project.name === 'pc') {
    const zeilen = await karte.getByTestId('meldeliste-werkzeuge').evaluate((el) => [...el.children].map((x) => Math.round(x.getBoundingClientRect().top)));
    expect(Math.max(...zeilen) - Math.min(...zeilen), 'Werkzeugzeile am PC einreihig').toBeLessThanOrEqual(2);
  }
  await ohneHorizontalScroll(page);
  await bild(page, '033-meldeliste-werkzeuge');
});

test('Nur Zugelassene blendet ungeeignete Freie aus, Gemeldete bleiben sichtbar', async ({ page }) => {
  const t = await turnier(page, 'Meldeliste Zulassung', { ttrMin: 1500 });
  // Adam Zulu (1600) ist zugelassen; Zoe Alpha (1400) wird vorab gemeldet und muss sichtbar bleiben.
  const post = async (data: unknown) => {
    const login = await page.request.post('./api/index.php?r=login', { data: ADMIN });
    const token = (await login.json()).token;
    const a = await page.request.post(`./api/index.php?r=events&turnier=${t.tid}`, { data, headers: { 'X-TT-Token': token } });
    expect(a.ok()).toBe(true);
  };
  // Meldung über die Oberfläche: einfacher und unabhängig von weiteren API-Tokens.
  await oeffnen(page, t.tid);
  const karte = page.getByTestId('konkurrenz');
  await karte.getByTestId('meldeliste').locator('li').filter({ hasText: 'Zoe Alpha' }).getByRole('checkbox').check();
  await karte.getByTestId('nur-zugelassene').check();
  await expect(karte.getByTestId('meldeliste').locator('li').filter({ hasText: 'Zoe Alpha' })).toBeVisible();
  await expect(karte.getByTestId('meldeliste').locator('li').filter({ hasText: 'Ben Beta' })).toHaveCount(0);
  await expect(karte.getByTestId('meldeliste').locator('li').filter({ hasText: 'Fritz Phi' })).toBeVisible();
  await bild(page, '033-nur-zugelassene');
});

test('Nur der Konkurrenzkopf klappt ein; Meldungen und Fehler bleiben sichtbar', async ({ page }) => {
  const t = await turnier(page, 'Konkurrenzkopf');
  await oeffnen(page, t.tid);
  const karte = page.getByTestId('konkurrenz');
  const kopf = karte.getByTestId('konkurrenz-kopf');
  await expect(kopf).toHaveAttribute('open', '');
  await kopf.locator('summary').click();
  await expect(kopf).not.toHaveAttribute('open', '');
  await expect(karte.getByTestId('meldeliste')).toBeVisible();
  await expect(karte.getByRole('heading', { name: /Meldungen/ })).toBeVisible();
  // Eine Turnieränderung samt Abgleich darf den gemerkten Zustand nicht überschreiben.
  await karte.getByTestId('angezeigte-melden').click();
  await expect(karte.getByTestId('angezeigte-melden')).toHaveText('Angezeigte melden (0)');
  await expect(kopf).not.toHaveAttribute('open', '');
  await expect(karte.getByTestId('meldeliste')).toBeVisible();
});

test('Turniername wandert am PC in die App-Leiste und bei schmaler Breite zurück', async ({ page }) => {
  test.skip(test.info().project.name !== 'pc', 'Der Wechsel selbst wird hier am PC geprüft; die anderen Projekte prüfen die mobile Darstellung.');
  const t = await turnier(page, 'Kopf Oben');
  await oeffnen(page, t.tid, 'einstellungen');
  await expect(page.getByTestId('turniername-oben')).toContainText(t.name);
  await expect(page.locator('.kopf h1')).toHaveCount(0);
  await page.setViewportSize({ width: 900, height: 860 });
  await expect(page.getByTestId('turniername-oben')).toHaveCount(0);
  await expect(page.locator('.kopf h1')).toHaveText(t.name);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto(`./#/t/${t.tid}/leitstand`);
  await expect(page.getByTestId('turniername-oben')).toContainText(t.name);
  await expect(page.getByTestId('leitstand').locator('h1')).toHaveCount(0);
  await ohneHorizontalScroll(page);
});

test('Sehr langer Turniername bleibt auch am PC im eigenen Kopfblock', async ({ page }) => {
  test.skip(test.info().project.name !== 'pc', 'Platzfallback am PC');
  const lang = `Turnier mit sehr langem Namen ${'x'.repeat(100)}`;
  const t = await turnier(page, lang);
  await oeffnen(page, t.tid, 'einstellungen');
  await expect(page.getByTestId('turniername-oben')).toHaveCount(0);
  await expect(page.locator('.kopf h1')).toContainText('Turnier mit sehr langem Namen');
  await ohneHorizontalScroll(page);
});
