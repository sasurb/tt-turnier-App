import { expect, test } from '@playwright/test';

test('Backlog 5: abgeschlossenes Spiel mit Nummer und Satzstand fortsetzen', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('schnelles-spiel').click();
  await page.getByTestId('schnell-modus').selectOption('ko');
  await page.getByTestId('schnell-namen').fill('Anna Alt\nBen Berg');
  await page.getByTestId('schnell-los').click();
  const karte = page.getByTestId('spiel').first();
  const nummer = (await karte.innerText()).match(/Spiel \d{3,4}/)?.[0];
  expect(nummer).toBeTruthy();
  await karte.click();
  const dialog = page.getByRole('dialog');
  const speichern = dialog.getByRole('button', { name: 'Ergebnis speichern' });
  for (let satz = 1; !(await speichern.isEnabled()); satz++) {
    await dialog.getByTestId(`satz-${satz}`).getByRole('radio').first().click();
    await dialog.getByLabel(`Punkte des Verlierers Satz ${satz}`).fill('8');
  }
  await speichern.click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('radio', { name: 'Gespielt', exact: true }).click();
  await karte.click();
  await dialog.getByRole('button', { name: 'Spiel fortsetzen', exact: true }).click();
  const vorschau = dialog.getByTestId('spiel-fortsetzen-vorschau');
  await expect(vorschau).toBeVisible();
  await vorschau.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(vorschau).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Spiel fortsetzen', exact: true }).click();
  await vorschau.getByRole('button', { name: 'Fortsetzung bestätigen' }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('radio', { name: 'Offen', exact: true }).click();
  await expect(karte).toContainText(nummer!);
  await karte.click();
  await expect(dialog.getByLabel('Punkte des Verlierers Satz 1')).toHaveValue('8');
  await expect(dialog.getByTestId('satz-1').getByRole('radio').first()).toHaveAttribute('aria-checked', 'true');
});
