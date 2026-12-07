import { expect, test } from '@playwright/test';

/**
 * Ein abgelaufener oder beendeter Stationszugang darf das Gerät nicht dauerhaft sperren:
 * Fragebogen, Auswertung und andere Links müssen danach wieder funktionieren.
 */
const alteStation = JSON.stringify({ token: 'st-' + 'a'.repeat(64), turnier: 'ABCDEFGH', modus: 'spielfeld' });

test('Abgelaufene Station gibt Fragebogen-Link frei', async ({ page }) => {
  await page.addInitScript((wert) => {
    if (!sessionStorage.getItem('gesetzt')) {
      localStorage.setItem('ttgpt:station-aktiv', wert);
      sessionStorage.setItem('gesetzt', '1');
    }
  }, alteStation);
  await page.goto('./#/umfrage');
  await expect(page.getByTestId('umfrage-start')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('kiosk')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('ttgpt:station-aktiv'))).toBeNull();
  // Auch nach dem Neuladen bleibt die Sperre weg
  await page.reload();
  await expect(page.getByTestId('umfrage-start')).toBeVisible();
});

test('Abgelaufene Station auf der Stationsseite zeigt „Station beendet“', async ({ page }) => {
  await page.addInitScript((wert) => {
    if (!sessionStorage.getItem('gesetzt')) {
      localStorage.setItem('ttgpt:station-aktiv', wert);
      sessionStorage.setItem('gesetzt', '1');
    }
  }, alteStation);
  await page.goto('./?zentrale=0123456789abcdef0123456789abcdef#/station/ABCDEFGH/spielfeld');
  await expect(page.getByTestId('station-beendet')).toBeVisible({ timeout: 15_000 });
  // Unbeaufsichtigtes Ende: keine automatische Anmeldung des Zentrale-Kontos mehr möglich
  expect(await page.evaluate(() => sessionStorage.getItem('ttgpt:tt-zentrale-geheimnis'))).toBeNull();
});

test('Ohne Serververbindung bleibt eine Station gesperrt', async ({ page }) => {
  await page.addInitScript((wert) => localStorage.setItem('ttgpt:station-aktiv', wert), alteStation);
  await page.route(/api\/index\.php\?r=station\./, (r) => r.abort('internetdisconnected'));
  await page.goto('./#/umfrage');
  await expect(page.getByTestId('kiosk')).toBeVisible();
  await page.waitForTimeout(5000);
  await expect(page.getByTestId('kiosk')).toBeVisible();
  await expect(page.getByTestId('umfrage-start')).toHaveCount(0);
});
