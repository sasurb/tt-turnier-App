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

test('Startseiten-Grafik bleibt kompakt und ohne Horizontalscroll', async ({ page }) => {
  await page.goto('./');
  const kopfbereich = page.locator('.gpt-hero');
  const grafik = page.locator('.hero-grafik svg');
  await expect(kopfbereich).toBeVisible();

  if ((page.viewportSize()?.width ?? 0) <= 600) {
    await expect(grafik).toBeHidden();
  } else {
    await expect(grafik).toBeVisible();
    const grafikBox = await grafik.boundingBox();
    const kopfBox = await kopfbereich.boundingBox();
    expect(grafikBox).not.toBeNull();
    expect(kopfBox).not.toBeNull();
    expect(grafikBox!.height).toBeLessThanOrEqual(100);
    expect(kopfBox!.height).toBeLessThan(260);
  }

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const knopfHoehen = await page.locator('.knopf:visible').evaluateAll((knopfe) =>
    knopfe.map((knopf) => knopf.getBoundingClientRect().height)
  );
  for (const hoehe of knopfHoehen) expect(hoehe).toBeGreaterThanOrEqual(44);
});

test('Offline-Web-App kann ein neues Einzelgerät-Turnier anlegen und nach Wiederverbinden öffnen', async ({ page }) => {
  // Zuerst wird der echte Server einmal erreicht und dessen Information gespeichert.
  // Nur die API wird danach abgeschaltet; die Offline-Auslieferung der PWA selbst
  // muss gesondert auf echtem iPadOS/WebKit abgenommen werden.
  await page.goto('./');
  await expect(page.getByTestId('beitreten')).toBeVisible();
  await page.route(endpunkt, (route) => route.abort('internetdisconnected'));
  await page.reload();
  await expect(page.getByTestId('offline')).toBeVisible();
  await expect(page.getByTestId('neues-turnier')).toBeVisible();

  await page.getByTestId('neues-turnier').click();
  await expect(page.getByRole('radio', { name: /Nur dieses Gerät/ })).toBeChecked();
  await expect(page.getByRole('radio', { name: /Mehrere Geräte \(online\)/ })).toBeDisabled();
  await expect(page.getByTestId('lokal-offline-hinweis')).toContainText('nicht automatisch');

  // Auch wenn das Netz mitten im Formular zurückkommt, bleibt die lokale Wahl bestehen.
  await page.unroute(endpunkt);
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await expect(page.getByTestId('offline')).toBeHidden();
  await expect(page.getByRole('radio', { name: /Nur dieses Gerät/ })).toBeChecked();
  await expect(page.getByTestId('lokal-offline-hinweis')).toBeVisible();
  await page.route(endpunkt, (route) => route.abort('internetdisconnected'));
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await expect(page.getByTestId('offline')).toBeVisible();

  await page.getByLabel('Name des Turniers').fill('Offline-Pokal');
  await page.getByRole('button', { name: 'Turnier anlegen' }).click();
  await expect(page.getByRole('heading', { name: 'Offline-Pokal' })).toBeVisible();

  // Nach erneutem Start ohne API ist das Turnier weiter lokal vorhanden.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Offline-Pokal' })).toBeVisible();
  await page.unroute(endpunkt);
  await page.goto('./');
  await expect(page.getByText('Offline-Pokal')).toBeVisible();
});
