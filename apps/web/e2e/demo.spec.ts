import { expect, test } from '@playwright/test';

test('demo plays "Can someone watch Mia?" step by step', async ({ page }) => {
  await page.goto('/demo');
  await expect(page.getByRole('heading', { name: 'See how Rallvo works' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Can someone watch Mia?' })).toHaveAttribute(
    'aria-selected',
    'true',
  );

  const next = page.getByRole('button', { name: 'Next', exact: true });
  await next.click();
  await expect(page.getByTestId('moment')).toContainText('You asked the group');
  for (let i = 0; i < 4; i += 1) await next.click();
  await expect(page.getByTestId('status-mia')).toHaveText('With Aunt Maya');
  await expect(page.getByTestId('timeline')).toContainText("You're no longer with Mia");
});

test('demo switches to the other scenarios', async ({ page }) => {
  await page.goto('/demo');
  await page.getByRole('tab', { name: 'Where is Ellie?' }).click();
  await expect(page.getByTestId('status-ellie')).toHaveText(/Out of date · 25 min/);
  await expect(page.getByTestId('report-ellie')).toContainText('Ask for an update');

  await page.getByRole('tab', { name: 'Anyone sharing a cab?' }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByTestId('person-Sam')).toHaveText('No reply yet');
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
