import { expect, test, type Page } from '@playwright/test';
import { reiterOeffnen } from './hilfen';
import { mkdirSync } from 'node:fs';

/**
 * Wünsche 07./08.12.2026: Tischkachel (Konkurrenz am Tisch oben, Wahl der bevorzugten Konkurrenz unten, bei nur einer
 * Konkurrenz beides weg), Rückfrage beim Einschalten der Beleg-Automatik, Funktionen von „Tische“ im Leitstand
 * (Tischmenü, Zahnrad, Zeitplan), „Tische“ nicht mehr im Menü, Pausengrenzen im Pausenbereich. Handy, Tablet, PC.
 */

async function bild(page: Page, name: string) {
  const ordner = `bilder/${test.info().project.name}`;
  mkdirSync(ordner, { recursive: true });
  await page.screenshot({ path: `${ordner}/${name}.png`, fullPage: true });
}

async function ohneQuerscrollen(page: Page) {
  const breit = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(breit, 'waagerechter Scrollbalken').toBeLessThanOrEqual(1);
}

test('Leitstand: Kachel, Automatik-Rückfrage, Tischmenü, Zeitplan und Pausengrenzen', async ({ page }) => {
  const fehler: string[] = [];
  page.on('pageerror', (e) => fehler.push(e.message));
  page.on('dialog', (d) => void d.accept());
  await page.route(/api\/index\.php/, (r) => r.abort());
  await page.goto('./#/schnell');
  await page.getByTestId('schnell-namen').fill(Array.from({ length: 10 }, (_, i) => `Person ${i + 1}`).join('\n'));
  await page.getByTestId('schnell-los').click();
  // „Tische“ steht nicht mehr im Menü
  await expect(page.getByRole('navigation', { name: 'Bereiche' }).getByRole('link', { name: 'Tische', exact: true })).toHaveCount(0);
  await reiterOeffnen(page, 'Leitstand');
  const ls = page.getByTestId('leitstand');
  // drei Tische
  await page.getByTestId('ls-zahnrad').click();
  while (Number(await page.getByTestId('ls-tischanzahl').textContent()) < 3) await page.getByTestId('ls-tische-mehr').click();
  await page.getByTestId('ls-menue').getByRole('button', { name: 'Fertig' }).click();

  // ⓘ neben „Spielerliste“ (im gemeinsamen Rahmen) und neben der Beleg-Automatik öffnen eine sichtbare Blase
  for (const ort of ['.knopf-gruppe', '.auto']) {
    await ls.locator(`${ort} .knopf-hilfe`).click();
    const sichtbar = await ls.locator(`${ort} .blase`).evaluate((b) => {
      const r = b.getBoundingClientRect();
      const p = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(20, r.height / 2));
      return r.height > 40 && (p === b || b.contains(p));
    });
    expect(sichtbar, `Hilfe ${ort} sichtbar`).toBe(true);
    await page.mouse.click(2, 300);
  }

  // Nur eine Konkurrenz: keine Konkurrenzwahl und keine Konkurrenz-Anzeige am Tisch
  const t1 = ls.getByTestId('ls-tisch-1');
  await ls.getByTestId('ls-spiel').first().getByTestId('ls-auf-tisch').selectOption({ label: 'Tisch 1' });
  await expect(t1).toHaveClass(/\bauf\b/);
  await expect(ls.locator('.koerper .kwahl')).toHaveCount(0);
  await expect(ls.getByTestId('ls-tisch-ort-1')).toHaveCount(0);

  // Tischmenü: Spiel verlegen
  await t1.getByTestId('ls-tisch-menue-1').click();
  const menue = page.getByTestId('ls-tisch-funktionen');
  await expect(menue).toBeVisible();
  await expect(menue.getByTestId('ls-menue-ergebnis')).toBeVisible();
  await menue.getByTestId('ls-menue-verlegen').selectOption({ label: 'Tisch 3' });
  await expect(menue).toHaveCount(0);
  await expect(ls.getByTestId('ls-tisch-3')).toHaveClass(/\bauf\b/);
  await expect(t1).toHaveClass(/\bfrei\b/);
  await expect(ls.getByTestId('ls-meldung')).toContainText('an Tisch 3 verlegt');

  // Tischmenü: freien Tisch sperren und wieder freigeben
  const t2 = ls.getByTestId('ls-tisch-2');
  await t2.getByTestId('ls-tisch-menue-2').click();
  await menue.getByTestId('ls-menue-sperren').click();
  await expect(t2).toHaveClass(/\bgesperrt\b/);
  await t2.getByTestId('ls-tisch-menue-2').click();
  await menue.getByTestId('ls-menue-freigeben').click();
  await expect(t2).toHaveClass(/\bfrei\b/);

  // Beleg-Automatik: Rückfrage; „Nein“ = an, aber an keinem Tisch – Haken erscheinen ohne Häkchen
  await page.getByTestId('ls-automatik').click();
  const frage = page.getByTestId('ls-auto-frage');
  await expect(frage).toBeVisible();
  await bild(page, 'p0812-automatik-frage');
  await frage.getByTestId('ls-auto-einzeln').click();
  await expect(page.getByTestId('ls-automatik')).toHaveAttribute('aria-pressed', 'true');
  const haken = ls.locator('.tisch-auto input');
  expect(await haken.count()).toBeGreaterThan(0);
  for (const h of await haken.all()) await expect(h).not.toBeChecked();
  await page.waitForTimeout(1500);
  await expect(t1).toHaveClass(/\bfrei\b/);
  // Abbrechen lässt die Automatik aus
  await page.getByTestId('ls-automatik').click();
  await expect(page.getByTestId('ls-automatik')).toHaveAttribute('aria-pressed', 'false');
  await page.getByTestId('ls-automatik').click();
  await page.getByTestId('ls-auto-frage').getByRole('button', { name: 'Abbrechen' }).click();
  await expect(page.getByTestId('ls-automatik')).toHaveAttribute('aria-pressed', 'false');

  // Zahnrad: Geräteeinstellungen wie früher unter „Tische“
  await page.getByTestId('ls-zahnrad').click();
  const zr = page.getByTestId('ls-menue');
  await expect(zr.getByTestId('ls-ansage')).toBeVisible();
  await expect(zr.getByTestId('ls-schiri-verlierer')).toBeVisible();
  await zr.getByTestId('ls-schiri-fragen').check();
  await bild(page, 'p0812-zahnrad');
  await zr.getByRole('button', { name: 'Fertig' }).click();
  // Schiedsrichter-Abfrage beim Aufruf von Hand
  await ls.getByTestId('ls-spiel').first().getByTestId('ls-auf-tisch').selectOption({ label: 'Tisch 1' });
  const schiri = page.getByTestId('ls-schiri-auswahl');
  await expect(schiri).toBeVisible();
  await schiri.getByRole('button', { name: 'Aufrufen' }).click();
  await expect(t1).toHaveClass(/\bauf\b/);

  // Zeitplan im Leitstand
  await expect(ls.getByTestId('zeitplan')).toBeVisible();

  // Pausenbereich: drei Werte mit Hilfe
  if (!(await ls.getByTestId('ls-spielerliste').isVisible())) await ls.getByTestId('ls-liste-umschalten').click();
  await ls.getByTestId('ls-pausen-einstellungen-kopf').click();
  await expect(ls.getByTestId('ls-mindestpause')).toContainText('Mindestpause zwischen Spielen');
  await expect(ls.getByTestId('ls-pause-kontingent-wahl')).toHaveValue('45');
  await expect(ls.getByTestId('ls-pause-sperre-wahl')).toHaveValue('30');
  await ls.getByTestId('ls-pause-kontingent-wahl').selectOption('60');
  await expect(ls.getByTestId('ls-meldung')).toContainText('Pausenkontingent je Tag: 60 Minuten');
  await ls.getByTestId('ls-pause-kontingent').getByRole('button', { name: /Hilfe/ }).first().click();
  await expect(page.getByText(/Wartezeiten zwischen den Spielen zählen nicht dazu/).first()).toBeVisible();
  await page.keyboard.press('Escape');

  await ohneQuerscrollen(page);
  await bild(page, 'p0812-leitstand');
  expect(fehler).toEqual([]);
});
