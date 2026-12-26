import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { createOuting, signInAsNewOrganizer } from './organizer-helpers';

const NOT_FOUND = /We couldn't find this outing/;

type Storage = Awaited<ReturnType<BrowserContext['storageState']>>;

// The API allows 20 sign-ins per IP per 15 minutes, shared with every organizer spec. These tests
// share one signed-in organizer per project (2 sign-ins in all), plus one second organizer in the
// last test (2 more).
test.describe.configure({ mode: 'default' });

let session: Storage;

test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext();
  await signInAsNewOrganizer(await context.newPage());
  session = await context.storageState();
  await context.close();
});

/** A new page signed in as the shared organizer, on the outings list (closed with the browser). */
async function signedInPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ storageState: session });
  const page = await context.newPage();
  await page.goto('/outings');
  return page;
}

const payButton = (page: Page) => page.getByRole('button', { name: /^Pay C\$/ });

async function startCheckout(page: Page): Promise<void> {
  await payButton(page).click();
  await expect(page.getByRole('heading', { name: 'Test checkout' })).toBeVisible();
}

test('an organizer signs in, creates an outing and pays for the Group Pass', async ({
  browser,
}) => {
  const page = await signedInPage(browser);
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

test('a declined payment leaves the outing unpaid and shows in the history', async ({
  browser,
}) => {
  const page = await signedInPage(browser);
  const outingPath = await createOuting(page, 'Declined outing');

  await startCheckout(page);
  await page.getByRole('button', { name: 'Decline the card' }).click();
  await expect(page.getByRole('heading', { name: /Payment wasn't completed/ })).toBeVisible();

  await page.goto(outingPath);
  await expect(page.getByText('Not paid')).toBeVisible();
  await expect(page.getByText("Payment didn't go through")).toBeVisible();
});

test('cancelling returns the outing to a draft, and paying again works', async ({ browser }) => {
  const page = await signedInPage(browser);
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

test("another organizer cannot open someone else's outing", async ({ browser }) => {
  const page = await signedInPage(browser);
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
