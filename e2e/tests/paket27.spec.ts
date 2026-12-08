import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { angabenSetzen, namensform, reiterOeffnen, tischeOeffnen } from './hilfen';

/**
 * Paket 0.27 (Wünsche 01.12.):
 * - Ergebnisdialog (Antippen): fertige Sätze eingeklappt mit Namen, Satzstand und „Berichtigen“.
 * - Leitstand: Namen nach der Namensform im Zahnrad („Vorname N.“ / „Nachname V.“, ein Name voll, Doppelte voll).
 * - Leitstand: Wartezeit nur hinter der Seite, die länger wartet (statt „wartet …“ in der Kopfzeile).
 * - Leitstand: Mindestpause im Pausenbereich anzeigen und einstellen (wie unter „Tische“).
 * Schnelles Spiel (lokal, ohne Server) auf Handy, Tablet und PC.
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

async function schnellTurnier(page: Page, namen: string) {
  await page.goto('./');
  await page.getByTestId('schnelles-spiel').click();
  await page.getByTestId('schnell-namen').fill(namen);
  await page.getByTestId('schnell-los').click();
  await expect(page.getByTestId('spiel').first()).toBeVisible();
}

test('Ergebnis antippen: fertiger Satz eingeklappt, Berichtigen und Fertig', async ({ page }) => {
  await schnellTurnier(page, 'Jörg Hansen\nRuth');
  await page.getByTestId('spiel').first().click();
  const d = page.getByRole('dialog');
  if ((await d.getByTestId('eingabe-methode').textContent()) === 'Antippen') await d.getByTestId('eingabe-methode').click();

  // Satz 1: erste Seite gewinnt, Verlierer 7 → eingeklappt mit Namen und 11:7, Satz 2 offen
  const s1 = d.getByTestId('satz-1');
  await s1.getByRole('radio').first().click();
  await s1.getByRole('group').getByRole('button', { name: /: 7$/ }).click();
  const kurz1 = d.getByTestId('satz-kurz-1');
  await expect(kurz1).toContainText('11:7');
  await expect(kurz1).toContainText('Jörg Hansen');
  await expect(kurz1).toContainText('Ruth');
  await expect(s1.getByRole('group')).toHaveCount(0);
  await expect(d.getByTestId('satz-2').getByRole('group')).toBeVisible();

  // Berichtigen: Satz 1 wieder offen, auf 9 ändern, bleibt offen bis „Fertig“
  await d.getByTestId('satz-berichtigen-1').click();
  await s1.getByRole('group').getByRole('button', { name: /: 9$/ }).click();
  await expect(s1.locator('.satz-erg')).toHaveText('11:9');
  await expect(s1.getByRole('group')).toBeVisible();
  await d.getByTestId('satz-fertig-1').click();
  await expect(d.getByTestId('satz-kurz-1')).toContainText('11:9');

  // Satz 2 → entschieden, beide Sätze eingeklappt, Vorschau stimmt
  const s2 = d.getByTestId('satz-2');
  await s2.getByRole('radio').first().click();
  await s2.getByRole('group').getByRole('button', { name: /: 4$/ }).click();
  await expect(d.getByTestId('satz-kurz-2')).toContainText('11:4');
  await expect(d.locator('.vorschau')).toContainText('2:0 (11:9, 11:4)');
  await layoutPruefen(page, d);
  await bild(page, 'p27-01-saetze-eingeklappt');
  await d.getByRole('button', { name: 'Ergebnis speichern' }).click();
  await expect(d).toBeHidden();
});

test('Leitstand: Namen nach Namensform, Wartezeit bei der länger wartenden Seite, Mindestpause', async ({ page }) => {
  await schnellTurnier(page, 'Jan Hansen\nJörg Hansen\nRuth\nDirk Meyer');
  await angabenSetzen(page, { tische: '2' });
  await reiterOeffnen(page, 'Leitstand');
  const ls = page.getByTestId('leitstand');
  await expect(ls).toBeVisible();
  const liste = ls.getByTestId('ls-spielerliste');
  if (!(await liste.isVisible())) await ls.getByTestId('ls-liste-umschalten').click();
  await expect(liste).toBeVisible();

  // Namensform Vorname: „Vorname N.“, nur ein Name = voll
  await namensform(page, 'Vorname');
  await expect(liste.locator('.sp-name').filter({ hasText: 'Dirk M.' })).toHaveCount(1);
  expect(await liste.locator('.sp-name').allTextContents()).toEqual(expect.arrayContaining(['Dirk M.', 'Jan H.', 'Jörg H.', 'Ruth']));
  // Namensform Nachname: „Nachname V.“; Jan und Jörg Hansen wären beide „Hansen J.“ → voller Name
  await namensform(page, 'Nachname');
  const namen = await liste.locator('.sp-name').allTextContents();
  expect(namen).toEqual(expect.arrayContaining(['Hansen Jan', 'Hansen Jörg', 'Meyer D.', 'Ruth']));
  await expect(ls.getByTestId('ls-spiel').filter({ hasText: 'Meyer D.' }).first()).toBeVisible();
  await namensform(page, 'Vorname');

  // Vor dem ersten Spiel: keine Wartezeit (niemand hat gespielt), kein „wartet“ in der Kopfzeile
  await expect(ls.getByTestId('ls-wartezeit')).toHaveCount(0);
  await expect(ls.getByTestId('ls-spiel').first()).not.toContainText('wartet');

  // Ein Spiel aufrufen, starten, beenden → die Gegner der beiden haben noch nicht gespielt
  const erstes = ls.getByTestId('ls-spiel').first();
  await erstes.getByTestId('ls-auf-tisch').selectOption({ label: 'Tisch 1' });
  await ls.getByTestId('ls-start-1').click();
  await ls.getByTestId('ls-ende-1').click();
  // Bei vier wartenden Seiten wird das längste Viertel auf genau einer Spielkarte gezeigt.
  const angezeigt = ls.getByTestId('ls-wartezeit');
  await expect(angezeigt).toHaveCount(1);
  await expect(angezeigt).toHaveText('noch kein Spiel');

  // Mindestpause im Pausenbereich einstellen → gilt auch unter „Tische“
  // ab 08.12.2026 unter „Einstellungen Pausenzeiten“ (eingeklappt)
  await liste.getByTestId('ls-pausen-einstellungen-kopf').click();
  const mp = liste.getByTestId('ls-mindestpause-wahl');
  await expect(mp).toBeVisible();
  await mp.selectOption('5');
  await expect(page.getByTestId('ls-meldung')).toContainText('Mindestpause: 5 Minuten');
  await layoutPruefen(page, liste);
  await bild(page, 'p27-02-leitstand');
  await tischeOeffnen(page);
  await expect(page.getByTestId('pause')).toHaveValue('5');
});
