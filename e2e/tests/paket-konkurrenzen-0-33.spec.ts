import { expect, test, type Locator, type Page } from '@playwright/test';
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

async function turnier(
  page: Page,
  name: string,
  zulassung: Record<string, unknown> = {},
  optionen: { angaben?: string[]; art?: 'einzel' | 'doppel' } = {},
) {
  const post = async (route: string, data: unknown, token?: string, query = '') => {
    const a = await page.request.post(`./api/index.php?r=${route}${query}`, { data, headers: token ? { 'X-TT-Token': token } : {} });
    expect(a.ok(), `${route}: HTTP ${a.status()}`).toBe(true);
    return a.json();
  };
  const login = await post('login', ADMIN);
  const angelegt = await post('turnier.anlegen', { name: `${name} ${test.info().project.name}`, datum: null }, login.token);
  const tid = angelegt.turnier.id as string;
  const seed: [string, Record<string, unknown>][] = [['turnier.daten', { tische: 2, angaben: optionen.angaben ?? ['ttr', 'klasse'] }]];
  for (const [id, vorname, nachname, verein, ttr, klasse] of DATEN) {
    seed.push(['spieler.angelegt', { id, vorname, nachname, verein, ttr, klasse }]);
  }
  seed.push(['konkurrenz.angelegt', { id: 'k', einst: { name: 'Herren B', modus: 'jgj', bestOf: 3, eingabe: 'punkte', art: optionen.art ?? 'einzel', zulassung } }]);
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

async function naechsteZeichnung(page: Page) {
  await page.evaluate(() => new Promise<void>((fertig) => requestAnimationFrame(() => requestAnimationFrame(() => fertig()))));
}

/** Entweder ist der komplette Turnierkopf oben vollständig sichtbar oder der bisherige Kopf gilt. */
async function kopfVollstaendig(page: Page, name: string) {
  let saubereMessungen = 0;
  await expect.poll(async () => {
    await naechsteZeichnung(page);
    const fehler = await page.evaluate((erwarteterName) => {
      const oben = document.querySelector<HTMLElement>('[data-testid="turniername-oben"]');
      const eigen = document.querySelector<HTMLElement>('section.kopf h1');
      const probleme: string[] = [];
      if (oben && eigen) return ['Turniername ist gleichzeitig oben und im bisherigen Kopf sichtbar'];
      if (!oben && !eigen) return ['Turniername fehlt vollständig'];
      if (oben) {
        const ablage = oben.closest<HTMLElement>('[data-testid="kopf-ablage"]');
        if (!ablage) return ['Obere Ablage fehlt'];
        const a = ablage.getBoundingClientRect();
        const konto = document.querySelector('.konto-knopf')?.getBoundingClientRect();
        const h1 = oben.querySelector<HTMLElement>('h1');
        if (h1?.textContent !== erwarteterName) probleme.push('Turniername oben fehlt oder ist falsch');
        const elemente = [oben, ...oben.querySelectorAll<HTMLElement>('h1, .status, .status > span, a, button')];
        for (const x of elemente) {
          const r = x.getBoundingClientRect();
          const bezeichnung = `${x.tagName}.${x.className}`;
          if (r.left < a.left - 1 || r.right > a.right + 1) probleme.push(`${bezeichnung}: horizontal abgeschnitten`);
          if (r.top < a.top - 1 || r.bottom > a.bottom + 1) probleme.push(`${bezeichnung}: vertikal abgeschnitten`);
          if (x.scrollWidth > x.clientWidth + 1) probleme.push(`${bezeichnung}: eigener Textüberlauf`);
          if (konto && r.right > konto.left + 1 && r.left < konto.right && r.bottom > konto.top && r.top < konto.bottom) probleme.push(`${bezeichnung}: vom Kontoknopf überdeckt`);
        }
      } else if (eigen) {
        if (eigen.textContent !== erwarteterName) probleme.push('Turniername im bisherigen Kopf fehlt oder ist falsch');
        if (!eigen.getClientRects().length || eigen.scrollWidth > eigen.clientWidth + 1) probleme.push('Turniername im bisherigen Kopf ist nicht vollständig sichtbar');
        const kopf = eigen.closest('section.kopf')!;
        for (const x of kopf.querySelectorAll<HTMLElement>('.status, .status > span')) {
          if (x.scrollWidth > x.clientWidth + 1) probleme.push(`${x.tagName}.${x.className}: Status im bisherigen Kopf abgeschnitten`);
        }
      }
      return probleme;
    }, name);
    // Ein Wechsel zwischen oberer und bisheriger Darstellung ist erst nach zwei sauberen Messungen abgeschlossen.
    saubereMessungen = fehler.length ? 0 : saubereMessungen + 1;
    return fehler.length || saubereMessungen >= 2 ? fehler : ['Darstellungswechsel noch nicht abgeschlossen'];
  }).toEqual([]);
}

/** Prüft tatsächliche Textbreite und Kartenbegrenzung statt nur gemeinsamer Oberkanten. */
async function werkzeugeVollstaendig(werkzeuge: Locator) {
  await expect(werkzeuge).toBeVisible();
  const fehler = await werkzeuge.evaluate((el) => {
    const karte = el.closest('.karte')!;
    const k = karte.getBoundingClientRect();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    const probleme: string[] = [];
    for (const x of el.querySelectorAll<HTMLElement>('button, input, select, label, .mit-hilfe')) {
      const r = x.getBoundingClientRect();
      const bezeichnung = `${x.tagName}.${x.className}`;
      if (r.left < k.left - 1 || r.right > k.right + 1) probleme.push(`${bezeichnung}: ragt aus der Karte`);
      // Die 44-px-Tippfläche des Hilfebuttons (::after) ist absichtlich größer als sein 24-px-Symbol.
      // Sie erzeugt am umschließenden .mit-hilfe keinen sichtbaren Textüberlauf; Text und Symbol werden separat geprüft.
      if (x.scrollWidth > x.clientWidth + 1 && x.tagName !== 'SELECT' && !x.classList.contains('mit-hilfe')) probleme.push(`${bezeichnung}: eigener Überlauf`);
      if (x instanceof HTMLButtonElement || x instanceof HTMLSelectElement) {
        const stil = getComputedStyle(x);
        ctx.font = `${stil.fontStyle} ${stil.fontWeight} ${stil.fontSize} ${stil.fontFamily}`;
        const text = x instanceof HTMLSelectElement ? (x.selectedOptions[0]?.textContent ?? '') : (x.textContent ?? '');
        const nötig = ctx.measureText(text.trim()).width + parseFloat(stil.paddingLeft) + parseFloat(stil.paddingRight) + (x instanceof HTMLSelectElement ? 28 : 0);
        if (nötig > x.clientWidth + 1) probleme.push(`${bezeichnung}: „${text.trim()}“ nicht vollständig lesbar (${Math.round(nötig)} > ${x.clientWidth})`);
      }
    }
    return probleme;
  });
  expect(fehler).toEqual([]);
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
  if (test.info().project.name === 'pc') await werkzeugeVollstaendig(karte.getByTestId('meldeliste-werkzeuge'));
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


for (const laenge of [44, 68] as const) {
  test(`Titelleiste bei 1100/1280/1600 px: ${laenge} Zeichen, online und offline mit Warteeintrag`, async ({ page }) => {
    test.skip(test.info().project.name !== 'pc', 'Die drei PC-Breiten werden im PC-Projekt geprüft.');
    const suffix = ` ${test.info().project.name}`;
    const t = await turnier(page, 'N'.repeat(laenge - suffix.length));
    expect(t.name).toHaveLength(laenge);
    await oeffnen(page, t.tid);
    for (const breite of [1100, 1280, 1600]) {
      await page.setViewportSize({ width: breite, height: 860 });
      await kopfVollstaendig(page, t.name);

      await page.context().setOffline(true);
      await page.getByTestId('meldeliste').locator('input:not(:checked)').first().check();
      await expect(page.getByText('1 Eintrag wartet', { exact: true })).toBeVisible();
      await kopfVollstaendig(page, t.name);
      await ohneHorizontalScroll(page);

      await page.context().setOffline(false);
      await page.evaluate(() => dispatchEvent(new Event('online')));
      await expect(page.getByText(/\d+ (?:Eintrag wartet|Einträge warten)/)).toHaveCount(0, { timeout: 20_000 });
    }
  });
}

test('Leitstand-Ablage wird am Handy weder abgeschnitten noch vom Kontoknopf überdeckt', async ({ page }) => {
  test.skip(test.info().project.name !== 'handy', 'Der gemeldete Konflikt mit dem Kontoknopf betrifft das Handy.');
  const t = await turnier(page, 'Leitstand Status');
  await oeffnen(page, t.tid);
  const karte = page.getByTestId('konkurrenz');
  await karte.getByTestId('angezeigte-melden').click();
  await expect(karte.getByTestId('angezeigte-melden')).toHaveText('Angezeigte melden (0)');
  await karte.getByRole('button', { name: 'Auslosen' }).click();
  page.once('dialog', (d) => void d.accept());
  await karte.getByTestId('starten').click();
  await page.goto(`./#/t/${t.tid}/leitstand`);
  const ablage = page.getByTestId('kopf-ablage');
  await expect(ablage).toContainText('Verbunden');
  const fehler = await ablage.evaluate((el) => {
    const a = el.getBoundingClientRect();
    const konto = document.querySelector('.konto-knopf')!.getBoundingClientRect();
    const probleme: string[] = [];
    if (el.scrollWidth > el.clientWidth + 1) probleme.push('Ablage hat verborgenen Überlauf');
    for (const x of el.querySelectorAll<HTMLElement>('.status, .status > span, a, button')) {
      const r = x.getBoundingClientRect();
      if (r.left < a.left - 1 || r.right > a.right + 1) probleme.push(`${x.tagName}.${x.className}: abgeschnitten`);
      if (r.right > konto.left + 1) probleme.push(`${x.tagName}.${x.className}: vom Kontoknopf überdeckt`);
    }
    return probleme;
  });
  expect(fehler).toEqual([]);
});

for (const bereich of ['konkurrenzen', 'teilnehmer/k'] as const) {
  test(`Werkzeugzeile bleibt bei 1100/1280/1600 px lesbar: ${bereich}`, async ({ page }) => {
    test.skip(test.info().project.name !== 'pc', 'Die drei PC-Breiten werden im PC-Projekt geprüft.');
    const t = await turnier(page, `Werkzeuglesbarkeit ${bereich}`);
    await oeffnen(page, t.tid, bereich);
    const karte = page.getByTestId(bereich === 'konkurrenzen' ? 'konkurrenz' : 'abschnitt-konkurrenz');
    for (const breite of [1100, 1280, 1600]) {
      await page.setViewportSize({ width: breite, height: 860 });
      await naechsteZeichnung(page);
      await werkzeugeVollstaendig(karte.getByTestId('meldeliste-werkzeuge'));
      await ohneHorizontalScroll(page);
    }
  });
}

for (const wahl of ['ttr_ab', 'klasse'] as const) {
  test(`Gespeicherte Sortierung ${wahl} gilt nicht ohne Turnierangabe und bleibt gespeichert`, async ({ page }) => {
    test.skip(test.info().project.name !== 'pc', 'Speicherwechsel und Paarliste werden im PC-Projekt geprüft.');
    const schluessel = 'ttgpt:tt-konkurrenz-meldungen-sortierung';
    const mitAngaben = await turnier(page, `Sortierquelle ${wahl}`);
    await oeffnen(page, mitAngaben.tid);
    await page.getByTestId('meldeliste-sortierung').selectOption(wahl);
    expect(await page.evaluate((k) => localStorage.getItem(k), schluessel)).toBe(JSON.stringify(wahl));

    const ohne = await turnier(page, `Sortierziel ${wahl}`, {}, { angaben: [] });
    await page.goto(`./#/t/${ohne.tid}/konkurrenzen`);
    await expect(page.getByTestId('turnier-raster')).toBeVisible();
    await expect(page.getByTestId('meldeliste-sortierung')).toHaveValue('nachname');
    const liste = page.getByTestId('meldeliste');
    await expect(liste.locator('li').first()).toContainText('Zoe Alpha');
    await expect(liste.locator('li').last()).toContainText('Adam Zulu');
    expect(await page.evaluate((k) => localStorage.getItem(k), schluessel)).toBe(JSON.stringify(wahl));

    if (wahl === 'ttr_ab') {
      const paare = await turnier(page, 'Paarsortierung ohne TTR', {}, { angaben: [], art: 'doppel' });
      await page.goto(`./#/t/${paare.tid}/konkurrenzen`);
      await expect(page.getByTestId('turnier-raster')).toBeVisible();
      const erwartet = [
        'Zoe Alpha', 'Adam Beta', 'Ben Beta', 'Eva Epsilon', 'Hugo Eta',
        'Greta Gamma', 'Ida Iota', 'Fritz Phi', 'Adam Zulu',
      ];
      for (const beschriftung of ['Spieler 1', 'Spieler 2']) {
        const auswahl = page.getByLabel(beschriftung, { exact: true });
        await expect(auswahl).toBeVisible();
        const optionen = await auswahl.locator('option').allTextContents();
        expect(optionen.slice(1)).toEqual(erwartet);
      }
      expect(await page.evaluate((k) => localStorage.getItem(k), schluessel)).toBe(JSON.stringify(wahl));
    }
  });
}

test('Oben stehender Turniername hinterlässt ohne Meta-Inhalte keinen leeren Kopfkasten', async ({ page }) => {
  test.skip(test.info().project.name !== 'pc', 'Der leere Kasten betrifft die PC-Titelleiste.');
  await page.setViewportSize({ width: 1600, height: 860 });
  const t = await turnier(page, 'Ohne Kopfmetadaten');
  await oeffnen(page, t.tid);
  await expect(page.getByTestId('turniername-oben')).toContainText(t.name);
  await expect(page.locator('section.kopf')).toHaveCount(0);
});

test('Pfeil und Knöpfe bei Angaben im Turnier haben am Handy mindestens 8 px Abstand', async ({ page }) => {
  test.skip(test.info().project.name !== 'handy', 'Mobiler Summary-Pfeil und Knopfabstand.');
  const t = await turnier(page, 'Pfeilabstand');
  await oeffnen(page, t.tid);
  const angaben = page.getByTestId('abschnitt-angaben');
  const summary = angaben.locator('summary');
  const knopf = page.getByTestId('konkurrenz-anlage-umschalten');
  const masse = await summary.evaluate((el) => {
    const stil = getComputedStyle(el);
    const pfeil = getComputedStyle(el, '::after');
    const s = el.getBoundingClientRect();
    const b = document.querySelector('[data-testid="konkurrenz-anlage-umschalten"]')!.getBoundingClientRect();
    return {
      umbruch: stil.flexWrap,
      spaltenabstand: parseFloat(stil.columnGap),
      pfeilFlex: pfeil.flexShrink,
      abstandZumKnopf: b.top - s.bottom,
    };
  });
  expect(masse.umbruch).toBe('nowrap');
  expect(masse.spaltenabstand).toBeGreaterThanOrEqual(8);
  expect(masse.pfeilFlex).toBe('0');
  expect(masse.abstandZumKnopf).toBeGreaterThanOrEqual(8);
  await summary.click();
  await expect(angaben.getByRole('button', { name: 'Speichern', exact: true })).toBeVisible();
  const offenAbstand = await summary.evaluate((el) => parseFloat(getComputedStyle(el).marginBottom));
  expect(offenAbstand).toBeGreaterThanOrEqual(8);
  await ohneHorizontalScroll(page);
});
