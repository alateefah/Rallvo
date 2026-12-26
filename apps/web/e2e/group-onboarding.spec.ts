import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { settle, summarise } from './landing-checks';
import { createOuting, signInAsNewOrganizer } from './organizer-helpers';

// One signed-in organizer per project keeps within the API's sign-in throttle (20 per IP per 15
// minutes, shared with the other organizer specs). The join throttle is 10 per 15 minutes per IP.
const POLL_WAIT = { timeout: 20_000 };

async function expectNoAxeViolations(page: Page, label: string): Promise<void> {
  await settle(page);
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(summarise(results.violations), label).toEqual([]);
}

test('an organizer invites an adult, approves them, adds a child and removes the adult', async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(180_000);
  const viewport = testInfo.project.use.viewport ?? { width: 1280, height: 800 };

  // Organizer: sign in, create the outing and pay with the fake provider.
  await signInAsNewOrganizer(page);
  await createOuting(page, 'Group outing');
  await page.getByRole('button', { name: /^Pay C\$/ }).click();
  await expect(page.getByRole('heading', { name: 'Test checkout' })).toBeVisible();
  await page.getByRole('button', { name: 'Pay', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Payment confirmed' })).toBeVisible();
  await page.getByRole('link', { name: 'Go to my outing' }).click();
  await expect(page).toHaveURL(/#group$/);

  // Create the invite link and read it from the field.
  await page.getByRole('button', { name: 'Create invite link' }).click();
  const linkField = page.getByLabel('Invite link');
  await expect(linkField).toHaveValue(/\/join#/);
  const inviteUrl = await linkField.inputValue();
  await expect(page.getByRole('heading', { name: 'Adults', exact: true })).toBeVisible();
  await expectNoAxeViolations(page, 'organizer Group section');

  // Guest: a second browser context with no cookies opens the link and asks to join.
  const guestContext = await browser.newContext({ viewport });
  try {
    const guest = await guestContext.newPage();
    await guest.goto(inviteUrl);
    await expect(
      guest.getByRole('heading', { name: /invited you to an outing on Rallvo/ }),
    ).toBeVisible();
    await expectNoAxeViolations(guest, '/join');
    await guest.getByLabel('Your name').fill('Sam');
    await guest.getByRole('button', { name: 'Ask to join' }).click();
    await expect(
      guest.getByRole('heading', { name: 'Waiting for Test Organizer to approve you' }),
    ).toBeVisible();
    await expectNoAxeViolations(guest, 'waiting screen');

    // Organizer: Sam shows up within the poll interval, and is approved.
    await expect(page.getByText('Sam', { exact: true })).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Approve Sam' }).click();

    // Guest: sees the group.
    await expect(guest.getByRole('heading', { name: 'Group outing' })).toBeVisible(POLL_WAIT);
    await expectNoAxeViolations(guest, 'approved guest page');

    // Organizer makes Sam a co-organizer; a third person asks to join and Sam approves them.
    await page.getByRole('button', { name: 'Make Sam co-organizer' }).click();
    await expect(page.getByRole('button', { name: 'Remove Sam as co-organizer' })).toBeVisible();
    const leeContext = await browser.newContext({ viewport });
    try {
      const lee = await leeContext.newPage();
      await lee.goto(inviteUrl);
      await lee.getByLabel('Your name').fill('Lee');
      await lee.getByRole('button', { name: 'Ask to join' }).click();
      await expect(
        lee.getByRole('heading', { name: /Waiting for .* to approve you/ }),
      ).toBeVisible();
      // Sam's page picks up the co-organizer controls, then shows and approves Lee's request.
      await guest.getByRole('button', { name: 'Approve Lee' }).click({ timeout: 25_000 });
      await expect(page.getByText('Lee', { exact: true })).toBeVisible(POLL_WAIT);
      await expect(lee.getByRole('heading', { name: 'Group outing' })).toBeVisible(POLL_WAIT);
    } finally {
      await leeContext.close();
    }

    // Organizer adds a child with Sam as guardian.
    await page.getByRole('button', { name: 'Add a child' }).click();
    await page.getByLabel('Name', { exact: true }).fill('Mia');
    await page.getByLabel('Age range (optional)').selectOption({ label: '6–8' });
    await page.getByLabel('Guardian', { exact: true }).selectOption({ label: 'Sam' });
    await page.getByLabel('Sam agreed to add this child').check();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Guardian: Sam')).toBeVisible();

    // Guest sees Mia.
    // Mia also shows on the pill and panel, so look in the Group fold's list.
    await expect(
      guest.getByRole('region', { name: 'Group' }).getByText('Mia', { exact: true }),
    ).toBeVisible(POLL_WAIT);

    // Organizer removes Sam; the guest is told, and Mia needs a new guardian.
    await page.getByRole('button', { name: 'Remove Sam', exact: true }).click();
    await page.getByRole('button', { name: 'Remove', exact: true }).click();
    await expect(guest.getByText("You're no longer in this group.")).toBeVisible(POLL_WAIT);
    await expect(page.getByText('Choose a guardian')).toBeVisible();
    await expect(page.locator('#group').getByText('Mia', { exact: true })).toBeVisible();
  } finally {
    await guestContext.close();
  }
});
