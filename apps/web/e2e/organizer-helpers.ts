import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { signInLinkFor } from './mailpit';

/** A partial match for the calendar's day button: react-day-picker adds words like "Today". */
const dayLabel = (daysAhead: number): RegExp => {
  const d = new Date(Date.now() + daysAhead * 86_400_000);
  const month = d.toLocaleString('en-US', { month: 'long' });
  return new RegExp(`\\b${d.getDate()} ${month} ${d.getFullYear()}\\b`);
};

/** Signs a new organizer in through the real email link, including the name step. */
export async function signInAsNewOrganizer(page: Page): Promise<void> {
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

/**
 * With the When panel open, taps the day `startAhead` days from now and then the day `endAhead`
 * days from now, stepping to the next month when a day is not on screen (one month shows below
 * 640px, and the last days of a month have few days left after them).
 */
export async function pickDays(page: Page, startAhead: number, endAhead: number): Promise<void> {
  const panel = page.locator('#when-panel');
  for (const ahead of [startAhead, endAhead]) {
    const dayButton = panel.getByRole('button', { name: dayLabel(ahead) });
    for (let i = 0; i < 2 && !(await dayButton.isVisible()); i++) {
      await panel.getByRole('button', { name: 'Go to the Next Month' }).click();
    }
    await dayButton.click();
  }
}

/** Creates an outing three days from now and returns its page URL path. */
export async function createOuting(page: Page, name: string): Promise<string> {
  await page.getByRole('link', { name: 'New outing' }).click();
  await page.getByLabel('Outing name').fill(name);
  // The time zone is filled in after the page loads.
  await expect(page.getByLabel('Time zone')).not.toHaveValue('');
  await page.locator('#when').click();
  await pickDays(page, 3, 3);
  await page.locator('#start-time').fill('10:00');
  await page.locator('#end-time').fill('16:00');
  await page.locator('#when-panel').getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Save outing' }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
  return new URL(page.url()).pathname;
}
