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

test('demo marks an old report as out of date and shows when each report was made', async ({
  page,
}) => {
  await page.goto('/demo');
  await expect(page.getByTestId('status-theo')).toHaveText(/Out of date · 40 min/);
  await expect(page.getByTestId('report-theo')).toContainText('Ask for an update');
  await expect(page.getByTestId('report-ellie')).toHaveText(/Confirmed by Aunt Maya · 2 min ago/);
});

test('pricing shows the Group Pass without taking payment', async ({ page }) => {
  await page.goto('/');
  const pricing = page.locator('#pricing');
  await expect(pricing.getByTestId('group-pass-price')).toHaveText('C$14.99');
  await expect(pricing.getByText('Not on sale yet')).toBeVisible();
  for (const href of await pricing
    .locator('a')
    .evaluateAll((as) => as.map((a) => a.getAttribute('href')))) {
    expect(href).toMatch(/^mailto:/);
  }
  await expect(pricing.locator('form, button')).toHaveCount(0);
});
