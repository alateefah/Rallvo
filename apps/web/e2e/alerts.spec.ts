import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { settle, summarise } from './landing-checks';
import { createOuting, signInAsNewOrganizer } from './organizer-helpers';

// Throttle budget. Mobile project only (390 px):
// - sign-in: 1 organizer (the API allows 20 per IP per 15 minutes, shared with every organizer
//   spec; the other specs use 19 across both projects, so this one runs once, like
//   coordination.spec.ts).
// - join: 1 guest (30 per IP per 15 minutes).
const POLL_WAIT = { timeout: 25_000 };

async function addChild(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'Add a child' }).click();
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Guardian', { exact: true }).selectOption({ label: 'Sam' });
  await page.getByLabel('Sam agreed to add this child').check();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText(`${name}`, { exact: true }).first()).toBeVisible();
}

/** Picks a child's pill and returns the panel (the rows are inside it). */
async function pick(board: Locator, name: string): Promise<Locator> {
  await board.getByRole('button', { name: new RegExp(`^${name}`) }).click();
  const panel = board.getByTestId(/^child-/);
  await expect(panel.getByRole('heading', { name })).toBeVisible();
  return panel;
}

test('urgent alert, reunion, and a report that waits while offline', async ({
  page,
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'Uses the last of the per-IP sign-in budget.');
  test.setTimeout(300_000);
  const viewport = testInfo.project.use.viewport ?? { width: 390, height: 844 };

  await signInAsNewOrganizer(page);
  await createOuting(page, 'Alerts outing');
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
    // The Group fold is open by default while there are no children: approve and add in place.
    await expect(page.getByRole('button', { name: /^Group/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await expect(page.getByRole('button', { name: /^Outing details/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await expect(page.getByText('Sam', { exact: true })).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Approve Sam' }).click();
    await expect(guest.getByRole('heading', { name: 'Alerts outing' })).toBeVisible(POLL_WAIT);
    await addChild(page, 'Mia');
    await addChild(page, 'Leo');

    const orgBoard = page.getByRole('region', { name: 'Right now' });
    const guestBoard = guest.getByRole('region', { name: 'Right now' });
    await expect(orgBoard.getByRole('button', { name: /^Mia/ })).toBeVisible(POLL_WAIT);
    await expect(guestBoard.getByRole('button', { name: /^Mia/ })).toBeVisible(POLL_WAIT);

    // Guest raises an alert on Mia with a note: pill, then the Urgent alert row, then send.
    const guestMia = await pick(guestBoard, 'Mia');
    await guestMia.getByRole('button', { name: 'Urgent alert', exact: true }).click();
    await guestMia.getByLabel("What's happening? (optional)").fill('Not at the pool steps');
    await guestMia.getByRole('button', { name: 'Send urgent alert' }).click();

    // The organizer sees the card, the guidance and a notification label for someone asked.
    const orgAlert = orgBoard.getByTestId(/^alert-/).first();
    await expect(orgAlert.getByRole('heading', { name: 'Urgent alert: Mia' })).toBeVisible(
      POLL_WAIT,
    );
    await expect(orgAlert.getByTestId('urgent-help')).toContainText('tell a lifeguard');
    await expect(orgAlert.getByText('Not at the pool steps')).toBeVisible();
    await expect(orgAlert.getByText('Notifications not set up')).toBeVisible({ timeout: 15_000 });

    // Organizer responds "I'm checking"; the reunion button is disabled for them.
    await orgAlert.getByRole('button', { name: "I'm checking" }).click();
    await expect(orgAlert.getByText("Sent: I'm checking")).toBeVisible();
    await expect(
      orgAlert.getByRole('button', { name: 'Confirm in-person reunion' }),
    ).toBeDisabled();

    // Guest sees the card, passes axe at 390 px, taps "I'm with them" and confirms the reunion.
    const guestAlert = guestBoard.getByTestId(/^alert-/).first();
    await expect(guestAlert.getByRole('heading', { name: 'Urgent alert: Mia' })).toBeVisible();
    await settle(guest);
    const results = await new AxeBuilder({ page: guest })
      .include('[data-testid^="alert-"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(summarise(results.violations), 'alert card at 390px').toEqual([]);

    await guestAlert.getByRole('button', { name: "I'm with them" }).click();
    await guestAlert.getByRole('button', { name: 'Send', exact: true }).click();
    const confirm = guestAlert.getByRole('button', { name: 'Confirm in-person reunion' });
    await expect(confirm).toBeEnabled(POLL_WAIT);
    await confirm.click();

    await expect(orgBoard.getByText('Reunited: with Sam').first()).toBeVisible(POLL_WAIT);
    await expect(guestBoard.getByText('Reunited: with Sam').first()).toBeVisible();

    // Offline: "I can see them" on Leo waits, then goes out when the connection returns.
    const guestLeo = await pick(guestBoard, 'Leo');
    await guestContext.setOffline(true);
    await guestLeo.getByRole('button', { name: 'I can see them', exact: true }).click();
    await guestLeo.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(guest.getByText('Waiting to send (1)')).toBeVisible(POLL_WAIT);

    await guestContext.setOffline(false);
    await expect(guest.getByText('Waiting to send (1)')).toBeHidden(POLL_WAIT);
    const orgLeo = await pick(orgBoard, 'Leo');
    await expect(orgLeo.getByTestId(/^status-/)).toHaveText('Sam can see them', POLL_WAIT);
  } finally {
    await guestContext.close();
  }
});
