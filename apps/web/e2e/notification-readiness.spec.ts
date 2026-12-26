import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { settle, summarise } from './landing-checks';
import { createOuting, signInAsNewOrganizer } from './organizer-helpers';

// Throttle budget, per Playwright project (mobile and desktop are both Desktop Chrome, so this
// spec runs in each; there is no other browser engine):
// - sign-in: 1 organizer. The API allows 20 per IP per 15 minutes, shared with every organizer
//   spec, so across both projects this spec uses 2 of those 20.
// - join: 2 guests. The API allows 30 per IP per 15 minutes; across both projects 4 of 30.
// - notification routes: about 5 calls (save, test, confirm, unavailable, plus reads). The API
//   allows 30 per IP per 15 minutes on all of them; across both projects about 10 of 30.
// The API runs with PUSH_PROVIDER=fake (set in playwright.config.ts), so no push service is called.
const POLL_WAIT = { timeout: 25_000 };

async function expectNoAxeViolations(page: Page, label: string): Promise<void> {
  await settle(page);
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(summarise(results.violations), label).toEqual([]);
}

/** Stubs the browser's push APIs before any page script runs. */
async function stubPush(context: BrowserContext, permission: 'granted' | 'denied'): Promise<void> {
  await context.addInitScript(
    ({ permission: perm, id }) => {
      const bytes = (n: number) => new Uint8Array(n).fill(7).buffer;
      let current: unknown = null;
      const subscription = {
        endpoint: `https://fcm.googleapis.com/fcm/send/e2e-${id}`,
        getKey: (name: string) => (name === 'p256dh' ? bytes(65) : bytes(16)),
      };
      const registration = {
        pushManager: {
          subscribe: async () => (current = subscription),
          getSubscription: async () => current,
        },
      };
      Object.defineProperty(window.Notification, 'permission', { get: () => perm });
      window.Notification.requestPermission = async () => perm;
      Object.defineProperty(navigator.serviceWorker, 'register', {
        value: async () => registration,
      });
      Object.defineProperty(navigator.serviceWorker, 'ready', {
        get: () => Promise.resolve(registration),
      });
    },
    { permission, id: Math.random().toString(36).slice(2, 10) },
  );
}

async function joinAndWaitForApproval(
  page: Page,
  organizer: Page,
  inviteUrl: string,
  name: string,
): Promise<void> {
  await page.goto(inviteUrl);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Ask to join' }).click();
  await expect(page.getByRole('heading', { name: /Waiting for .* to approve you/ })).toBeVisible();
  await organizer.getByRole('button', { name: `Approve ${name}` }).click(POLL_WAIT);
  await expect(page.getByRole('heading', { name: 'Notifications' })).toBeVisible(POLL_WAIT);
}

test('guests set up notifications and the organizer sees Ready and Unavailable', async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(240_000);
  const viewport = testInfo.project.use.viewport ?? { width: 1280, height: 800 };

  // Organizer: sign in, create and pay for an outing, make an invite link.
  await signInAsNewOrganizer(page);
  await createOuting(page, 'Notification outing');
  await page.getByRole('button', { name: /^Pay C\$/ }).click();
  await expect(page.getByRole('heading', { name: 'Test checkout' })).toBeVisible();
  await page.getByRole('button', { name: 'Pay', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Payment confirmed' })).toBeVisible();
  await page.getByRole('link', { name: 'Go to my outing' }).click();
  await page.getByRole('button', { name: 'Create invite link' }).click();
  const linkField = page.getByLabel('Invite link');
  await expect(linkField).toHaveValue(/\/join#/);
  const inviteUrl = await linkField.inputValue();
  await expect(
    page.getByText('Notifications: 0 ready, 1 not confirmed, 0 unavailable.'),
  ).toBeVisible();

  // Guest one: permission granted, so the card walks through Turn on, Send a test, It arrived.
  const samContext = await browser.newContext({ viewport });
  const leeContext = await browser.newContext({ viewport });
  try {
    await stubPush(samContext, 'granted');
    const sam = await samContext.newPage();
    await joinAndWaitForApproval(sam, page, inviteUrl, 'Sam');
    await expect(sam.getByRole('button', { name: 'Turn on notifications' })).toBeVisible();
    await expectNoAxeViolations(sam, 'guest card: not set up');

    await sam.getByRole('button', { name: 'Turn on notifications' }).click();
    await expect(sam.getByRole('button', { name: 'Send a test notification' })).toBeVisible();
    await expectNoAxeViolations(sam, 'guest card: send a test');

    await sam.getByRole('button', { name: 'Send a test notification' }).click();
    await expect(sam.getByText('Did the test notification arrive?')).toBeVisible();
    await expectNoAxeViolations(sam, 'guest card: awaiting answer');

    await sam.getByRole('button', { name: 'It arrived' }).click();
    // Once ready, the card folds to one row; opening it shows the full card.
    const notificationsFold = sam.getByRole('button', { name: /^Notifications/ });
    await expect(notificationsFold).toContainText('Notifications on');
    await expect(sam.getByText(/Test notification confirmed/)).toBeHidden();
    await expectNoAxeViolations(sam, 'guest card: ready, folded');
    await notificationsFold.click();
    await expect(sam.getByText(/Test notification confirmed/)).toBeVisible();
    await expectNoAxeViolations(sam, 'guest card: ready, open');

    // Organizer: the count and Sam's badge update within the poll interval.
    await expect(
      page.getByText('Notifications: 1 ready, 1 not confirmed, 0 unavailable.'),
    ).toBeVisible(POLL_WAIT);

    // Guest two: notifications blocked, so they say they can't get them.
    await stubPush(leeContext, 'denied');
    const lee = await leeContext.newPage();
    await joinAndWaitForApproval(lee, page, inviteUrl, 'Lee');
    await expect(lee.getByText(/Notifications are blocked for Rallvo/)).toBeVisible();
    await expectNoAxeViolations(lee, 'guest card: blocked');
    await lee.getByRole('button', { name: "I can't get Rallvo notifications" }).click();
    await expect(lee.getByText("You said you can't get Rallvo notifications.")).toBeVisible();
    await expectNoAxeViolations(lee, 'guest card: unavailable');

    await expect(
      page.getByText('Notifications: 1 ready, 1 not confirmed, 1 unavailable.'),
    ).toBeVisible(POLL_WAIT);
    // No axe run on the organizer's Adults list: 2a's "Make <name> co-organizer" buttons fail
    // label-content-name-mismatch (visible text "Make co-organizer"), which this phase leaves alone.
  } finally {
    await samContext.close();
    await leeContext.close();
  }
});
