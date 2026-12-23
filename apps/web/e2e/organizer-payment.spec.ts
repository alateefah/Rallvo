import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { signInLinkFor } from './mailpit';

const NOT_FOUND = /We couldn't find this outing/;

const localDate = (daysAhead: number): string => {
  const d = new Date(Date.now() + daysAhead * 86_400_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Signs a new organizer in through the real email link, including the name step. */
async function signInAsNewOrganizer(page: Page): Promise<void> {
  const email = `organizer-${randomUUID()}@example.test`;
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();

  await page.goto(await signInLinkFor(email));
  await page.getByLabel('Your name').fill('Test Organizer');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/\/outings$/);
}

/** Creates an outing three days from now and returns its page URL path. */
async function createOuting(page: Page, name: string): Promise<string> {
  await page.getByRole('link', { name: 'New outing' }).click();
  await page.getByLabel('Outing name').fill(name);
  // The time zone is filled in after the page loads.
  await expect(page.getByLabel('Time zone')).not.toHaveValue('');
  await page.getByLabel('Starts').fill(localDate(3));
  await page.locator('#start-time').fill('10:00');
  await page.getByLabel('Ends').fill(localDate(3));
  await page.locator('#end-time').fill('16:00');
  await page.getByRole('button', { name: 'Save outing' }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
  return new URL(page.url()).pathname;
}

const payButton = (page: Page) => page.getByRole('button', { name: /^Pay C\$/ });

async function startCheckout(page: Page): Promise<void> {
  await payButton(page).click();
  await expect(page.getByRole('heading', { name: 'Test checkout' })).toBeVisible();
}

test('an organizer signs in, creates an outing and pays for the Group Pass', async ({ page }) => {
  await signInAsNewOrganizer(page);
  await createOuting(page, 'Paid outing');
  await expect(page.getByText('Not paid')).toBeVisible();

  await startCheckout(page);
  await page.getByRole('button', { name: 'Pay', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Payment confirmed' })).toBeVisible();

  await page.getByRole('link', { name: 'Go to my outing' }).click();
  await expect(page.getByText(/^Paid/).first()).toBeVisible();
  await expect(page.getByText('Payment history')).toBeVisible();
});

test('a declined payment leaves the outing unpaid and shows in the history', async ({ page }) => {
  await signInAsNewOrganizer(page);
  const outingPath = await createOuting(page, 'Declined outing');

  await startCheckout(page);
  await page.getByRole('button', { name: 'Decline the card' }).click();
  await expect(page.getByRole('heading', { name: /Payment wasn't completed/ })).toBeVisible();

  await page.goto(outingPath);
  await expect(page.getByText('Not paid')).toBeVisible();
  await expect(page.getByText("Payment didn't go through")).toBeVisible();
});

test('cancelling returns the outing to a draft, and paying again works', async ({ page }) => {
  await signInAsNewOrganizer(page);
  const outingPath = await createOuting(page, 'Cancelled outing');

  await startCheckout(page);
  const closed = page.waitForResponse(
    (r) => r.url().endsWith('/checkout/cancel') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Payment cancelled' })).toBeVisible();
  await closed;

  await page.goto(outingPath);
  await expect(page.getByText('Not paid')).toBeVisible();
  await startCheckout(page);
  await page.getByRole('button', { name: 'Pay', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Payment confirmed' })).toBeVisible();
});

test("another organizer cannot open someone else's outing", async ({ page, browser }) => {
  await signInAsNewOrganizer(page);
  const outingPath = await createOuting(page, 'Private outing');

  const other = await browser.newContext();
  try {
    const otherPage = await other.newPage();
    await signInAsNewOrganizer(otherPage);
    await otherPage.goto(outingPath);
    await expect(otherPage.getByText(NOT_FOUND)).toBeVisible();
  } finally {
    await other.close();
  }
});
