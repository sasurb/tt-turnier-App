import { expect, test } from '@playwright/test';

// Die Original-Marker sind lokale Testdaten in einem frischen Browserprofil.
test('GPT-Cache-Update behält fremde Offline-Daten auf derselben Origin', async ({ page, context }) => {
  await page.goto('./version.txt');
  await page.evaluate(async () => {
    localStorage.setItem('test-original-turnier', 'vorhanden');
    await caches.open('tt-offline-test-original');
    await caches.open('ttgpt-offline-test-alt');
  });
  await page.goto('./');
  await expect(page.getByTestId('schnelles-spiel')).toBeVisible();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await expect.poll(() => page.evaluate(() => caches.keys())).not.toContain('ttgpt-offline-test-alt');
  const cacheNamen = await page.evaluate(() => caches.keys());
  expect(cacheNamen).toContain('tt-offline-test-original');
  expect(cacheNamen.some((name) => name.startsWith('ttgpt-offline-'))).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem('test-original-turnier'))).toBe('vorhanden');

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('schnelles-spiel')).toBeVisible();
});
