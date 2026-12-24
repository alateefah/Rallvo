import { expect, test } from '@playwright/test';
import { runLandingChecks } from './landing-checks';

test('the no-API line shows and no form renders', async ({ page }) => {
  await page.goto('/');
  const contact = page.locator('#contact');
  await expect(contact.getByRole('link', { name: 'hello@rallvo.com' }).first()).toHaveAttribute(
    'href',
    'mailto:hello@rallvo.com',
  );
  await expect(contact.getByText('Tell us about your property at')).toBeVisible();
  await expect(page.locator('#contact form')).toHaveCount(0);
});

test('landing checks pass', async ({ page }) => {
  await runLandingChecks(page);
});
