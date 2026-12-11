import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { ADMIN } from './einrichten';

const NAMEN: Record<string, [string, string]> = {
  a: ['Anna', 'Alpha'], b: ['Ben', 'Beta'], c: ['Cem', 'Gamma'], d: ['Dora', 'Delta'],
  e: ['Eva', 'Epsilon'], f: ['Fritz', 'Phi'], g: ['Greta', 'Gamma'], h: ['Hugo', 'Eta'],
};

async function turnier(page: Page, name: string, ids: string[], tische: number) {
  const post = async (route: string, data: unknown, token?: string, query = '') => {
    const antwort = await page.request.post(`./api/index.php?r=${route}${query}`, {
      data,
      headers: token ? { 'X-TT-Token': token } : {},
    });
    expect(antwort.ok(), `${route}: HTTP ${antwort.status()}`).toBe(true);
    return antwort.json();
  };
  const login = await post('login', ADMIN);
  const angelegt = await post('turnier.anlegen', { name: `${name} ${test.info().project.name}`, datum: null }, login.token);
  const tid = angelegt.turnier.id as string;
  const seed: [string, Record<string, unknown>][] = [['turnier.daten', { tische, satzMinuten: 4, pause: 0 }]];
  for (const id of ids) seed.push(['spieler.angelegt', { id, vorname: NAMEN[id]![0], nachname: NAMEN[id]![1], verein: 'TTC Test' }]);
  seed.push(['konkurrenz.angelegt', { id: 'k', einst: { name: 'Herren B', modus: 'jgj', bestOf: 3, eingabe: 'punkte' } }]);
  for (const id of ids) seed.push(['teilnehmer.gemeldet', { konkurrenz: 'k', id }]);
  seed.push(
    ['auslosung.gesetzt', { konkurrenz: 'k', phase: 'gruppen', zufall: 42, gruppen: [ids] }],
    ['phase.gestartet', { konkurrenz: 'k', phase: 'gruppen' }],
  );
  const gesendet = await post('events', {
    ereignisse: seed.map(([art, daten], i) => ({
      id: `pause-seed-${String(i).padStart(4, '0')}`,
      art,
      daten,
      zeit: new Date(Date.now() - 60_000 + i * 1000).toISOString(),
      geraet: 'pause-pruefung-test',
    })),
  }, angelegt.token, `&turnier=${tid}`);
  expect(gesendet.abgelehnt ?? []).toEqual([]);
  const angelegteCodes = await post('codes.anlegen', {
    turnier: tid,
    eintraege: ids.map((bezug) => ({ rolle: 'spieler', bezug, name: bezug })),
  }, angelegt.token);
  const codes = Object.fromEntries(angelegteCodes.codes.map((x: { bezug: string; code: string }) => [x.bezug, x.code])) as Record<string, string>;
  /** Ruft ein Spiel an einen Tisch, während die Oberfläche bereits offen ist (Abgleich alle 15 s). */
  const aufrufen = async (spiel: string) => {
    const r = await post('events', {
      ereignisse: [{
        id: `pause-aufruf-${spiel}-${Date.now()}`,
        art: 'spiel.aufgerufen',
        daten: { konkurrenz: 'k', spiel, tisch: 1 },
        zeit: new Date().toISOString(),
        geraet: 'pause-pruefung-test',
      }],
    }, angelegt.token, `&turnier=${tid}`);
    expect(r.abgelehnt ?? []).toEqual([]);
  };
  return { tid, leitung: angelegt.leitung.code as string, codes, aufrufen };
}

async function leitstandOeffnen(page: Page, tid: string) {
  await page.goto('./#/anmelden');
  await page.getByLabel('E-Mail').fill(ADMIN.email);
  await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.passwort);
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
  await expect(page.getByTestId('neues-turnier')).toBeVisible();
  await page.goto(`./#/t/${tid}/leitstand`);
  const ls = page.getByTestId('leitstand');
  await expect(ls).toBeVisible();
  if (test.info().project.name !== 'pc') await ls.getByTestId('ls-liste-umschalten').click();
  const liste = ls.getByTestId('ls-spielerliste');
  await expect(liste).toBeVisible();
  return { ls, liste };
}

async function pauseDialogOeffnen(liste: Locator, ls: Locator) {
  await liste.locator('.sp').filter({ hasText: 'Anna A.' }).getByRole('checkbox').check();
  await liste.getByRole('button', { name: '15 Minuten Pause' }).click();
  await ls.getByTestId('ls-pause').click();
  const dialog = ls.page().getByTestId('pause-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('pause-hinweis-stocken')).toBeVisible();
  return dialog;
}

/** Effektiven Hintergrund über die Vorfahren ermitteln und WCAG-Kontrast zur Schrift berechnen. */
async function kontrast(wo: Locator): Promise<number> {
  return wo.evaluate((el) => {
    const rgb = (s: string): [number, number, number, number] => {
      const m = s.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0];
      const f = s.startsWith('color(') ? 255 : 1; // color(srgb …) nutzt 0–1 statt 0–255
      return [(m[0] ?? 0) * f, (m[1] ?? 0) * f, (m[2] ?? 0) * f, m.length > 3 ? (m[3] ?? 1) : 1];
    };
    const ueber = (oben: [number, number, number, number], unten: [number, number, number, number]): [number, number, number, number] => {
      const a = oben[3] + unten[3] * (1 - oben[3]);
      if (!a) return [0, 0, 0, 0];
      return [...[0, 1, 2].map((i) => ((oben[i] ?? 0) * oben[3] + (unten[i] ?? 0) * unten[3] * (1 - oben[3])) / a), a] as [number, number, number, number];
    };
    let hintergrund: [number, number, number, number] = [0, 0, 0, 0];
    let knoten: Element | null = el;
    while (knoten && hintergrund[3] < 1) {
      hintergrund = ueber(rgb(getComputedStyle(knoten).backgroundColor), hintergrund);
      knoten = knoten.parentElement;
    }
    const helligkeit = (c: [number, number, number, number]) => {
      const f = (v: number) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
    };
    const l1 = helligkeit(rgb(getComputedStyle(el).color));
    const l2 = helligkeit(hintergrund);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  });
}

async function kioskOeffnen(page: Page, tid: string, leitung: string) {
  await page.goto(`./#/station/${tid}/pausenraum`);
  const kiosk = page.getByTestId('kiosk');
  await expect(kiosk).toBeVisible();
  await kiosk.getByLabel('Leitungs-/Helferkennung').fill(leitung);
  await kiosk.getByRole('button', { name: 'Station freigeben', exact: true }).click();
  await expect(kiosk.getByTestId('kiosk-pause-anmelden')).toBeVisible();
  return kiosk;
}

async function pauseWaehlen(page: Page, minuten: number, code: string) {
  const kiosk = page.getByTestId('kiosk');
  await kiosk.getByTestId('kiosk-pause-anmelden').click();
  await kiosk.getByTestId(`kiosk-zeit-${minuten}`).click();
  await kiosk.getByTestId('kiosk-kennung').fill(code);
  await kiosk.getByTestId('kiosk-weiter').click();
  await expect(kiosk.getByText(/zurück um/)).toBeVisible();
}

async function bild(page: Page, name: string) {
  const ordner = `bilder/${test.info().project.name}`;
  mkdirSync(ordner, { recursive: true });
  await page.screenshot({ path: `${ordner}/${name}.png`, fullPage: true });
}

async function darstellungPruefen(page: Page, testIds: string[]) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  for (const id of testIds) {
    const element = page.getByTestId(id);
    await expect(element).toBeVisible();
    const box = await element.boundingBox();
    expect(box, id).not.toBeNull();
    expect(box!.width, `${id}: Breite`).toBeGreaterThanOrEqual(44);
    expect(box!.height, `${id}: Höhe`).toBeGreaterThanOrEqual(44);
  }
}

test('Kiosk: Spiel erst nach Pausenende bleibt ohne Prognosehinweis', async ({ page }) => {
  const t = await turnier(page, 'Pause ohne Konflikt', ['a', 'b', 'c', 'd'], 1);
  await kioskOeffnen(page, t.tid, t.leitung);
  await pauseWaehlen(page, 5, t.codes.c!);
  await expect(page.getByTestId('pause-hinweis')).toHaveCount(0);
  await expect(page.getByTestId('pause-hinweis-stocken')).toHaveCount(0);
  await expect(page.getByTestId('kiosk-bestaetigen')).toBeEnabled();
  await darstellungPruefen(page, ['kiosk-bestaetigen']);
});

test('Kiosk: Konflikt mit Ersatzspielen zeigt neutrale Information ohne Gegnername', async ({ page }) => {
  const t = await turnier(page, 'Pause mit Ersatz', ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], 2);
  await kioskOeffnen(page, t.tid, t.leitung);
  await pauseWaehlen(page, 5, t.codes.a!);
  const hinweis = page.getByTestId('pause-hinweis');
  await expect(hinweis).toBeVisible();
  await expect(hinweis).toContainText('Es gibt genug andere Spiele');
  await expect(hinweis).toContainText(/\d\d:\d\d Uhr/);
  await expect(hinweis).not.toContainText('Ben Beta');
  await expect(page.getByTestId('pause-hinweis-stocken')).toHaveCount(0);
  await expect(page.getByTestId('kiosk-bestaetigen')).toBeEnabled();
  await darstellungPruefen(page, ['kiosk-bestaetigen']);
  await bild(page, 'pause-kiosk-information');
});

test('Kiosk: Einziges offenes Spiel löst orange Stocken-Warnung aus', async ({ page }) => {
  const t = await turnier(page, 'Pause mit Stocken', ['a', 'b'], 1);
  await kioskOeffnen(page, t.tid, t.leitung);
  await pauseWaehlen(page, 15, t.codes.a!);
  const warnung = page.getByTestId('pause-hinweis-stocken');
  await expect(warnung).toBeVisible();
  await expect(warnung).toContainText('Wartezeiten an den Tischen');
  await expect(warnung).toContainText(/\d\d:\d\d Uhr/);
  await expect(page.getByTestId('kiosk-bestaetigen')).toBeEnabled();
  await darstellungPruefen(page, ['kiosk-bestaetigen']);
  await bild(page, 'pause-kiosk-warnung');
});

test('Kiosk: Kürzere kollisionsfreie Pause wird angeboten und eingetragen', async ({ page }) => {
  const t = await turnier(page, 'Kürzere Pause', ['a', 'b', 'c', 'd'], 1);
  await kioskOeffnen(page, t.tid, t.leitung);
  await pauseWaehlen(page, 30, t.codes.c!);
  await expect(page.getByTestId('pause-hinweis')).toBeVisible();
  await expect(page.getByTestId('pause-kuerzer')).toHaveText('Nur 10 Min. Pause');
  await darstellungPruefen(page, ['pause-kuerzer', 'kiosk-bestaetigen']);
  await page.getByTestId('pause-kuerzer').click();
  await expect(page.getByText(/10 Minuten Pause – zurück um/)).toBeVisible();
  await expect(page.getByTestId('pause-hinweis-stocken')).toHaveCount(0);
  await expect(page.getByTestId('pause-hinweis')).toHaveCount(0);
  await page.getByTestId('kiosk-bestaetigen').click();
  await expect(page.getByTestId('kiosk').getByRole('status')).toContainText('Pause bestätigt bis');
});

test('Leitstand: Prognosedialog abbrechen oder Pause unverändert trotzdem eintragen', async ({ page }) => {
  const t = await turnier(page, 'Pause im Leitstand', ['a', 'b'], 1);
  await page.goto('./#/anmelden');
  await page.getByLabel('E-Mail').fill(ADMIN.email);
  await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.passwort);
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
  await expect(page.getByTestId('neues-turnier')).toBeVisible();
  await page.goto(`./#/t/${t.tid}/leitstand`);
  const ls = page.getByTestId('leitstand');
  await expect(ls).toBeVisible();
  if (test.info().project.name !== 'pc') await ls.getByTestId('ls-liste-umschalten').click();
  const liste = ls.getByTestId('ls-spielerliste');
  await expect(liste).toBeVisible();
  await liste.locator('.sp').filter({ hasText: 'Anna A.' }).getByRole('checkbox').check();
  await liste.getByRole('button', { name: '15 Minuten Pause' }).click();
  await ls.getByTestId('ls-pause').click();
  const dialog = page.getByTestId('pause-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('pause-hinweis-stocken')).toBeVisible();
  await expect(dialog.getByTestId('pause-hinweis-stocken')).toContainText(/\d\d:\d\d Uhr/);
  await expect(dialog.getByTestId('pause-abbrechen')).toBeFocused();
  await darstellungPruefen(page, ['pause-trotzdem', 'pause-abbrechen']);
  await bild(page, 'pause-leitstand-dialog');
  await dialog.getByTestId('pause-abbrechen').click();
  await expect(dialog).toHaveCount(0);
  await expect(liste.locator('.sp').filter({ hasText: 'Anna A.' })).not.toContainText('Pause bis');
  await ls.getByTestId('ls-pause').click();
  await expect(dialog).toBeVisible();
  await dialog.getByTestId('pause-trotzdem').click();
  await expect(dialog).toHaveCount(0);
  await expect(liste.locator('.sp').filter({ hasText: 'Anna A.' })).toContainText('Pause bis');
  await expect(ls.getByTestId('ls-meldung')).toContainText('in Pause bis');
});

/* ---------- Ab 10.12.2026: Regressionen aus der Prüfung von PR #45 ---------- */

test('Kiosk: Warnung ist im Hell- und Dunkelmodus ausreichend kontrastreich', async ({ page }) => {
  const t = await turnier(page, 'Pause Kontrast Kiosk', ['a', 'b'], 1);
  await page.emulateMedia({ colorScheme: 'dark' });
  const kiosk = await kioskOeffnen(page, t.tid, t.leitung);
  await pauseWaehlen(page, 15, t.codes.a!);
  const warnung = kiosk.getByTestId('pause-hinweis-stocken');
  await expect(warnung).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-farbschema', 'dunkel');
  expect(await kontrast(warnung), 'Dunkelmodus').toBeGreaterThanOrEqual(4.5);
  await bild(page, 'pause-kiosk-warnung-dunkel');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-farbschema', 'hell');
  expect(await kontrast(warnung), 'Hellmodus').toBeGreaterThanOrEqual(4.5);
});

test('Leitstand: Warnung ist im Dunkelmodus ausreichend kontrastreich', async ({ page }) => {
  const t = await turnier(page, 'Pause Kontrast Leitstand', ['a', 'b'], 1);
  await page.emulateMedia({ colorScheme: 'dark' });
  const { ls } = await leitstandOeffnen(page, t.tid);
  await expect(page.locator('html')).toHaveAttribute('data-farbschema', 'dunkel');
  const dialog = await pauseDialogOeffnen(ls.getByTestId('ls-spielerliste'), ls);
  const warnung = dialog.getByTestId('pause-hinweis-stocken');
  expect(await kontrast(warnung)).toBeGreaterThanOrEqual(4.5);
  await bild(page, 'pause-leitstand-warnung-dunkel');
});

test('Leitstand: Tischaufruf bei offenem Dialog verhindert „Pause trotzdem eintragen“', async ({ page }) => {
  const t = await turnier(page, 'Pause Tisch Trotzdem', ['a', 'b'], 1);
  const { ls, liste } = await leitstandOeffnen(page, t.tid);
  const dialog = await pauseDialogOeffnen(liste, ls);
  await t.aufrufen('g0-a-b');
  // Warten, bis der Abgleich den Tischaufruf übernommen hat (Intervall 15 s).
  await expect(liste.locator('.sp').filter({ hasText: 'Anna A.' })).toContainText('Tisch', { timeout: 30_000 });
  await dialog.getByTestId('pause-trotzdem').click();
  await expect(dialog).toHaveCount(0);
  await expect(ls.getByTestId('ls-meldung')).toContainText('keine Pause vergeben');
  await expect(liste.locator('.sp').filter({ hasText: 'Anna A.' })).not.toContainText('Pause bis');
});

test('Leitstand: Tischaufruf bei offenem Dialog verhindert die kürzere Pause', async ({ page }) => {
  const t = await turnier(page, 'Pause Tisch Kuerzer', ['a', 'b', 'c', 'd'], 1);
  const { ls, liste } = await leitstandOeffnen(page, t.tid);
  await liste.locator('.sp').filter({ hasText: 'Cem G.' }).getByRole('checkbox').check();
  await liste.getByRole('button', { name: '30 Minuten Pause' }).click();
  await ls.getByTestId('ls-pause').click();
  const dialog = ls.page().getByTestId('pause-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('pause-kuerzer')).toBeVisible();
  await t.aufrufen('g0-c-d');
  await expect(liste.locator('.sp').filter({ hasText: 'Cem G.' })).toContainText('Tisch', { timeout: 30_000 });
  await dialog.getByTestId('pause-kuerzer').click();
  await expect(dialog).toHaveCount(0);
  await expect(ls.getByTestId('ls-meldung')).toContainText('keine Pause vergeben');
  await expect(liste.locator('.sp').filter({ hasText: 'Cem G.' })).not.toContainText('Pause bis');
});
