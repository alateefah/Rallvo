import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { settle, summarise } from './landing-checks';
import { createOuting, signInAsNewOrganizer } from './organizer-helpers';

// Throttle budget. This spec runs in the mobile project only (390 px, Desktop Chrome; there is no
// other browser engine):
// - sign-in: 1 organizer. The API allows 20 per IP per 15 minutes, shared with every organizer
//   spec. The other specs use 19 across both projects, so running here in both would exceed 20.
// - join: 1 guest. The API allows 30 per IP per 15 minutes.
// Coordination writes are limited per participant (30 a minute), far above what this flow does.
const POLL_WAIT = { timeout: 25_000 };

// Scoped to the dashboard: the rest of the page is covered by the group-onboarding spec.
async function expectNoAxeViolations(page: Page, label: string): Promise<void> {
  await settle(page);
  const results = await new AxeBuilder({ page })
    .include('#right-now-title')
    .include('section[aria-labelledby="right-now-title"]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(summarise(results.violations), label).toEqual([]);
}

test('the Right now dashboard: report, ask, reply and mark sorted', async ({
  page,
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'Uses the last of the per-IP sign-in budget.');
  test.setTimeout(240_000);
  const viewport = testInfo.project.use.viewport ?? { width: 1280, height: 800 };
  const mobile = { width: 390, height: 844 };

  // Organizer: sign in, create the outing, pay with the fake provider and create the invite.
  await signInAsNewOrganizer(page);
  await createOuting(page, 'Coordination outing');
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
    await expect(guest.getByRole('heading', { name: 'Coordination outing' })).toBeVisible(
      POLL_WAIT,
    );

    // Adults-only group updates (no children yet): the organizer posts, Sam replies with a note.
    const orgBoard = page.getByRole('region', { name: 'Right now' });
    const guestBoard = guest.getByRole('region', { name: 'Right now' });
    await guest.setViewportSize(mobile);
    await orgBoard.getByRole('button', { name: 'Post a new update' }).click();
    await orgBoard.getByLabel('Your update').fill('Meet at the main gate at 3');
    await orgBoard.getByRole('button', { name: 'Post update', exact: true }).click();
    const orgUpdate = orgBoard.getByTestId(/^update-/);
    await expect(orgUpdate.getByText(/Meet at the main gate at 3/)).toBeVisible();

    const guestUpdate = guestBoard.getByTestId(/^update-/);
    await expect(guestUpdate.getByText(/Meet at the main gate at 3/)).toBeVisible(POLL_WAIT);
    await guestUpdate.getByRole('button', { name: 'Reply', exact: true }).click();
    await guestUpdate.getByRole('button', { name: "I'm in" }).click();
    await guestUpdate.getByLabel('Add a note (optional)').fill('Saving seats');
    await guestUpdate.getByRole('button', { name: 'Send', exact: true }).click();

    // The organizer's people card for Sam shows the reply and the note.
    const samCard = orgBoard
      .getByRole('list', { name: 'People' })
      .getByRole('listitem')
      .filter({ hasText: 'Sam' });
    await expect(samCard.getByText("I'm in", { exact: true })).toBeVisible(POLL_WAIT);
    await expect(samCard.getByText('Saving seats')).toBeVisible();
    await expectNoAxeViolations(page, 'organizer Now tab with an update and a reply');

    // Both Activity tabs list the update and the reply, and pass axe at 390 px.
    for (const [who, user, board] of [
      ['organizer', page, orgBoard],
      ['guest', guest, guestBoard],
    ] as const) {
      await board.getByRole('tab', { name: 'Activity' }).click();
      const panel = board.getByRole('tabpanel', { name: 'Activity' });
      await expect(board.getByRole('tabpanel', { name: 'Now' })).toBeHidden();
      await expect(board.getByTestId(/^update-/)).toBeHidden();
      await expect(panel.getByText(/posted an update/)).toBeVisible(POLL_WAIT);
      await expect(panel.getByText('Meet at the main gate at 3')).toBeVisible();
      await expect(panel.getByText(/: I'm in/)).toBeVisible(POLL_WAIT);
      await expect(panel.getByText('Saving seats')).toBeVisible();
      await expectNoAxeViolations(user, `${who} Activity tab at 390px`);
      await board.getByRole('tab', { name: 'Now' }).click();
    }

    // Organizer adds Mia with Sam as guardian.
    await page.getByRole('button', { name: 'Add a child' }).click();
    await page.getByLabel('Name', { exact: true }).fill('Mia');
    await page.getByLabel('Guardian', { exact: true }).selectOption({ label: 'Sam' });
    await page.getByLabel('Sam agreed to add this child').check();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Guardian: Sam')).toBeVisible();

    await expect(orgBoard.getByTestId(/^status-/)).toHaveText('No update yet', POLL_WAIT);
    await expectNoAxeViolations(page, 'organizer dashboard');

    // Guest taps With me now, place "By the steps".
    const guestMia = guestBoard.getByTestId(/^child-/).first();
    await expect(guestMia).toBeVisible(POLL_WAIT);
    await guestMia.getByRole('button', { name: 'With me now' }).click();
    await guestMia.getByLabel('Where? (optional)').fill('By the steps');
    await guestMia.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(guestMia.getByTestId(/^status-/)).toHaveText('With you');

    // Organizer sees it within the poll interval.
    await expect(orgBoard.getByTestId(/^status-/)).toHaveText('With Sam', {
      timeout: 10_000,
    });

    // Organizer asks "Where is Mia?" with some text.
    const orgChild = orgBoard.getByTestId(/^child-/).first();
    await orgChild.getByRole('button', { name: 'Ask: where is Mia?' }).click();
    await orgChild.getByLabel('Your question (optional)').fill('Is she at the pool?');
    await orgChild.getByRole('button', { name: 'Ask everyone', exact: true }).click();
    const orgQuestion = orgBoard.getByTestId(/^question-/).first();
    await expect(orgQuestion.getByText('Is she at the pool?', { exact: true })).toBeVisible();
    await expect(orgQuestion.getByText(/0 of 1 replied/)).toBeVisible();

    // Guest sees the question at 390 px, passes axe, and replies "Checking".
    await guest.setViewportSize(mobile);
    const guestQuestion = guestBoard.getByTestId(/^question-/).first();
    await expect(guestQuestion.getByText('Is she at the pool?', { exact: true })).toBeVisible(
      POLL_WAIT,
    );
    await expectNoAxeViolations(guest, 'guest dashboard with an open question at 390px');
    // The question is a compact card: Reply opens its rows.
    await guestQuestion.getByRole('button', { name: 'Reply', exact: true }).click();
    await guestQuestion.getByRole('button', { name: 'Checking' }).click();
    await guestQuestion.getByRole('button', { name: 'Send', exact: true }).click();

    // Organizer: 1 of 1 replied; Mark as sorted is disabled until someone says they are with Mia.
    await expect(orgQuestion.getByText(/1 of 1 replied/)).toBeVisible(POLL_WAIT);
    await expect(orgQuestion.getByRole('button', { name: 'Mark as sorted' })).toBeDisabled();
    await expect(orgQuestion.getByText('Someone needs to tap With me now first.')).toBeVisible();

    // Guest replies "With me now"; the organizer can then mark it sorted.
    await guestQuestion.getByRole('button', { name: 'With me now' }).click();
    await guestQuestion.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(orgQuestion.getByRole('button', { name: 'Mark as sorted' })).toBeEnabled(
      POLL_WAIT,
    );
    await orgQuestion.getByRole('button', { name: 'Mark as sorted' }).click();

    // Both see the outcome.
    await expect(orgBoard.getByText('Sorted: with Sam').first()).toBeVisible();
    await expect(guestBoard.getByText('Sorted: with Sam').first()).toBeVisible(POLL_WAIT);
  } finally {
    await guestContext.close();
  }
});
