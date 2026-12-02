import { expect, test } from '@playwright/test';

test('Gerätebezogene GPT-Darstellung folgt System, Farbwahl und Dichte', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('./');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-farbschema', 'dunkel');
  await page.locator('footer').getByText('Darstellung', { exact: true }).click();
  await page.getByLabel('Farbschema').selectOption('hell');
  await page.getByLabel('Ansicht', { exact: true }).selectOption('kompakt');
  await expect(html).toHaveAttribute('data-farbschema', 'hell');
  await expect(html).toHaveAttribute('data-dichte', 'kompakt');
  await page.reload();
  await expect(html).toHaveAttribute('data-farbschema', 'hell');
  await expect(html).toHaveAttribute('data-dichte', 'kompakt');
  await page.locator('footer').getByText('Darstellung', { exact: true }).click();
  await page.getByLabel('Farbschema').selectOption('system');
  await expect(html).toHaveAttribute('data-farbschema', 'dunkel');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(html).toHaveAttribute('data-farbschema', 'hell');
});
