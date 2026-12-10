import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { angabenSetzen, reiterOeffnen, tastaturEingabe } from './hilfen';

/**
 * Paket 0.28 (Wünsche 01.12.):
 * - Turnierbaum in „Tabellen“ wie auf dem Papier: Kopf (Veranstaltung, Datum, Konkurrenz), Setzplätze 1…P, Linien, Sieger-Zeile;
 *   leere Vorlage vor dem Start der Endrunde.
 * - Leitstand: „Platzierungsrunde starten“ direkt unter dem Konkurrenznamen.
 * Einzelgerät-Betrieb (ohne Server) auf Handy, Tablet und PC.
 */

async function bild(page: Page, name: string) {
  const ordner = `bilder/${test.info().project.name}`;
  mkdirSync(ordner, { recursive: true });
  await page.screenshot({ path: `${ordner}/${name}.png`, fullPage: true, scale: 'css' });
}

async function layoutPruefen(page: Page, bereich: Locator) {
  const breit = await page.evaluate(() => document.scrollingElement!.scrollWidth - document.scrollingElement!.clientWidth);
  expect(breit, 'waagerechter Scrollbalken').toBeLessThanOrEqual(1);
  const zuKlein = await bereich.locator('button:visible:not(.knopf-hilfe), select:visible').evaluateAll((els) =>
    els
      .filter((e) => {
        if ((e as HTMLElement).closest('.kwahl')) return false;
        // Beleg-Automatik (Rahmen 44 px) und kleine Knöpfe der Spielerliste (Wunsch 07.12.2026): in leitstand.spec.ts geprüft
        if ((e as HTMLElement).closest('.auto, .sp-knoepfe')) return false;
        const r = e.getBoundingClientRect();
        return r.height > 0 && r.height < 44;
      })
      .map((e) => `${e.tagName} ${(e.textContent ?? '').trim().slice(0, 30)} ${Math.round(e.getBoundingClientRect().height)}px`),
  );
  expect(zuKlein, 'Touch-Ziele unter 44 px').toEqual([]);
}

async function schnellTurnier(page: Page, namen: string, modus: 'ko' | 'gruppen_ko') {
  await page.goto('./');
  await page.getByTestId('schnelles-spiel').click();
  await page.getByTestId('schnell-modus').selectOption(modus);
  await page.getByTestId('schnell-namen').fill(namen);
  await page.getByTestId('schnell-los').click();
  await expect(page.getByTestId('spiel').first()).toBeVisible();
}

async function ergebnis(page: Page, spiel: Locator, gewinntLinks: boolean, saetze = 2) {
  await spiel.click();
  const dlg = page.getByRole('dialog');
  await tastaturEingabe(dlg);
  for (let sz = 1; sz <= saetze; sz++) {
    await dlg.getByTestId(`satz-${sz}`).getByRole('radio').nth(gewinntLinks ? 0 : 1).click();
    await dlg.getByLabel(`Punkte des Verlierers Satz ${sz}`).fill('6');
  }
  await dlg.getByRole('button', { name: 'Ergebnis speichern' }).click();
  await expect(dlg).toBeHidden();
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Bereiche' });

test('Turnierbaum: Setzplätze 1–8, Kopf, Linien und leere Sieger-Zeile', async ({ page }) => {
  const fehler: string[] = [];
  page.on('pageerror', (e) => fehler.push(e.message));
  await schnellTurnier(page, 'Anna Alt\nBen Berg\nCem Claus\nDora Dietz\nEmil Eck\nFiona Fuchs\nGero Gans\nHanna Hess', 'ko');
  await reiterOeffnen(page, 'Tabellen');
  const baum = page.getByTestId('turnierbaum');
  await expect(baum).toBeVisible();
  await expect(baum.getByTestId('tb-spiel')).toHaveCount(7);
  const ersterKnoten = baum.getByTestId('tb-spiel').first();
  const normalBreite = (await ersterKnoten.boundingBox())!.width;
  await baum.getByTestId('baum-groesse').selectOption({ label: '125 %' });
  expect((await ersterKnoten.boundingBox())!.width).toBeGreaterThan(normalBreite);
  await baum.getByTestId('baum-groesse').selectOption({ label: '100 %' });
  await expect(baum).toHaveAttribute('data-plaetze', '8');
  // Kopf wie auf dem Papier
  await expect(baum).toContainText('Veranstaltung');
  await expect(baum).toContainText('Datum');
  await expect(baum).toContainText('Konkurrenz');
  // Rundennamen und Sieger-Zeile
  for (const r of ['Viertelfinale', 'Halbfinale', 'Endspiel', 'Sieger']) await expect(baum.getByRole('heading', { name: r })).toBeVisible();
  await expect(baum.getByTestId('tb-sieger')).toHaveText('');
  // Setzplätze 1–8, nur 1 und 8 sind gesetzt (rot)
  const nummern = await baum.locator('.nr').allTextContents();
  expect(nummern).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
  await expect(baum.locator('.nr.gesetzt')).toHaveCount(2);
  // Antippen öffnet das Spiel
  await baum.getByTestId('tb-spiel').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await layoutPruefen(page, page.locator('main'));
  await bild(page, 'p28-01-turnierbaum');
  expect(fehler).toEqual([]);
});

test('Turnierbaum: Sieger rückt nach und steht auf der Sieger-Zeile', async ({ page }) => {
  await schnellTurnier(page, 'Anna Alt\nBen Berg\nCem Claus\nDora Dietz', 'ko');
  await nav(page).getByRole('link', { name: 'Spiele', exact: true }).click();
  for (let i = 0; i < 3; i++) await ergebnis(page, page.locator('[data-testid=spiel]:not(.fertig)').first(), true, 2);
  await reiterOeffnen(page, 'Tabellen');
  const baum = page.getByTestId('turnierbaum');
  await expect(baum.getByTestId('tb-sieger')).not.toHaveText('');
  const sieger = (await baum.getByTestId('tb-sieger').textContent())!.trim();
  // Der Sieger steht auch im Endspiel als hervorgehobene Zeile mit 2 gewonnenen Sätzen
  await expect(baum.locator('.zeile.sieger').filter({ hasText: sieger }).last()).toContainText('2');
  await layoutPruefen(page, page.locator('main'));
  await bild(page, 'p28-02-turnierbaum-sieger');
});

test('Gruppen + K.-o.: leere Vorlage der Endrunde im Turnierbaum', async ({ page }) => {
  await schnellTurnier(page, 'Anna Alt\nBen Berg\nCem Claus\nDora Dietz\nEmil Eck\nFiona Fuchs\nGero Gans\nHanna Hess', 'gruppen_ko');
  await reiterOeffnen(page, 'Tabellen');
  await page.getByTestId('ansicht-baum').click();
  const vorschau = page.getByTestId('baum-vorschau');
  await expect(vorschau.getByTestId('turnierbaum')).toBeVisible();
  await expect(vorschau).toContainText('Halbfinale');
  await expect(vorschau).toContainText('Endspiel');
  await expect(vorschau.locator('.nr').first()).toHaveText('1');
  await expect(vorschau.getByTestId('tb-spiel').first()).toBeVisible();
  // Vorlage: nichts anklickbar
  await expect(vorschau.locator('button.box')).toHaveCount(0);
  await layoutPruefen(page, page.locator('main'));
  await bild(page, 'p28-03-baum-vorlage');
});

test('Leitstand: Platzierungsrunde direkt unter dem Konkurrenznamen starten', async ({ page }) => {
  const fehler: string[] = [];
  page.on('pageerror', (e) => fehler.push(e.message));
  await page.route(/api\/index\.php/, (r) => r.abort());
  await page.goto('./');
  await page.getByTestId('neues-turnier').click();
  await page.getByLabel('Name des Turniers').fill('Platzpokal');
  await page.getByLabel(/^Dein Name/).fill('Sascha');
  await page.getByRole('button', { name: 'Turnier anlegen' }).click();
  await reiterOeffnen(page, /^Teilnehmer/);
  await page.getByRole('button', { name: '+ Neuer Teilnehmer' }).click();
  for (const [v, n] of [['Anna', 'Alpha'], ['Ben', 'Beta'], ['Cem', 'Gamma'], ['Dora', 'Delta']]) {
    await page.getByLabel('Vorname').fill(v!);
    await page.getByLabel('Nachname').fill(n!);
    await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
    await expect(page.getByText(`${v} ${n} ✓`)).toBeVisible();
  }
  await reiterOeffnen(page, 'Konkurrenzen');
  await page.getByLabel('Name', { exact: true }).fill('Platzrunde');
  await page.getByRole('radio', { name: /^Gruppen \+ Platzierungsgruppen/ }).check();
  await page.getByLabel('Gewinnsätze', { exact: true }).selectOption('3');
  await page.getByTestId('aufsteiger').selectOption('1');
  await page.getByRole('button', { name: 'Konkurrenz anlegen' }).click();
  const karte = page.getByTestId('konkurrenz');
  await karte.getByRole('button', { name: /Angezeigte melden/ }).click();
  await karte.getByLabel('Anzahl Gruppen').selectOption('2');
  await karte.getByRole('button', { name: 'Auslosen' }).click();
  page.once('dialog', (d) => void d.accept());
  await karte.getByTestId('starten').click();
  await expect(karte.getByText('Gruppenphase')).toBeVisible();
  await angabenSetzen(page, { tische: '2' });

  // Solange Vorrundenspiele offen sind, gibt es im Leitstand keinen Startknopf
  await reiterOeffnen(page, 'Leitstand');
  const ls = page.getByTestId('leitstand');
  await expect(ls).toBeVisible();
  await expect(ls.getByTestId('platz-starten')).toHaveCount(0);

  // Vorrunde in „Spiele“ beenden
  await nav(page).getByRole('link', { name: 'Spiele', exact: true }).click();
  for (let i = 0; i < 2; i++) await ergebnis(page, page.locator('[data-testid=spiel]:not(.fertig)').first(), true, 2);

  // Jetzt steht „Platzierungsrunde“ im Leitstand direkt unter dem Namen der Konkurrenz
  await reiterOeffnen(page, 'Leitstand');
  const spalte = ls.locator('[data-testid^="ls-spalte-"]').first();
  await expect(spalte.locator('.spalte-kopf h4').first()).toContainText('Platzrunde');
  const stufe = spalte.locator('[data-testid^="ls-stufenwechsel-"]');
  await expect(stufe.getByTestId('platz-starten')).toBeVisible();
  await expect(stufe.getByTestId('platz-vorschau')).toContainText('Plätze 1–2');
  // Namen der Konkurrenz nicht doppelt
  await expect(spalte.locator('strong', { hasText: 'Platzrunde' })).toHaveCount(0);
  await layoutPruefen(page, ls);
  await bild(page, 'p28-04-leitstand-platzrunde');
  page.once('dialog', (d) => void d.accept());
  await stufe.getByTestId('platz-starten').click();
  await expect(ls.getByTestId('platz-starten')).toHaveCount(0);
  await expect(ls.getByTestId('ls-spiel').first()).toBeVisible();
  expect(fehler).toEqual([]);
});
