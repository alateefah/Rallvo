import { expect, test } from '@playwright/test';

test('interactive demo supports a sighting update', async ({ page }) => {
  await page.goto('/demo');
  await expect(page.getByRole('heading', { name: 'Palm Cove family outing' })).toBeVisible();
  await expect(page.getByText('Fictional demonstration')).toBeVisible();

  await page.getByRole('button', { name: /Theo/i }).click();
  await page.getByLabel('Location or context').fill('Resort café');
  await page.getByRole('button', { name: 'Report last sighting' }).click();
  await expect(page.getByRole('status')).toContainText('Theo');
});
