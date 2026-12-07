import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

/**
 * Paket 0.26: Klick-Eingabe der Ballpunkte im Ergebnisdialog.
 * Neben „Beide Ballpunktzahlen eingeben“ schaltet ein Knopf zwischen Tastatur und Antippen um
 * (es wird immer die Methode angezeigt, auf die umgeschaltet wird). Beim Antippen stehen je Seite
 * Knöpfe 0–20 bereit. Die Auswahl merkt sich das Gerät (localStorage), auch über einen Neuladen hinweg.
 *
 * Getestet über „Schnelles Spiel“ (lokal, ohne Server/Konto) auf Handy, Tablet und PC.
 */

async function bild(page: Page, name: string) {
  const ordner = `bilder/${test.info().project.name}`;
  mkdirSync(ordner, { recursive: true });
  await page.screenshot({ path: `${ordner}/${name}.png`, fullPage: true, scale: 'css' });
}

/** Lokales Schnell-Turnier mit vier Teilnehmern (Jeder gegen jeden → mehrere offene Spiele) anlegen. */
async function schnellTurnier(page: Page) {
  await page.goto('./');
  await page.getByTestId('schnelles-spiel').click();
  await expect(page.getByTestId('schnell')).toBeVisible();
  await page.getByTestId('schnell-namen').fill('Anna Alpha\nBert Beta\nCarla Cesar\nDora Delta');
  await page.getByTestId('schnell-los').click();
  await expect(page.getByTestId('spiel').first()).toBeVisible();
}

test('Ballpunkte antippen: Umschalter, Klick-Knöpfe, beide Ballpunktzahlen und gemerkte Auswahl', async ({ page }) => {
  await schnellTurnier(page);

  // --- Spiel 1: von Tastatur auf Antippen umschalten und das Ergebnis klicken ---
  await page.getByTestId('spiel').first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  const methode = dialog.getByTestId('eingabe-methode');
  // Standard ist Tastatur → der Knopf bietet „Antippen“ an, und es gibt ein Eingabefeld.
  await expect(methode).toHaveText('Antippen');
  await expect(dialog.getByLabel('Punkte des Verlierers Satz 1')).toBeVisible();

  await methode.click();
  // Jetzt ist Antippen aktiv → der Knopf bietet „Tastatur“ an, Knopfreihe statt Eingabefeld.
  await expect(methode).toHaveText('Tastatur');
  await expect(dialog.getByLabel('Punkte des Verlierers Satz 1')).toHaveCount(0);
  const satz1 = dialog.getByTestId('satz-1');
  await expect(satz1.getByRole('group')).toBeVisible();

  // Satz 1: erste Seite (a) gewinnt, Verlierer 7 → 11:7
  await satz1.getByRole('radio').first().click();
  await satz1.getByRole('group').getByRole('button', { name: /: 7$/ }).click();
  // ab 0.27: fertiger Satz wird eingeklappt (Namen + Satzstand + „Berichtigen“)
  await expect(dialog.getByTestId('satz-kurz-1')).toContainText('11:7');
  await bild(page, 'antippen-01-verliererpunkte');

  // Satz 2 erscheint automatisch: erste Seite gewinnt 11:9 → 2:0
  const satz2 = dialog.getByTestId('satz-2');
  await satz2.getByRole('radio').first().click();
  await satz2.getByRole('group').getByRole('button', { name: /: 9$/ }).click();
  await expect(dialog.locator('.vorschau')).toContainText('2:0 (11:7, 11:9)');

  await dialog.getByRole('button', { name: 'Ergebnis speichern' }).click();
  await expect(dialog).toBeHidden();

  // --- Neuladen: die Antippen-Auswahl bleibt erhalten (localStorage) ---
  await page.reload();
  await expect(page.getByTestId('spiel').first()).toBeVisible();
  await page.getByTestId('spiel').first().click();
  const d2 = page.getByRole('dialog');
  await expect(d2).toBeVisible();
  // Ohne erneutes Umschalten schon auf Antippen (Knopf bietet „Tastatur“ an).
  await expect(d2.getByTestId('eingabe-methode')).toHaveText('Tastatur');
  await expect(d2.getByTestId('satz-1').getByRole('group')).toBeVisible();

  // --- Beide Ballpunktzahlen eingeben, ebenfalls per Klick ---
  await d2.getByRole('button', { name: 'Beide Ballpunktzahlen eingeben' }).click();
  const g1 = d2.getByTestId('satz-1').getByRole('group');
  await expect(g1).toHaveCount(2); // je eine Knopfreihe pro Seite
  await g1.nth(0).getByRole('button', { name: /: 11$/ }).click();
  await g1.nth(1).getByRole('button', { name: /: 5$/ }).click();
  const g2 = d2.getByTestId('satz-2').getByRole('group');
  await g2.nth(0).getByRole('button', { name: /: 11$/ }).click();
  await g2.nth(1).getByRole('button', { name: /: 5$/ }).click();
  await expect(d2.locator('.vorschau')).toContainText('2:0 (11:5, 11:5)');
  await bild(page, 'antippen-02-beide-ballpunkte');

  await d2.getByRole('button', { name: 'Ergebnis speichern' }).click();
  await expect(d2).toBeHidden();
});

test('Ballpunkte antippen: „>19“ zeigt 20–39, „<19“ zurück, „+1“ darüber (07.12.2026)', async ({ page }) => {
  await schnellTurnier(page);
  await page.getByTestId('spiel').first().click();
  const dialog = page.getByRole('dialog');
  const methode = dialog.getByTestId('eingabe-methode');
  if ((await methode.textContent())?.trim() === 'Antippen') await methode.click();
  const satz1 = dialog.getByTestId('satz-1');
  const reihe = satz1.getByRole('group', { name: 'Punkte des Verlierers' });
  await expect(reihe.getByRole('button', { name: /: 19$/ })).toBeVisible();
  await expect(reihe.getByRole('button', { name: /: 20$/ })).toHaveCount(0);
  const schalter = reihe.getByTestId('zahl-umschalten');
  await expect(schalter).toHaveText('>19');
  await schalter.click();
  await expect(schalter).toHaveText('<19');
  await expect(reihe.getByRole('button', { name: /: 0$/ })).toHaveCount(0);
  await expect(reihe.getByRole('button', { name: /: 39$/ })).toBeVisible();
  // Verlängerung: erste Seite gewinnt 22:20
  await satz1.getByRole('radio').first().click();
  await reihe.getByRole('button', { name: /: 20$/ }).click();
  await expect(dialog.getByTestId('satz-kurz-1')).toContainText('22:20');
  await bild(page, 'antippen-03-ab-20');
  // Zurück auf 0–19 im nächsten Satz
  const reihe2 = dialog.getByTestId('satz-2').getByRole('group', { name: 'Punkte des Verlierers' });
  await expect(reihe2.getByTestId('zahl-umschalten')).toHaveText('>19');
  await reihe2.getByTestId('zahl-umschalten').click();
  await reihe2.getByRole('button', { name: /: 39$/ }).click();
  await expect(reihe2.getByTestId('zahl-plus')).toBeVisible();
  await reihe2.getByTestId('zahl-umschalten').click();
  await expect(reihe2.getByRole('button', { name: /: 0$/ })).toBeVisible();
});
