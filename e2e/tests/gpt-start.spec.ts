import { expect, test } from '@playwright/test';

test('GPT-Startseite unterscheidet Serverstörung, Demo und erreichbaren Server', async ({ page }) => {
  const endpunkt = '**/api/index.php?r=info';
  await page.route(endpunkt, (route) => route.fulfill({ status: 500, json: { fehler: 'serverfehler' } }));
  await page.goto('./');
  await expect(page.getByTestId('server-gestoert')).toBeVisible();
  await expect(page.getByTestId('schnelles-spiel')).toBeVisible();
  await expect(page.getByTestId('neues-turnier')).toBeHidden();
  await expect(page.getByText('Lokaler Betrieb', { exact: true })).toBeHidden();

  await page.unroute(endpunkt);
  await page.getByRole('button', { name: 'Verbindung erneut prüfen' }).click();
  await expect(page.getByTestId('server-gestoert')).toBeHidden();
  await expect(page.getByTestId('beitreten')).toBeVisible();

  await page.route(endpunkt, (route) => route.fulfill({ status: 404 }));
  await page.reload();
  await expect(page.getByText('Lokaler Betrieb', { exact: true })).toBeVisible();
  await expect(page.getByTestId('neues-turnier')).toBeVisible();
});
