import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { reiterOeffnen } from './hilfen';

/**
 * Wünsche 08.12.2026 09:48 (zu PR #38): Pauseneinstellungen einklappbar, Mindestpause-ⓘ ohne „Tische“, „Tag beenden“
 * nur bei mehrtägigen Turnieren, Beleg-Automatik startet sofort (alle Tische bzw. beim Haken), „Antippen“ als Standard
 * im Leitstand, Ergebnis-Kacheln mit fester Spaltenaufteilung. Handy, Tablet, PC.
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

async function schnell(page: Page, n: number) {
  await page.route(/api\/index\.php/, (r) => r.abort());
  await page.goto('./#/schnell');
  await page.getByTestId('schnell-namen').fill(Array.from({ length: n }, (_, i) => `Person ${i + 1}`).join('\n'));
  await page.getByTestId('schnell-los').click();
  await reiterOeffnen(page, 'Leitstand');
  return page.getByTestId('leitstand');
}

async function tischeAuf(page: Page, n: number) {
  await page.getByTestId('ls-zahnrad').click();
  while (Number(await page.getByTestId('ls-tischanzahl').textContent()) < n) await page.getByTestId('ls-tische-mehr').click();
  await page.getByTestId('ls-menue').getByRole('button', { name: 'Fertig' }).click();
}

const mitte = async (l: Locator) => {
  const b = (await l.boundingBox())!;
  return b.y + b.height / 2;
};

test('Pauseneinstellungen einklappbar, Mindestpause-Hilfe, kein „Tag beenden“ bei eintägigen Turnieren', async ({ page }) => {
  const fehler: string[] = [];
  page.on('pageerror', (e) => fehler.push(e.message));
  const ls = await schnell(page, 6);
  if (!(await ls.getByTestId('ls-spielerliste').isVisible())) await ls.getByTestId('ls-liste-umschalten').click();
  const einst = ls.getByTestId('ls-pausen-einstellungen');
  const kopf = ls.getByTestId('ls-pausen-einstellungen-kopf');
  // eingeklappt: nur der Begriff
  await expect(kopf).toHaveText('Einstellungen Pausenzeiten');
  await expect(ls.getByTestId('ls-mindestpause-wahl')).toBeHidden();
  await expect(ls.getByTestId('ls-pause-kontingent-wahl')).toBeHidden();
  await expect(ls.getByTestId('ls-pause-sperre-wahl')).toBeHidden();
  expect((await kopf.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await bild(page, 'p0812b-pausen-zu');
  await kopf.click();
  await expect(ls.getByTestId('ls-mindestpause-wahl')).toBeVisible();
  await expect(ls.getByTestId('ls-pause-kontingent-wahl')).toBeVisible();
  await expect(ls.getByTestId('ls-pause-sperre-wahl')).toBeVisible();
  // Hilfe zur Mindestpause erwähnt „Tische“ nicht mehr
  await ls.getByTestId('ls-mindestpause').getByRole('button', { name: /Hilfe/ }).first().click();
  const blase = page.getByText(/Wer gerade ein Spiel beendet hat/).first();
  await expect(blase).toBeVisible();
  await expect(blase).not.toContainText('Tische');
  await page.keyboard.press('Escape');
  await bild(page, 'p0812b-pausen-auf');
  // Aufklappen bleibt nach dem Neuladen erhalten (je Gerät)
  await page.reload();
  const ls2 = page.getByTestId('leitstand');
  if (!(await ls2.getByTestId('ls-spielerliste').isVisible())) await ls2.getByTestId('ls-liste-umschalten').click();
  await expect(page.getByTestId('leitstand').getByTestId('ls-pausen-einstellungen')).toHaveAttribute('open', '');
  await page.getByTestId('leitstand').getByTestId('ls-pausen-einstellungen-kopf').click();
  await expect(einst).not.toHaveAttribute('open', '');

  // Eintägiges Turnier: kein „Tag beenden“
  await expect(page.getByTestId('leitstand').getByRole('button', { name: /Tag beenden/ })).toHaveCount(0);
  await ohneQuerscrollen(page);
  expect(fehler).toEqual([]);
});

test('Ergebnisse: „Antippen“ als Standard im Leitstand, Kacheln gleich aufgebaut bei 2 und 3 Sätzen', async ({ page }) => {
  const fehler: string[] = [];
  page.on('pageerror', (e) => fehler.push(e.message));
  const ls = await schnell(page, 4);
  await tischeAuf(page, 2);

  // zwei Spiele an Tisch 1 und 2, starten, beenden
  for (const nr of [1, 2]) {
    await ls.getByTestId('ls-spiel').first().getByTestId('ls-auf-tisch').selectOption({ label: `Tisch ${nr}` });
    await ls.getByTestId(`ls-start-${nr}`).click();
    await ls.getByTestId(`ls-ende-${nr}`).click();
  }
  await ls.getByTestId('ls-tab-ergebnisse').click();
  await expect(ls.getByTestId('ls-fehlt')).toHaveCount(2);

  // 1. Spiel 2:0, 2. Spiel 2:1 – per Antippen
  const plan: number[][] = [[0, 0], [1, 0, 0]];
  for (const saetze of plan) {
    await ls.getByTestId('ls-fehlt').first().getByRole('button', { name: 'Ergebnis eintragen' }).click();
    const d = page.getByRole('dialog');
    // „Antippen“ ist gewählt → der Knopf bietet „Tastatur“ an
    await expect(d.getByTestId('eingabe-methode')).toHaveText('Tastatur');
    for (const [i, seite] of saetze.entries()) {
      const s = d.getByTestId(`satz-${i + 1}`);
      await s.getByRole('radio').nth(seite).click();
      await s.getByRole('group').getByRole('button', { name: /: 8$/ }).click();
    }
    await d.getByRole('button', { name: 'Ergebnis speichern' }).click();
    await expect(d).toHaveCount(0);
  }
  const kacheln = ls.getByTestId('ls-beendet');
  await expect(kacheln).toHaveCount(2);
  await expect(ls.getByTestId('ls-erg-stand').filter({ hasText: /^(2:0|0:2)$/ })).toHaveCount(1);
  await expect(ls.getByTestId('ls-erg-stand').filter({ hasText: /^(2:1|1:2)$/ })).toHaveCount(1);
  await expect(ls.getByTestId('ls-erg-punkte').filter({ hasText: /^\d+:\d+, \d+:\d+, \d+:\d+$/ })).toHaveCount(1);
  await expect(ls.getByTestId('ls-erg-punkte').filter({ hasText: /^\d+:\d+, \d+:\d+$/ })).toHaveCount(1);

  // gleiche Höhe, gleiche Schriftgröße, Sätze/Punkte/Knopf in einer Reihe
  const hoehen: number[] = [];
  const groessen: string[] = [];
  for (const k of await kacheln.all()) {
    hoehen.push((await k.boundingBox())!.height);
    const stand = k.getByTestId('ls-erg-stand');
    const punkte = k.getByTestId('ls-erg-punkte');
    const knopf = k.getByRole('button', { name: 'Ergebnis ändern' });
    groessen.push(await stand.evaluate((e) => getComputedStyle(e).fontSize));
    const ms = await mitte(stand);
    expect(Math.abs((await mitte(punkte)) - ms), 'Punkte in der Reihe der Sätze').toBeLessThan(14);
    // Satzpunkte einzeilig (kein Umbruch je nach Satzzahl)
    expect((await punkte.boundingBox())!.height).toBeLessThan(30);
    // breite Spalte: Knopf in derselben Reihe; schmale Spalte: Knopf oben neben dem Spiel
    const breit = await k.evaluate((e) => e.getBoundingClientRect().width > 36 * 16);
    if (breit) expect(Math.abs((await mitte(knopf)) - ms), 'Knopf in der Reihe der Sätze').toBeLessThan(14);
    else expect((await knopf.boundingBox())!.y).toBeLessThan((await stand.boundingBox())!.y);
    expect((await knopf.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const fp = await punkte.evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    expect(fp).toBeLessThan(parseFloat(groessen.at(-1)!));
  }
  expect(Math.abs(hoehen[0]! - hoehen[1]!), 'Kacheln gleich hoch').toBeLessThan(3);
  // Spaltenaufteilung unabhängig von der Satzzahl
  const spalten = await kacheln.evaluateAll((ks) => ks.map((k) => getComputedStyle(k).gridTemplateColumns));
  expect(spalten[0]).toBe(spalten[1]);
  expect(groessen[0]).toBe(groessen[1]);
  await ohneQuerscrollen(page);
  await bild(page, 'p0812b-ergebnisse');
  // Großer PC-Bildschirm: breite Spalte → alles in einer Reihe
  if ((page.viewportSize()?.width ?? 0) >= 1100) {
    await page.setViewportSize({ width: 1920, height: 1080 });
    const k = kacheln.first();
    const kb = await k.evaluate((e) => e.getBoundingClientRect().width);
    expect(kb).toBeGreaterThan(36 * 16);
    const ms = await mitte(k.getByTestId('ls-erg-stand'));
    expect(Math.abs((await mitte(k.getByRole('button', { name: 'Ergebnis ändern' }))) - ms)).toBeLessThan(14);
    expect(Math.abs((await mitte(k.getByTestId('ls-erg-punkte'))) - ms)).toBeLessThan(14);
    await bild(page, 'p0812b-ergebnisse-breit');
    await page.setViewportSize({ width: 1280, height: 860 });
  }

  // Umschalten auf Tastatur wird im Leitstand gemerkt
  await kacheln.first().getByRole('button', { name: 'Ergebnis ändern' }).click();
  const d = page.getByRole('dialog');
  await d.getByRole('button', { name: 'Ergebnis ändern' }).click();
  await d.getByTestId('eingabe-methode').click();
  await expect(d.getByTestId('eingabe-methode')).toHaveText('Antippen');
  await d.getByRole('button', { name: 'Schließen' }).first().click();
  await kacheln.first().getByRole('button', { name: 'Ergebnis ändern' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Ergebnis ändern' }).click();
  await expect(page.getByRole('dialog').getByTestId('eingabe-methode')).toHaveText('Antippen');
  expect(fehler).toEqual([]);
});

test('Beleg-Automatik startet sofort und fragt bei nicht eingecheckten Spielern nach', async ({ page }) => {
  const fehler: string[] = [];
  page.on('pageerror', (e) => fehler.push(e.message));
  page.on('dialog', (d) => void d.accept());
  let ls = await schnell(page, 8);
  await tischeAuf(page, 3);

  // Niemand eingecheckt: Haken an Tisch 1 → sofort eine Rückfrage, Tisch bleibt frei
  await page.getByTestId('ls-automatik').click();
  await page.getByTestId('ls-auto-frage').getByTestId('ls-auto-einzeln').click();
  await ls.getByTestId('ls-auto-tisch-1').check();
  const frage = page.getByTestId('auto-rueckfrage');
  await expect(frage).toHaveCount(1, { timeout: 5_000 });
  await expect(frage).toContainText('an Tisch 1 aufrufen?');
  await expect(frage).toContainText('Noch nicht eingecheckt: Person');
  expect((await frage.getByTestId('auto-rueckfrage-ja').boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expect(ls.getByTestId('ls-tisch-1')).toHaveClass(/\bfrei\b/);
  await ohneQuerscrollen(page);
  await bild(page, 'p0812b-automatik-rueckfrage');
  // Ablehnen: dieses Spiel wird zurückgestellt, für Tisch 1 kommt die Rückfrage zum nächsten Spiel
  const erstes = await frage.locator('strong').textContent();
  await frage.getByTestId('auto-rueckfrage-nein').click();
  await expect(frage).toHaveCount(1, { timeout: 5_000 });
  await expect(frage.locator('strong')).not.toHaveText(erstes!);
  // Aufrufen: Spiel steht an Tisch 1
  await frage.getByTestId('auto-rueckfrage-ja').click();
  await expect(ls.getByTestId('ls-tisch-1')).toHaveClass(/\bauf\b/, { timeout: 5_000 });
  await expect(page.getByTestId('auto-rueckfrage')).toHaveCount(0);

  // Die Rückfrage erscheint auch in anderen Reitern (Automatik läuft reiterunabhängig)
  await ls.getByTestId('ls-auto-tisch-2').check();
  await expect(page.getByTestId('auto-rueckfrage')).toHaveCount(1, { timeout: 5_000 });
  await reiterOeffnen(page, 'Spiele');
  await expect(page.getByTestId('auto-rueckfrage')).toHaveCount(1);
  await page.getByTestId('auto-rueckfrage').getByTestId('auto-rueckfrage-nein').click();

  // Alle eingecheckt: Haken setzen ruft ohne Rückfrage sofort auf
  await reiterOeffnen(page, /Check-in|Kasse/);
  const liste = page.getByTestId('kasse-liste');
  for (const b of await liste.getByTestId('checkin').all()) if (!/Da/.test((await b.textContent()) ?? '')) await b.click();
  await expect(liste.getByTestId('checkin').filter({ hasText: 'Da' })).toHaveCount(8);
  await reiterOeffnen(page, 'Leitstand');
  ls = page.getByTestId('leitstand');
  await expect(ls.getByTestId('ls-tisch-2')).toHaveClass(/\bauf\b/, { timeout: 5_000 });
  await expect(page.getByTestId('auto-rueckfrage')).toHaveCount(0);

  // Aus und wieder an mit „alle Tische“ → Tisch 3 sofort belegt
  await page.getByTestId('ls-automatik').click();
  if (await ls.getByTestId('auto-zurueck').isVisible()) await ls.getByTestId('auto-zurueck').getByRole('button').last().click();
  await page.getByTestId('ls-automatik').click();
  await page.getByTestId('ls-auto-frage').getByTestId('ls-auto-alle').click();
  await expect(ls.getByTestId('ls-tisch-3')).toHaveClass(/\bauf\b/, { timeout: 5_000 });
  await ohneQuerscrollen(page);
  await bild(page, 'p0812b-automatik');
  expect(fehler).toEqual([]);
});
