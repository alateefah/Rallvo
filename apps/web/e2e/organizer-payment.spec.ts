import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { signInLinkFor } from './mailpit';

const NOT_FOUND = /We couldn't find this outing/;

const ordinal = (n: number): string => {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`;
};

/** A partial match for the calendar's day button: react-day-picker adds words like "Today". */
const dayLabel = (daysAhead: number): RegExp => {
  const d = new Date(Date.now() + daysAhead * 86_400_000);
  const month = d.toLocaleString('en-US', { month: 'long' });
  return new RegExp(`${month} ${ordinal(d.getDate())}`);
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
  await page.locator('#when').click();
  const panel = page.locator('#when-panel');
  const day = dayLabel(3);
  // One month shows at 390px: step forward when the day is in the next month.
  const dayButton = panel.getByRole('button', { name: day });
  for (let i = 0; i < 2 && !(await dayButton.isVisible()); i++) {
    await panel.getByRole('button', { name: 'Go to the Next Month' }).click();
  }
  await dayButton.click();
  await dayButton.click();
  await page.locator('#start-time').fill('10:00');
  await page.locator('#end-time').fill('16:00');
  await panel.getByRole('button', { name: 'Done' }).click();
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
