import { expect, test } from '@playwright/test';

/** Paket 0.29: kein wirkungsloses rotes ✕ neben den Sätzen im Ergebnisdialog */
for (const modus of ['Tastatur', 'Antippen'] as const) {
  test(`Ergebnisdialog (${modus}): kein ✕ „Satz entfernen“`, async ({ page }) => {
    await page.goto('./');
    await page.getByTestId('schnelles-spiel').click();
    await page.getByTestId('schnell-modus').selectOption('ko');
    await page.getByTestId('schnell-namen').fill('Anna Alt\nBen Berg');
    await page.getByTestId('schnell-los').click();
    const spiel = page.getByTestId('spiel').first();
    await expect(spiel).toContainText(/Spiel \d{3,4}/);
    await spiel.click();
    const dlg = page.getByRole('dialog');
    const wechsel = dlg.getByTestId('eingabe-methode');
    // Der Knopf zeigt die NICHT gewählte Methode
    if (modus === 'Antippen') await wechsel.click();
    const sieger = dlg.getByTestId('satz-1').getByRole('radio').first();
    await sieger.click();
    await expect(sieger).toHaveAttribute('aria-checked', 'true');
    await expect(sieger).toContainText('✓');
    if (modus === 'Tastatur') {
      await dlg.getByLabel('Punkte des Verlierers Satz 1').fill('20');
      await expect(dlg.getByText('22:20', { exact: true })).toBeVisible();
    } else {
      const tasten = dlg.getByTestId('satz-1').getByRole('group', { name: 'Punkte des Verlierers', exact: true });
      // ab 07.12.2026: 20 Zahlenknöpfe 0–19 und der Umschalter „>19“
      await expect(tasten.getByRole('button', { name: /: \d+$/ })).toHaveCount(20);
      await expect(tasten.getByTestId('zahl-umschalten')).toHaveText('>19');
      await expect(tasten.getByRole('button', { name: /: 20$/ })).toHaveCount(0);
      await tasten.getByRole('button', { name: /: 6$/ }).click();
    }
    await expect(dlg.getByTestId('satz-2')).toBeVisible();
    await expect(dlg.getByRole('button', { name: 'Satz entfernen' })).toHaveCount(0);
    await expect(dlg.locator('.satz .gefahr')).toHaveCount(0);
  });
}
