import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { ADMIN } from './einrichten';

/** Oberflächenpaket 0.34: Gruppenzettel, Vorrundenübernahme und Plätze 5–8. */

const NAMEN: Record<string, [string, string]> = {
  a: ['Anna', 'Alpha'], b: ['Ben', 'Beta'], c: ['Cem', 'Gamma'], d: ['Dora', 'Delta'],
  e: ['Eva', 'Epsilon'], f: ['Fritz', 'Phi'], g: ['Greta', 'Groth'], h: ['Hugo', 'Eta'],
};
const IDS = Object.keys(NAMEN);
type Seed = [string, Record<string, unknown>];

async function post(page: Page, route: string, data: unknown, token?: string, query = '') {
  const antwort = await page.request.post(`./api/index.php?r=${route}${query}`, {
    data,
    headers: token ? { 'X-TT-Token': token } : {},
  });
  expect(antwort.ok(), `${route}: HTTP ${antwort.status()}`).toBe(true);
  return antwort.json();
}

function ergebnis(konkurrenz: string, spiel: string, a: string, b: string, aGewinnt = true): Seed {
  return ['spiel.ergebnis', {
    konkurrenz, spiel, a, b,
    ergebnis: { saetze: aGewinnt ? [[11, 5], [11, 6]] : [[5, 11], [6, 11]] },
  }];
}

async function turnier(
  page: Page,
  name: string,
  optionen: { modus?: 'jgj' | 'gruppen_platz' | 'gruppen_ko'; vorrunde?: boolean; plaetze?: boolean; zweitePhase?: boolean } = {},
) {
  const login = await post(page, 'login', ADMIN);
  const angelegt = await post(page, 'turnier.anlegen', {
    name: `${name} ${test.info().project.name}`, datum: null,
  }, login.token);
  const tid = angelegt.turnier.id as string;
  const modus = optionen.modus ?? 'jgj';
  const ids = modus === 'jgj' ? IDS.slice(0, 4) : IDS;
  const seed: Seed[] = [['turnier.daten', { tische: 2, satzMinuten: 4, pause: 0 }]];
  for (const id of ids) seed.push(['spieler.angelegt', { id, vorname: NAMEN[id]![0], nachname: NAMEN[id]![1], verein: 'TTC Test' }]);
  seed.push(['konkurrenz.angelegt', {
    id: 'k',
    einst: {
      name: 'Herren A', modus, bestOf: 3, eingabe: 'punkte', aufsteiger: 2,
      vorrundeUebernehmen: optionen.vorrunde ?? false,
      plaetze5bis8: optionen.plaetze ?? false,
    },
  }]);
  for (const id of ids) seed.push(['teilnehmer.gemeldet', { konkurrenz: 'k', id }]);
  const gruppen = modus === 'jgj' ? [ids] : [ids.slice(0, 4), ids.slice(4, 8)];
  seed.push(['auslosung.gesetzt', { konkurrenz: 'k', phase: 'gruppen', zufall: 42, gruppen }]);
  seed.push(['phase.gestartet', { konkurrenz: 'k', phase: 'gruppen' }]);

  if (optionen.zweitePhase) {
    // Eindeutige Reihenfolge a>b>c>d bzw. e>f>g>h, daher sind die Platzierungsgruppen eindeutig.
    for (let g = 0; g < gruppen.length; g++) {
      const mitglieder = gruppen[g]!;
      for (let i = 0; i < mitglieder.length; i++) {
        for (let j = i + 1; j < mitglieder.length; j++) {
          const a = mitglieder[i]!;
          const b = mitglieder[j]!;
          seed.push(ergebnis('k', `g${g}-${a}-${b}`, a, b));
        }
      }
    }
    if (modus === 'gruppen_platz') {
      seed.push(['phase.gestartet', {
        konkurrenz: 'k', phase: 'ko', gruppen: [['a', 'e', 'b', 'f'], ['c', 'g', 'd', 'h']],
      }]);
    } else {
      seed.push(['auslosung.gesetzt', { konkurrenz: 'k', phase: 'ko', zufall: 42, plaetze: ['a', 'f', 'e', 'b'] }]);
      seed.push(['phase.gestartet', { konkurrenz: 'k', phase: 'ko' }]);
    }
  }

  const gesendet = await post(page, 'events', {
    ereignisse: seed.map(([art, daten], i) => ({
      id: `k034-${test.info().project.name}-${String(i).padStart(4, '0')}`,
      art, daten,
      zeit: new Date(Date.now() - 120_000 + i * 500).toISOString(),
      geraet: 'paket-034-test',
    })),
  }, angelegt.token, `&turnier=${tid}`);
  expect(gesendet.abgelehnt ?? []).toEqual([]);
  return { tid };
}

async function oeffnen(page: Page, tid: string, bereich = 'leitstand') {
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

async function darstellung(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'kein horizontaler Überlauf').toBe(true);
  const zuKlein = await page.locator('[data-testid^="gruppe-"]:visible, [data-testid^="gruppen-"]:visible').evaluateAll((els) => els
    .filter((e) => e instanceof HTMLButtonElement || e instanceof HTMLAnchorElement)
    .filter((e) => e.getBoundingClientRect().height < 44)
    .map((e) => `${e.getAttribute('data-testid')}: ${Math.round(e.getBoundingClientRect().height)}px`));
  expect(zuKlein, 'Gruppenbedienelemente mindestens 44 px').toEqual([]);
}

test('Gruppenzettel an zwei und einen Tisch, Gruppenkachel, Druck mit QR und Rückgabe', async ({ page }) => {
  const t = await turnier(page, 'Gruppenzettel');
  await oeffnen(page, t.tid);
  const aufruf = page.getByTestId('gruppen-aufruf');
  await aufruf.locator('summary').click();
  await expect(page.getByTestId('gruppe-zwei-tische-k-0')).toBeEnabled();
  await page.getByTestId('gruppe-zwei-tische-k-0').click();
  await expect(page.getByTestId('ls-tisch-1').locator('.gruppen-kachel')).toContainText('Gruppe A');
  await expect(page.getByTestId('ls-tisch-2').locator('.gruppen-kachel')).toContainText('Gruppe A');
  // 0.37: keine Gruppe mehr zur Wahl → Block ausgeblendet
  await expect(page.getByTestId('gruppen-aufruf')).toHaveCount(0);
  await expect(page.getByTestId('ls-gruppe-zurueck-1')).toHaveText('Spielzettel zurück');
  await darstellung(page);
  await bild(page, '034-gruppen-zwei-tische');

  await page.getByTestId('ls-gruppe-drucken-1').click();
  const zettel = page.getByTestId('gz-blatt-k-0');
  await expect(zettel).toBeVisible();
  await expect(zettel.getByTestId('gz-tisch')).toHaveText('Tisch 1 + 2');
  await expect(zettel.locator('table.gz-spiele tbody tr')).toHaveCount(6);
  await expect(zettel.getByRole('img', { name: 'Gruppen-Ergebniseingabe' })).toBeVisible();
  await expect(page.locator('header nav, header a').first()).toBeVisible();
  await darstellung(page);
  expect(await page.getByTestId('druck-dokument').evaluate((e) => e.scrollWidth <= e.clientWidth + 1), 'Druckvorschau ohne internen Horizontalbalken').toBe(true);
  await bild(page, '034-gruppenzettel-druck');

  // 0.37: Kreuztabelle (Aushang) mit Namen in den Spaltenköpfen
  await page.getByTestId('druck-art').selectOption('gruppen');
  await expect(page.getByTestId('kreuz-kopf').first()).toContainText('Anna Alpha');
  await expect(page.getByTestId('kreuz-kopf')).toHaveCount(4);
  await darstellung(page);
  expect(await page.locator('table.kreuz').first().evaluate((e) => e.scrollWidth <= e.clientWidth + 1), 'Kreuztabelle vollständig sichtbar').toBe(true);
  await bild(page, '037-kreuztabelle-namen');

  // 0.37: „Zurück“ führt zum Leitstand zurück
  await page.getByTestId('druck-zurueck').click();
  await expect(page.getByTestId('leitstand')).toBeVisible();
  page.on('dialog', (d) => d.accept());
  await page.getByTestId('ls-gruppe-zurueck-1').click();
  await expect(page.getByTestId('ls-tisch-1').locator('.gruppen-kachel')).toHaveCount(0);
  await expect(page.getByTestId('ls-tisch-2').locator('.gruppen-kachel')).toHaveCount(0);
});

test('Gruppe über die Tischauswahl aufrufen, Aufruf zurücknehmen, alle Ergebnisse eintragen (0.37)', async ({ page }) => {
  const t = await turnier(page, 'Gruppenwahl');
  await oeffnen(page, t.tid);
  page.on('dialog', (d) => d.accept());
  const wahl = page.getByTestId('ls-tisch-spielwahl-2');
  await expect(wahl.locator('optgroup[label="Ganze Gruppe an diesen Tisch"] option')).toHaveCount(1);
  await wahl.selectOption({ index: 1 });
  await expect(page.getByTestId('ls-tisch-2').locator('.gruppen-kachel')).toContainText('Gruppe A');
  await expect(page.getByTestId('gruppen-aufruf')).toHaveCount(0);
  // versehentlich – zurücknehmen
  await page.getByTestId('ls-gruppe-aufruf-zurueck-2').click();
  await expect(page.getByTestId('ls-tisch-2').locator('.gruppen-kachel')).toHaveCount(0);
  await expect(page.getByTestId('gruppen-aufruf')).toHaveCount(1);
  // erneut an Tisch 1, Ergebnisse aller Spiele über die Kachel
  await page.getByTestId('ls-tisch-spielwahl-1').selectOption({ index: 1 });
  await page.getByTestId('ls-gruppe-ergebnisse-1').click();
  const dlg = page.getByTestId('ls-gruppe-ergebnis-dialog');
  await expect(dlg.getByTestId('ls-gruppe-erg-spiel')).toHaveCount(6);
  await darstellung(page);
  await bild(page, '037-gruppe-ergebnisse');
  await dlg.getByRole('button', { name: 'Eintragen' }).nth(3).click();
  await expect(page.getByRole('dialog').filter({ hasText: 'Ergebnis' }).first()).toBeVisible();
});

test('Vorrundenübernahme kennzeichnet Spiele und Tabellen und ist nach Start gesperrt', async ({ page }) => {
  const t = await turnier(page, 'Vorrundenübernahme', { modus: 'gruppen_platz', vorrunde: true, zweitePhase: true });
  await oeffnen(page, t.tid, 'spiele');
  await page.getByRole('radio', { name: 'Alle', exact: true }).click();
  await expect(page.getByTestId('aus-vorrunde')).toHaveCount(4);
  await bild(page, '034-aus-vorrunde-spiele');
  await page.goto(`./#/t/${t.tid}/tabellen`);
  await expect(page.getByTestId('vorrunde-uebernommen')).toHaveCount(2);
  await darstellung(page);
  await bild(page, '034-aus-vorrunde-tabellen');

  await page.goto(`./#/t/${t.tid}/konkurrenzen`);
  await page.getByTestId('konkurrenz-bearbeiten').click();
  await expect(page.getByTestId('vorrunde-uebernehmen')).toBeChecked();
  await expect(page.getByTestId('vorrunde-uebernehmen')).toBeDisabled();
});

test('Plätze 5–8 erscheinen als eigene Spiele; Option ist nach K.-o.-Start gesperrt', async ({ page }) => {
  const t = await turnier(page, 'Plätze 5 bis 8', { modus: 'gruppen_ko', plaetze: true, zweitePhase: true });
  await oeffnen(page, t.tid, 'spiele');
  await expect(page.getByTestId('spiel').filter({ hasText: 'Plätze 5–8 · Vorrunde' })).toHaveCount(2);
  await expect(page.getByTestId('spiel').filter({ hasText: 'Spiel um Platz 5' })).toBeVisible();
  await expect(page.getByTestId('spiel').filter({ hasText: 'Spiel um Platz 7' })).toBeVisible();
  await darstellung(page);
  await bild(page, '034-plaetze-5-bis-8');

  await page.goto(`./#/t/${t.tid}/konkurrenzen`);
  await page.getByTestId('konkurrenz-bearbeiten').click();
  await expect(page.getByTestId('plaetze-5-bis-8')).toBeChecked();
  await expect(page.getByTestId('plaetze-5-bis-8')).toBeDisabled();
});

test('Turnierbaum für Plätze 5–8 unter „Tabellen“ und im Druck', async ({ page }) => {
  const t = await turnier(page, 'Platzbaum', { modus: 'gruppen_ko', plaetze: true, zweitePhase: true });
  await oeffnen(page, t.tid, 'tabellen');
  const pb = page.getByTestId('platzbaum');
  await expect(pb).toHaveCount(1);
  await expect(pb.getByTestId('tb-titel')).toHaveText('Plätze 5–8');
  await expect(pb.getByText('Spiel um Platz 7')).toBeVisible();
  await expect(pb.getByTestId('tb-spiel')).toHaveCount(4);
  // Optional: nur Gruppentabellen blendet die Bäume aus
  await page.getByTestId('tabellen-ansicht').getByRole('button', { name: 'Gruppentabellen' }).click();
  await expect(pb).toHaveCount(0);
  await page.getByTestId('ansicht-baum').click();
  await expect(page.getByTestId('platzbaum')).toHaveCount(1);
  await darstellung(page);
  await bild(page, 'baeume-036-platzbaum');
  await page.goto(`./#/druck/${t.tid}/baum`);
  await expect(page.getByTestId('platzbaum-druck')).toBeVisible();
});

test('Ablaufbaum bei Gruppen + Platzierungsgruppen ist zuschaltbar', async ({ page }) => {
  const t = await turnier(page, 'Ablaufbaum', { modus: 'gruppen_platz', zweitePhase: true });
  await oeffnen(page, t.tid, 'tabellen');
  await expect(page.getByTestId('stufenbaum')).toHaveCount(0);
  await page.getByTestId('ansicht-baum').click();
  const sb = page.getByTestId('stufenbaum');
  await expect(sb).toBeVisible();
  await expect(sb.getByTestId('stufenbaum-block')).toHaveCount(2);
  await expect(sb.getByTestId('stufenbaum-block').first()).toContainText('Plätze 1–4');
  await expect(sb.getByTestId('stufenbaum-block').first()).toContainText('A1');
  await darstellung(page);
  await bild(page, 'baeume-036-ablauf');
  await page.goto(`./#/druck/${t.tid}/baum`);
  await expect(page.getByTestId('stufenbaum-druck')).toBeVisible();
});
