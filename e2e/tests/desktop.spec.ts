import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { ADMIN } from './einrichten';
import { angabenSetzen, reiterOeffnen } from './hilfen';

/**
 * 0.20 PC-Ansicht und farbige Bedienung: Seitenleiste mit Bereichsfarben (einklappbar), Inhalte am PC
 * nebeneinander, Schnellzugriff in der Kopfzeile, farbige Knöpfe nach Bedeutung.
 * Auf Handy und Tablet bleibt die Reiterleiste oben. Online-Turnier mit dem Administrator-Konto.
 */

async function bild(page: Page, name: string) {
  const ordner = `bilder/${test.info().project.name}`;
  mkdirSync(ordner, { recursive: true });
  await page.screenshot({ path: `${ordner}/pc-${name}.png`, fullPage: true });
}

/** Kein waagerechter Scrollbalken, alle sichtbaren Bedienelemente mindestens 44 px hoch */
async function layoutPruefen(page: Page, bereich: Locator) {
  const breit = await page.evaluate(() => {
    const el = document.scrollingElement!;
    return el.scrollWidth - el.clientWidth;
  });
  expect(breit, 'waagerechter Scrollbalken').toBeLessThanOrEqual(1);
  const zuKlein = await bereich.locator('button:visible:not(.knopf-hilfe), select:visible, a.knopf:visible, nav a:visible, input:not([type=checkbox]):not([type=radio]):visible').evaluateAll((els) =>
    els
      .filter((e) => {
        const r = e.getBoundingClientRect();
        // Leitstand: Beleg-Automatik (Rahmen 44 px), kleine Knöpfe der Spielerliste und Konkurrenzfeld am Tisch (Wunsch 07.12.2026)
        if ((e as HTMLElement).closest('.auto, .sp-knoepfe, .kwahl')) return false;
        return r.height > 0 && r.width > 0 && r.height < 44;
      })
      .map((e) => `${e.tagName} ${(e.textContent ?? '').trim().slice(0, 30)} ${Math.round(e.getBoundingClientRect().height)}px`),
  );
  expect(zuKlein, 'Touch-Ziele unter 44 px').toEqual([]);
}

const istPc = (page: Page) => page.evaluate(() => matchMedia('(min-width: 1100px)').matches);

test('PC-Ansicht: Seitenleiste, Raster je Bereich, farbige Knöpfe', async ({ page }, info) => {
  const geraet = info.project.name;
  await page.goto('./#/anmelden');
  await page.getByLabel('E-Mail').fill(ADMIN.email);
  await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.passwort);
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.getByTestId('neues-turnier')).toBeVisible();
  const pc = await istPc(page);

  // Schnellzugriff in der Kopfzeile nur am PC
  const schnell = page.getByRole('navigation', { name: 'Schnellzugriff' });
  if (pc) {
    await expect(schnell.getByRole('link', { name: 'Meine Turniere' })).toBeVisible();
  } else {
    await expect(schnell).toBeHidden();
  }
  await layoutPruefen(page, page.locator('body'));
  await bild(page, 'start');

  // „Neues Turnier“ ist grün (anlegen), Hauptknöpfe blau
  await expect(page.getByTestId('neues-turnier')).toHaveClass(/\bok\b/);
  await page.getByTestId('neues-turnier').click();
  await page.getByLabel('Name des Turniers').fill(`PC-Pokal ${geraet}`);
  await page.getByRole('button', { name: 'Turnier anlegen' }).click();
  await expect(page.getByText('Verbunden')).toBeVisible();

  await angabenSetzen(page, { tische: '4' });
  await page.getByRole('button', { name: '+ Neuer Teilnehmer' }).click();
  const namen: [string, string, string][] = [
    ['Arne', 'Asmussen', 'TTC Husum'],
    ['Bernd', 'Brandt', 'TSV Flensburg'],
    ['Carl', 'Clausen', 'TTC Husum'],
    ['Dirk', 'Dahl', 'SV Schleswig'],
    ['Eva', 'Ehlers', 'TSV Flensburg'],
    ['Frida', 'Friis', 'SV Schleswig'],
    ['Gesa', 'Groth', 'TTC Husum'],
    ['Hans', 'Hansen', 'TSV Flensburg'],
  ];
  for (const [v, n, ve] of namen) {
    await page.getByLabel('Vorname').fill(v);
    await page.getByLabel('Nachname').fill(n);
    await page.getByLabel('Verein', { exact: true }).fill(ve);
    await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
    await expect(page.getByText(`${v} ${n} ✓`)).toBeVisible();
  }
  // Speichern-Knopf des Formulars ist grün
  await expect(page.getByRole('button', { name: 'Hinzufügen', exact: true })).toHaveClass(/\bok\b/);

  await reiterOeffnen(page, 'Konkurrenzen');
  await page.getByLabel('Name', { exact: true }).fill('Offene Klasse');
  await page.getByLabel(/Gruppen, dann K\.-o\./).first().check();
  const anlegen = page.getByRole('button', { name: 'Konkurrenz anlegen' });
  await expect(anlegen).toHaveClass(/\bok\b/);
  await anlegen.click();
  const konk = page.getByTestId('konkurrenz').filter({ hasText: 'Offene Klasse' });
  await konk.getByRole('button', { name: /Angezeigte melden/ }).click();
  await expect(konk.getByRole('heading', { name: /Meldungen \(8\)/ })).toBeVisible();
  await expect(konk.getByRole('checkbox', { checked: true })).toHaveCount(8);
  await konk.getByRole('button', { name: 'Auslosen' }).click();
  page.once('dialog', (d) => void d.accept());
  await konk.getByTestId('starten').click();
  await expect(konk.getByText('Gruppenphase')).toBeVisible();

  const raster = page.getByTestId('turnier-raster');
  const nav = page.getByRole('navigation', { name: 'Bereiche' });
  const haupt = raster.locator('.hauptteil');

  // Seitenleiste am PC links neben dem Inhalt, sonst oben darüber (oben gemessen, die Leiste klebt beim Rollen)
  await page.evaluate(() => scrollTo(0, 0));
  const n = (await nav.boundingBox())!;
  const h = (await haupt.boundingBox())!;
  if (pc) {
    expect(n.x + n.width, 'Leiste links vom Inhalt').toBeLessThanOrEqual(h.x + 1);
    expect(n.width).toBeLessThan(300);
    expect(h.width, 'Inhalt nutzt die Breite').toBeGreaterThan(800);
  } else {
    expect(n.y + n.height, 'Reiter über dem Inhalt').toBeLessThanOrEqual(h.y + 1);
  }

  // Ab 08.12.2026: „Tische“ steht für die Leitung nicht mehr im Menü (alle Funktionen im Leitstand)
  await expect(nav.getByRole('link', { name: 'Tische', exact: true })).toHaveCount(0);
  for (const r of ['Leitstand', 'Spiele', 'Tabellen', 'Teilnehmer', 'Check-in', 'Konkurrenzen', 'Zugänge', 'Drucken', 'Spielerpool', 'Einstellungen']) {
    await reiterOeffnen(page, r);
    // Aktiver Reiter trägt seine Bereichsfarbe, die Karten darunter auch
    const aktiv = nav.getByRole('link', { name: r, exact: true });
    const farbe = await aktiv.evaluate((e) => getComputedStyle(e).backgroundColor);
    expect(farbe, `${r}: farbig`).not.toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
    await layoutPruefen(page, raster);
    await bild(page, r.replace(/[^A-Za-zÄÖÜäöü]+/g, '-').toLowerCase());
  }

  // Spiele am PC nebeneinander
  await reiterOeffnen(page, 'Spiele');
  const karten = page.getByTestId('spiele-raster').locator('.spiel');
  await expect(karten.first()).toBeVisible();
  const ys = await karten.evaluateAll((els) => els.slice(0, 3).map((e) => Math.round(e.getBoundingClientRect().top)));
  if (pc) expect(new Set(ys).size, 'Spielkarten in einer Reihe').toBeLessThan(ys.length);
  else expect(new Set(ys).size).toBe(ys.length);

  // Leiste einklappen (nur PC) und Wahl bleibt nach dem Neuladen
  const umschalten = page.getByTestId('leiste-umschalten');
  if (pc) {
    await umschalten.click();
    await expect(umschalten).toHaveAttribute('aria-pressed', 'true');
    expect((await nav.boundingBox())!.width).toBeLessThan(90);
    await expect(nav.getByRole('link', { name: 'Tabellen', exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('leiste-umschalten')).toHaveAttribute('aria-pressed', 'true');
    await layoutPruefen(page, raster);
    await bild(page, 'leiste-schmal');
    await page.getByTestId('leiste-umschalten').click();
    await expect(page.getByTestId('leiste-umschalten')).toHaveAttribute('aria-pressed', 'false');
  } else {
    await expect(umschalten).toBeHidden();
  }

  // Farbige Knöpfe: Löschen rot, Abbrechen neutral
  await reiterOeffnen(page, 'Einstellungen');
  await expect(page.getByTestId('turnier-loeschen')).toHaveClass(/\bgefahr\b.*\bvoll\b/);

  // Weitere Seiten am PC breiter
  for (const [seite, name] of [['turniere', 'meine-turniere'], ['pool', 'pool'], ['sparte', 'sparte'], ['hilfe', 'hilfe'], ['konto', 'konto']] as const) {
    await page.goto(`./#/${seite}`);
    await expect(page.locator('main h1').first()).toBeVisible();
    await layoutPruefen(page, page.locator('main'));
    await bild(page, name);
  }
});
