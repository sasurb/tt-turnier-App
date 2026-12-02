import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';

test('GPT-Navigation und erreichbare Bereiche auf jedem Gerät', async ({ page }, info) => {
  await page.route(/api\/index\.php/, (r) => r.fulfill({ status: 404, json: { fehler: 'nicht_gefunden' } }));
  await page.goto('./');
  await page.getByTestId('neues-turnier').click();
  await page.getByLabel('Name des Turniers').fill('GPT Designprüfung');
  await page.getByLabel(/^Dein Name/).fill('Testleitung');
  await page.getByRole('button', { name: 'Turnier anlegen' }).click();
  const nav = page.getByRole('navigation', { name: 'Bereiche' });
  await expect(nav).toBeVisible();
  const bereiche = await nav.locator('a[data-bereich]').evaluateAll((as) => as.map((a) => a.getAttribute('data-bereich')!));
  expect(bereiche).toContain('spiele');
  expect(bereiche).toContain('teilnehmer');
  expect(bereiche).toContain('konkurrenzen');
  expect(bereiche).toContain('einstellungen');
  const ordner = 'bilder/' + info.project.name;
  mkdirSync(ordner, { recursive: true });
  for (const bereich of bereiche) {
    const link = nav.locator('a[data-bereich="' + bereich + '"]');
    const mehr = nav.getByRole('button', { name: 'Mehr', exact: true });
    if (!(await link.isVisible()) && await mehr.isVisible()) {
      await mehr.scrollIntoViewIfNeeded();
      await mehr.click();
    }
    await expect(link).toBeVisible();
    await link.click();
    await expect(link).toHaveAttribute('aria-current', 'page');
    await expect(nav).toHaveCSS('background-color', 'rgb(20, 36, 58)');
    await expect(link).toHaveCSS('background-color', 'rgb(37, 99, 235)');
    const ziele = await nav.locator('a:visible, button:visible').evaluateAll((els) => els.map((e) => {
      const r = e.getBoundingClientRect();
      return { w: r.width, h: r.height };
    }));
    expect(ziele.every((r) => r.w >= 44 && r.h >= 44)).toBe(true);
    const ueber = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(ueber, 'Seitenüberlauf in ' + bereich).toBeLessThanOrEqual(1);
    await page.screenshot({path: ordner + '/gpt-navigation-' + bereich + '.png', fullPage:true});
  }
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-farbschema', 'dunkel');
  await expect(nav).toHaveCSS('background-color', 'rgb(20, 36, 58)');
});
