import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { settle, summarise } from './landing-checks';
import { pickDays, signInAsNewOrganizer } from './organizer-helpers';

// Throttle budget. Mobile project only (390 px):
// - sign-in: 1 organizer (the API allows 20 per IP per 15 minutes, shared with every organizer
//   spec; this spec runs once, like alerts.spec.ts and coordination.spec.ts).
// - join: 1 guest (30 per IP per 15 minutes).
// An outing can only be created to start 5 minutes or more from now, and only a running outing
// can be ended, so the test creates one that starts in about 7 minutes and waits for the start.
const POLL_WAIT = { timeout: 25_000 };
const START_LEAD_MS = 7 * 60_000;
const RUN_MS = 2 * 3_600_000;

const two = (n: number): string => String(n).padStart(2, '0');
const timeOf = (d: Date): string => `${two(d.getHours())}:${two(d.getMinutes())}`;
/** Whole calendar days between today and `d`, in the browser's (and this machine's) time zone. */
const daysFromToday = (d: Date): number => {
  const day = (x: Date) => Date.UTC(x.getFullYear(), x.getMonth(), x.getDate());
  return Math.round((day(d) - day(new Date())) / 86_400_000);
};

/** Creates an outing that starts in about seven minutes and runs for two hours. */
async function createOutingStartingSoon(page: Page, name: string): Promise<string> {
  const start = new Date(Date.now() + START_LEAD_MS);
  const end = new Date(start.getTime() + RUN_MS);
  await page.getByRole('link', { name: 'New outing' }).click();
  await page.getByLabel('Outing name').fill(name);
  await expect(page.getByLabel('Time zone')).not.toHaveValue('');
  await page.locator('#when').click();
  await pickDays(page, daysFromToday(start), daysFromToday(end));
  await page.locator('#start-time').fill(timeOf(start));
  await page.locator('#end-time').fill(timeOf(end));
  await page.locator('#when-panel').getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Save outing' }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
  return new URL(page.url()).pathname;
}

async function addChild(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'Add a child' }).click();
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Guardian', { exact: true }).selectOption({ label: 'Sam' });
  await page.getByLabel('Sam agreed to add this child').check();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
}

async function pick(board: Locator, name: string): Promise<Locator> {
  await board.getByRole('button', { name: new RegExp(`^${name}`) }).click();
  const panel = board.getByTestId(/^child-/);
  await expect(panel.getByRole('heading', { name })).toBeVisible();
  return panel;
}

test('ending early closes the group; the report, PDF, feedback and delete work', async ({
  page,
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'Uses the last of the per-IP sign-in budget.');
  test.setTimeout(900_000);
  const viewport = testInfo.project.use.viewport ?? { width: 390, height: 844 };

  await signInAsNewOrganizer(page);
  const outingPath = await createOutingStartingSoon(page, 'Closure outing');
  await page.getByRole('button', { name: /^Pay C\$/ }).click();
  await page.getByRole('button', { name: 'Pay', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Payment confirmed' })).toBeVisible();
  await page.getByRole('link', { name: 'Go to my outing' }).click();
  await expect(page).toHaveURL(/#group$/);
  await page.getByRole('button', { name: 'Create invite link' }).click();
  const linkField = page.getByLabel('Invite link');
  await expect(linkField).toHaveValue(/\/join#/);
  const inviteUrl = await linkField.inputValue();

  const guestContext = await browser.newContext({ viewport });
  try {
    const guest = await guestContext.newPage();
    await guest.goto(inviteUrl);
    await guest.getByLabel('Your name').fill('Sam');
    await guest.getByRole('button', { name: 'Ask to join' }).click();
    await expect(page.getByText('Sam', { exact: true })).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Approve Sam' }).click();
    await expect(guest.getByRole('heading', { name: 'Closure outing' })).toBeVisible(POLL_WAIT);
    await addChild(page, 'Mia');

    // The guest raises an alert that nobody closes before the end.
    const guestBoard = guest.getByRole('region', { name: 'Right now' });
    await expect(guestBoard.getByRole('button', { name: /^Mia/ })).toBeVisible(POLL_WAIT);
    const guestMia = await pick(guestBoard, 'Mia');
    await guestMia.getByRole('button', { name: 'Urgent alert', exact: true }).click();
    await guestMia.getByRole('button', { name: 'Send urgent alert' }).click();
    const orgBoard = page.getByRole('region', { name: 'Right now' });
    await expect(
      orgBoard
        .getByTestId(/^alert-/)
        .first()
        .getByRole('heading', { name: 'Urgent alert: Mia' }),
    ).toBeVisible(POLL_WAIT);

    // Wait for the start; only a running outing shows End outing now (in Outing details).
    const details = page.getByRole('button', { name: /^Outing details/ });
    const endRow = page.getByRole('button', { name: 'End outing now' });
    await expect(async () => {
      await page.goto(outingPath);
      await details.click();
      await expect(endRow).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 600_000, intervals: [15_000] });

    await endRow.click();
    await expect(page.getByText(/Ending closes the group for everyone now/)).toBeVisible();
    await page.getByRole('button', { name: 'End outing', exact: true }).click();
    await expect(endRow).toBeHidden(POLL_WAIT);

    // The guest page now says the outing is over.
    await guest.reload();
    await expect(guest.getByText('This outing has ended. The group is closed.')).toBeVisible(
      POLL_WAIT,
    );

    // The organizer opens the report.
    await page.getByRole('link', { name: 'View report' }).click();
    await expect(page).toHaveURL(/\/outings\/[^/]+\/report$/);
    await expect(page.getByRole('heading', { name: 'Outing report' })).toBeVisible();
    await expect(page.getByText(/^Available until /)).toBeVisible();
    await expect(
      page.getByText('Alerts: 0 reunited, 0 raised by mistake, 1 unresolved'),
    ).toBeVisible();
    await expect(page.getByText('Recorded as unresolved when the outing closed')).toBeVisible();
    await expect(page.getByText(/Ended early by the organizer/).first()).toBeVisible();
    await expect(page.getByRole('note')).toContainText(
      "Everything here was reported by participants in Rallvo. It is not independently verified. Rallvo can't revoke copies you download.",
    );

    await settle(page);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(summarise(results.violations), 'report page at 390px').toEqual([]);

    // The PDF downloads under a fixed name, with no outing name in it.
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name: 'Download PDF' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('rallvo-report.pdf');

    // Feedback.
    await page.getByRole('radio', { name: 'Went well' }).check();
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText('Thanks. This helps us improve Rallvo.')).toBeVisible();

    // Delete now: the outing page shows the report as deleted, with the day.
    await page.getByRole('button', { name: 'Delete report now' }).click();
    await page.getByRole('button', { name: 'Delete now' }).click();
    await expect(page).toHaveURL(new RegExp(`${outingPath}$`), POLL_WAIT);
    await expect(page.getByText(/^Report deleted on /)).toBeVisible(POLL_WAIT);
    await expect(page.getByRole('link', { name: 'View report' })).toBeHidden();
  } finally {
    await guestContext.close();
  }
});
