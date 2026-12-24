import { expect, test, type Page } from '@playwright/test';
import { runLandingChecks } from './landing-checks';

async function fillForm(page: Page) {
  await page.goto('/');
  const contact = page.locator('#contact');
  await contact.getByLabel('Your name').fill('Test Person');
  await contact.getByLabel('Work email').fill('pilot@example.com');
  await contact.getByLabel('Resort or attraction').fill('Splash Bay');
  return contact;
}

test('the form submits and shows Sent', async ({ page }) => {
  await page.route('**/v1/contact', (r) =>
    r.fulfill({ status: 202, json: { status: 'received' } }),
  );
  const contact = await fillForm(page);
  await contact.getByRole('button', { name: 'Send' }).click();
  await expect(contact.getByRole('status')).toContainText(
    'Thanks, Test Person. Your message is with us.',
  );
});

test('a 500 shows Failed and keeps the values', async ({ page }) => {
  await page.route('**/v1/contact', (r) => r.fulfill({ status: 500, json: {} }));
  const contact = await fillForm(page);
  await contact.getByRole('button', { name: 'Send' }).click();
  await expect(contact.getByRole('alert')).toContainText("That didn't go through.");
  await expect(contact.getByLabel('Your name')).toHaveValue('Test Person');
  await expect(contact.getByLabel('Work email')).toHaveValue('pilot@example.com');
  await expect(contact.getByLabel('Resort or attraction')).toHaveValue('Splash Bay');
  await expect(contact.getByRole('button', { name: 'Send' })).toBeEnabled();
  await expect(contact.getByRole('button', { name: 'Send' })).toHaveText('Send');
});

test('a 429 asks to email instead, with a mailto link, and keeps the values', async ({ page }) => {
  await page.route('**/v1/contact', (r) => r.fulfill({ status: 429, json: {} }));
  const contact = await fillForm(page);
  await contact.getByRole('button', { name: 'Send' }).click();
  await expect(contact.getByRole('alert')).toContainText(
    'Too many messages. Please email hello@rallvo.com instead.',
  );
  await expect(contact.getByRole('alert').getByRole('link')).toHaveAttribute(
    'href',
    'mailto:hello@rallvo.com',
  );
  await expect(contact.getByLabel('Your name')).toHaveValue('Test Person');
  await expect(contact.getByLabel('Work email')).toHaveValue('pilot@example.com');
});

test('landing checks pass', async ({ page }) => {
  await runLandingChecks(page);
});
