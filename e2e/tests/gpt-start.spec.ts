import { expect, test } from '@playwright/test';

// Diese Fälle prüfen HTTP-Antworten. Die bestehenden Offline-Tests prüfen den Service Worker separat.
test.use({ serviceWorkers: 'block' });
const endpunkt = '**/api/index.php?r=info';

test('GPT-Startseite zeigt eine Serverstörung und prüft die Verbindung erneut', async ({ page }) => {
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
});

test('GPT-Startseite erlaubt im Demo-Modus lokale Turniere', async ({ page }) => {
  await page.route(endpunkt, (route) => route.fulfill({ status: 404, json: { fehler: 'nicht_gefunden' } }));
  await page.goto('./');
  await expect(page.getByText('Lokaler Betrieb', { exact: true })).toBeVisible();
  await expect(page.getByTestId('neues-turnier')).toBeVisible();
});
