import { expect, test, type Page } from '@playwright/test';
import { createOuting, signInAsNewOrganizer } from './organizer-helpers';

const NOT_FOUND = /We couldn't find this outing/;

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
  // The payment history lives in the "Outing details" fold on a paid outing.
  await page.getByRole('button', { name: /^Outing details/ }).click();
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
