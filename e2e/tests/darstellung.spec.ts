import { expect, test } from '@playwright/test';

test('Automatische Darstellung folgt System und der Fußbereich bleibt frei von Darstellungssteuerung', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('./');
  const html = page.locator('html');
  const footer = page.locator('footer');
  await expect(html).toHaveAttribute('data-farbschema', 'dunkel');
  await expect(html).toHaveAttribute('data-dichte', 'standard');
  await expect(footer.getByText('Darstellung', { exact: true })).toHaveCount(0);
  await expect(footer.getByRole('link', { name: 'Impressum' })).toBeVisible();
  await expect(footer.getByRole('link', { name: 'Datenschutz' })).toBeVisible();
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(html).toHaveAttribute('data-farbschema', 'hell');
  await page.reload();
  await expect(html).toHaveAttribute('data-farbschema', 'hell');
  await expect(html).toHaveAttribute('data-dichte', 'standard');
  await expect(footer.getByText('Darstellung', { exact: true })).toHaveCount(0);
});
