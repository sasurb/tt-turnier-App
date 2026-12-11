import { expect, test, type Page } from '@playwright/test';
import { reiterOeffnen } from './hilfen';
import { mkdirSync } from 'node:fs';

/**
 * Leitstand-Ansicht (Wunsch 07.12.2026): Hinweise der Spielerliste als Einzeiler über kleineren Knöpfen, Tischkacheln mit
 * Konkurrenz über dem Status und „läuft seit …“ in einer Zeile, Beleg-Automatik nur bei „An“, Spielerliste-Knopf neben dem
 * Turniernamen, Postfach und Verbindung im App-Balken, offene Spiele zweispaltig bei viel Platz, Tooltip bei „Planen“.
 * Einzelgerät-Betrieb (ohne Server), auf Handy, Tablet und PC.
 */

async function bild(page: Page, name: string) {
  const ordner = `bilder/${test.info().project.name}`;
  mkdirSync(ordner, { recursive: true });
  await page.screenshot({ path: `${ordner}/${name}.png`, fullPage: true });
}

async function schnellesTurnier(page: Page) {
  await page.route(/api\/index\.php/, (r) => r.abort());
  await page.goto('./#/schnell');
  await page.getByTestId('schnell-namen').fill(Array.from({ length: 12 }, (_, i) => `Person ${i + 1}`).join('\n'));
  await page.getByTestId('schnell-los').click();
  await reiterOeffnen(page, 'Leitstand');
}

test('Leitstand-Ansicht: Kopfzeile, Beleg-Automatik, Tischkachel, Spielerliste und zwei Spalten', async ({ page }) => {
  const fehler: string[] = [];
  page.on('pageerror', (e) => fehler.push(e.message));
  const breit = (page.viewportSize()?.width ?? 0) >= 1100;
  const schmal = (page.viewportSize()?.width ?? 0) <= 600;
  if (breit) await page.setViewportSize({ width: 1600, height: 1000 });
  await schnellesTurnier(page);
  const ls = page.getByTestId('leitstand');

  // --- Kopf: Spielerliste-Knopf direkt rechts neben dem Turniernamen, Postfach/Verbindung im App-Balken ---
  const ablage = page.getByTestId('kopf-ablage');
  await expect(ablage).toBeVisible();
  await expect(ablage).toContainText('Nur dieses Gerät');
  expect(await ablage.evaluate((el) => !!el.closest('header'))).toBe(true);
  await expect(ls.locator('.kopf .status')).toHaveCount(0);
  if (breit) {
    await expect(page.getByTestId('turniername-oben').locator('h1')).toBeVisible();
    await expect(ls.locator('h1')).toHaveCount(0);
  } else {
    await expect(ls.locator('.kopf h1')).toBeVisible();
  }
  const kopf = await page.evaluate((pc) => {
    const marke = document.querySelector('header .marke-app')!.getBoundingClientRect();
    const abl = document.querySelector('[data-testid=kopf-ablage]')!.getBoundingClientRect();
    const name = document.querySelector(pc ? '[data-testid=turniername-oben] h1' : '[data-testid=leitstand] h1')!.getBoundingClientRect();
    const titel = document.querySelector('[data-testid=leitstand] .ls-titel')!.getBoundingClientRect();
    const knopf = document.querySelector('[data-testid=ls-liste-umschalten]')!.getBoundingClientRect();
    const bezug = pc ? titel : name;
    return {
      ablageRechtsVonMarke: abl.left >= marke.right - 1,
      ablageOben: abl.bottom <= marke.bottom + 20,
      ablageUnterMarke: abl.top >= marke.bottom - 1,
      knopfRichtigPlatziert: pc
        ? knopf.left >= titel.left - 1 && knopf.right <= titel.right + 1
        : knopf.left >= name.right - 1,
      knopfGleicheZeile: Math.abs((knopf.top + knopf.bottom) / 2 - (bezug.top + bezug.bottom) / 2) < 30,
    };
  }, breit);
  if (schmal) {
    expect(kopf.ablageUnterMarke).toBe(true);
  } else {
    expect(kopf.ablageRechtsVonMarke).toBe(true);
    expect(kopf.ablageOben).toBe(true);
  }
  // Am PC steht der Name in der App-Leiste; der Knopf bleibt im Leitstand-Titelbereich in derselben Zeile.
  // Auf kleineren Displays darf er wie bisher unter den dortigen Turniernamen umbrechen.
  if (breit) expect({ rechts: kopf.knopfRichtigPlatziert, zeile: kopf.knopfGleicheZeile }).toEqual({ rechts: true, zeile: true });

  // --- Tischkachel: Konkurrenz direkt über dem Status, Band nicht höher, „läuft seit“ in einer Zeile ---
  const sp = ls.getByTestId('ls-spiel').first();
  await sp.getByTestId('ls-auf-tisch').selectOption({ label: 'Tisch 1' });
  const t1 = ls.getByTestId('ls-tisch-1');
  await t1.getByTestId('ls-start-1').click();
  await expect(t1).toHaveClass(/\blauf\b/);
  const kachel = await t1.evaluate((el) => {
    const band = el.querySelector('.band')!.getBoundingClientRect();
    // Ab 08.12.2026: oben im Band die am Tisch gespielte Konkurrenz (entfällt bei nur einer), die Wahl der bevorzugten Konkurrenz unten
    const kwEl = el.querySelector('.band .kkurz');
    const kw = kwEl ? kwEl.getBoundingClientRect() : null;
    const wahl = el.querySelector('.koerper .kwahl');
    const st = el.querySelector('.band .status')!.getBoundingClientRect();
    const beginn = el.querySelector('.zeit .beginn') as HTMLElement;
    const ende = el.querySelector('.zeit .ende') as HTMLElement | null;
    const b = beginn.getBoundingClientRect();
    return {
      bandHoehe: Math.round(band.height),
      konkurrenzUeberStatus: kw ? kw.bottom <= st.top + 1 && kw.left >= band.left : true,
      beideImBand: st.bottom <= band.bottom + 1 && (kw ? kw.top >= band.top - 1 : true),
      wahlUnterBand: wahl ? wahl.getBoundingClientRect().top >= band.bottom - 1 : true,
      beginnEinzeilig: b.height <= parseFloat(getComputedStyle(beginn).lineHeight) * 1.2,
      beginnVollstaendig: beginn.scrollWidth <= beginn.clientWidth + 1,
      endeDarunter: ende ? ende.getBoundingClientRect().top >= b.bottom - 1 : true,
    };
  });
  expect(kachel.bandHoehe, 'Band nicht höher als bisher (44 px)').toBeLessThanOrEqual(46);
  expect(kachel).toMatchObject({ konkurrenzUeberStatus: true, beideImBand: true, wahlUnterBand: true, beginnEinzeilig: true, beginnVollstaendig: true, endeDarunter: true });

  // --- Beleg-Automatik: ohne „An“ keine Haken an den Tischen, mit „An“ ein kleiner Haken je Tisch ---
  // (Tisch 1 läuft schon; so ruft die Automatik beim Einschalten nichts auf und der Test bleibt gleich)
  const auto = page.getByTestId('ls-automatik');
  await expect(auto).toContainText('Beleg-Automatik');
  await expect(ls.locator('.tisch-auto')).toHaveCount(0);
  const hoeheOhne = (await t1.boundingBox())!.height;
  await auto.click();
  await page.getByTestId('ls-auto-alle').click();
  await expect(auto).toHaveAttribute('aria-pressed', 'true');
  const haken = ls.locator('.tisch-auto');
  expect(await haken.count()).toBeGreaterThanOrEqual(1);
  await expect(haken.first()).toContainText('Beleg-Automatik');
  const hakenMasse = await haken.first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    const box = el.querySelector('input')!.getBoundingClientRect();
    return { hoehe: Math.round(r.height), checkbox: Math.round(box.width), breiteOk: el.scrollWidth <= el.clientWidth + 1 };
  });
  expect(hakenMasse.hoehe).toBeLessThanOrEqual(34);
  expect(hakenMasse.checkbox).toBeLessThanOrEqual(18);
  expect(hakenMasse.breiteOk).toBe(true);
  expect((await t1.boundingBox())!.height, 'Haken brauchen nur bei „An“ Platz').toBeGreaterThan(hoeheOhne);
  await bild(page, '76a-leitstand-beleg-automatik-an');
  await auto.click();
  await expect(auto).toHaveAttribute('aria-pressed', 'false');
  await expect(ls.locator('.tisch-auto')).toHaveCount(0);
  expect(Math.abs((await t1.boundingBox())!.height - hoeheOhne)).toBeLessThanOrEqual(1);

  // --- Spielerliste: Hinweis als Einzeiler in kleiner Schrift über den (kleineren) Knöpfen ---
  const liste = ls.getByTestId('ls-spielerliste');
  if (await ls.getByTestId('ls-liste-umschalten').getAttribute('aria-expanded') === 'false') await ls.getByTestId('ls-liste-umschalten').click();
  const spielt = liste.locator('.sp').filter({ hasText: 'Spielt an Tisch 1' }).first();
  await expect(spielt).toBeVisible();
  const eintrag = await spielt.evaluate((el) => {
    const chip = el.querySelector('.sp-hinweis .chip') as HTMLElement;
    const c = chip.getBoundingClientRect();
    const knoepfe = el.querySelector('.sp-knoepfe')!.getBoundingClientRect();
    const knopf = el.querySelector('.sp-knoepfe button')!.getBoundingClientRect();
    return {
      einzeilig: c.height <= parseFloat(getComputedStyle(chip).lineHeight) + 8,
      schrift: Math.round((parseFloat(getComputedStyle(chip).fontSize) / parseFloat(getComputedStyle(document.documentElement).fontSize)) * 100) / 100,
      ueberKnoepfen: c.bottom <= knoepfe.top + 1,
      knopfHoehe: Math.round(knopf.height),
      kopfSichtbar: chip.scrollWidth <= chip.clientWidth + 1,
    };
  });
  expect(eintrag.einzeilig).toBe(true);
  expect(eintrag.schrift, 'Schriftgröße wie bisher (0,76 rem)').toBe(0.76);
  expect(eintrag.ueberKnoepfen).toBe(true);
  expect(eintrag.knopfHoehe).toBeLessThanOrEqual(38);
  expect(eintrag.knopfHoehe).toBeGreaterThanOrEqual(36);
  expect(eintrag.kopfSichtbar).toBe(true);

  // --- Offene Spiele: Tooltip bei „Planen“ und zwei Spalten bei viel Platz ---
  const planen = ls.getByTestId('ls-planen').first();
  await expect(planen).toHaveAttribute('title', /Tisch und\/oder früheste Uhrzeit/);
  if (breit) {
    const spalten = await ls.locator('.spalte').first().locator('ul').first().evaluate((ul) => ({
      spalten: getComputedStyle(ul).gridTemplateColumns.split(' ').length,
      breite: Math.round(ul.getBoundingClientRect().width),
    }));
    expect(spalten.spalten, `zwei Spalten bei ${spalten.breite} px`).toBeGreaterThanOrEqual(2);
    // nichts abgeschnitten: Auswahl und Planen liegen innerhalb ihrer Karte
    const karten = await ls.locator('.spiel').evaluateAll((els) =>
      els.slice(0, 6).map((k) => {
        const r = k.getBoundingClientRect();
        return [...k.querySelectorAll('select, button')].every((e) => {
          const b = e.getBoundingClientRect();
          return b.left >= r.left - 1 && b.right <= r.right + 1;
        });
      }),
    );
    expect(karten.every(Boolean)).toBe(true);
    const hinweise = await ls.locator('.spiel .marke').evaluateAll((els) => els.every((e) => e.scrollWidth <= e.clientWidth + 1));
    expect(hinweise, 'Hinweise („Ohne Check-in …“) nicht abgeschnitten').toBe(true);
  }
  const ueberlauf = await page.evaluate(() => {
    const el = document.scrollingElement!;
    return el.scrollWidth - el.clientWidth;
  });
  expect(ueberlauf, 'waagerechter Scrollbalken').toBeLessThanOrEqual(1);
  await bild(page, '76-leitstand-ansicht');
  expect(fehler, 'Fehler auf der Seite').toEqual([]);
});
