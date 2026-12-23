import { expect, test } from '@playwright/test';

test('demo plays the Splash Bay outing through both moments', async ({ page }) => {
  await page.goto('/demo');
  await expect(page.getByRole('heading', { name: 'See how Rallvo works' })).toBeVisible();
  await expect(page.getByRole('tab', { name: /Splash Bay Resort/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByTestId('moment-heading')).toContainText('Can someone watch Mia?');

  const next = page.getByRole('button', { name: 'Next', exact: true });
  await next.click();
  await expect(page.getByTestId('moment')).toContainText('You asked the group');
  for (let i = 0; i < 4; i += 1) await next.click();
  await expect(page.getByTestId('status-mia')).toHaveText('With Aunt Maya');

  await next.click();
  await next.click();
  await expect(page.getByTestId('moment-heading')).toContainText('Moment 2 of 2');
  await expect(page.getByTestId('status-ellie')).toHaveText(/Out of date · 25 min/);
  await expect(page.getByTestId('report-ellie')).toContainText('Ask for an update');
});

test('demo switches to the Riverside Festival outing', async ({ page }) => {
  await page.goto('/demo');
  await page.getByRole('tab', { name: /Riverside Festival/ }).click();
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
