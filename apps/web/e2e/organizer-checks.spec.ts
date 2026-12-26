import AxeBuilder from '@axe-core/playwright';
import { randomUUID } from 'node:crypto';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { settle, summarise } from './landing-checks';
import { createOuting, pickDays, signInAsNewOrganizer } from './organizer-helpers';

type Size = { width: number; height: number };
const PHONE: Size = { width: 390, height: 844 };
const DESKTOP: Size = { width: 1280, height: 800 };
const TINY: Size = { width: 320, height: 640 };

type Storage = Awaited<ReturnType<BrowserContext['storageState']>>;

// These tests run in order, in one worker, on one shared signed-in session and one shared outing:
// the API allows 20 sign-in requests per IP per 15 minutes, so signing in per test would be
// throttled. The axe test pays for that outing, so it must stay last.
//
// The API allows 20 sign-in requests per IP per 15 minutes, and the payment spec uses 10 of them
// across both projects. So this file signs in once per project, shares that session, and runs in
// order within one worker.
test.describe.configure({ mode: 'default' });

let session: Storage;
let outingPath: string;

test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signInAsNewOrganizer(page);
  outingPath = await createOuting(page, 'Shared outing');
  session = await context.storageState();
  await context.close();
});

async function openPage(
  browser: Browser,
  size: Size,
  options: { signedIn?: boolean; reducedMotion?: boolean } = {},
): Promise<Page> {
  const context = await browser.newContext({
    viewport: size,
    ...(options.signedIn ? { storageState: session } : {}),
    ...(options.reducedMotion ? { reducedMotion: 'reduce' as const } : {}),
  });
  return context.newPage();
}

async function axeViolations(page: Page) {
  await settle(page);
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  return summarise(results.violations);
}

/** Opens the When panel on the new-outing form and picks a range, leaving the panel open. */
async function openWhenWithRange(page: Page): Promise<void> {
  await page.goto('/outings');
  await page.getByRole('link', { name: 'New outing' }).click();
  await page.getByLabel('Outing name').fill('Check outing');
  await expect(page.getByLabel('Time zone')).not.toHaveValue('');
  await page.locator('#when').click();
  await pickDays(page, 3, 4);
}

/** Counts elements with a box-shadow after moving the mouse away and blurring. */
async function shadowCount(page: Page): Promise<number> {
  await page.mouse.move(0, 0);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await settle(page);
  return page.evaluate(
    () =>
      Array.from(document.querySelectorAll('*')).filter(
        (el) => getComputedStyle(el).boxShadow !== 'none',
      ).length,
  );
}

test('the header is sticky and Pricing lands below it', async ({ browser }) => {
  const page = await openPage(browser, DESKTOP);
  await page.goto('/');
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const nav = page.getByRole('navigation', { name: 'Site' });
  await expect(nav).toBeVisible();
  expect((await nav.boundingBox())?.y).toBe(0);

  await nav.getByRole('link', { name: 'Pricing' }).click();
  await page.waitForURL(/#pricing$/);
  const heading = page.locator('#pricing h2, #pricing h1').first();
  let previous = -1;
  await expect
    .poll(async () => {
      const top = (await heading.boundingBox())!.y;
      const stable = top === previous;
      previous = top;
      return stable;
    })
    .toBe(true);
  const navBox = (await nav.boundingBox())!;
  const headingTop = (await page.locator('#pricing h2, #pricing h1').first().boundingBox())!.y;
  expect(headingTop).toBeGreaterThanOrEqual(navBox.y + navBox.height);
  // The section lands one scroll-padding (7rem = 112px) from the top, not twice that.
  const sectionTop = (await page.locator('#pricing').boundingBox())!.y;
  expect(Math.abs(sectionTop - 112)).toBeLessThanOrEqual(4);
  await page.context().close();
});

test('footer shows on sign-in and demo without the photo credit, and not on /outings', async ({
  browser,
}) => {
  const page = await openPage(browser, DESKTOP);
  for (const path of ['/sign-in', '/demo']) {
    await page.goto(path);
    await expect(page.getByRole('contentinfo')).toBeVisible();
    await expect(page.getByText('Pool photograph')).toHaveCount(0);
  }
  await page.context().close();

  const signedIn = await openPage(browser, DESKTOP, { signedIn: true });
  await signedIn.goto('/outings');
  await expect(signedIn.getByRole('heading', { name: 'My outings' })).toBeVisible();
  await expect(signedIn.getByRole('contentinfo')).toHaveCount(0);
  await signedIn.context().close();
});

test('no horizontal scroll at 320px', async ({ browser }) => {
  const width = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth);
  const out = await openPage(browser, TINY);
  await out.goto('/sign-in');
  await settle(out);
  expect(await width(out), 'sign-in').toBeLessThanOrEqual(320);
  await out.context().close();

  const page = await openPage(browser, TINY, { signedIn: true });
  await page.goto('/outings');
  await settle(page);
  expect(await width(page), 'list').toBeLessThanOrEqual(320);
  await openWhenWithRange(page);
  await settle(page);
  expect(await width(page), 'When panel').toBeLessThanOrEqual(320);
  await page.context().close();
});

test('exactly one box-shadow on matted screens, none on check-email and the empty list', async ({
  browser,
}, testInfo) => {
  // Uses a fixed desktop viewport in both projects, so one run is enough. Skipping the mobile run
  // frees 2 of the 20 per-IP sign-in requests for the coordination spec.
  test.skip(testInfo.project.name === 'mobile', 'Same viewport in both projects.');
  const out = await openPage(browser, DESKTOP);
  await out.goto('/sign-in');
  expect(await shadowCount(out), 'sign-in').toBe(1);
  await out.getByLabel('Email').fill(`organizer-${randomUUID()}@example.test`);
  await out.getByRole('button', { name: 'Email me a sign-in link' }).click();
  await expect(out.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  expect(await shadowCount(out), 'check-email').toBe(0);
  await out.context().close();

  const fresh = await openPage(browser, DESKTOP);
  await signInAsNewOrganizer(fresh);
  expect(await shadowCount(fresh), 'empty list').toBe(0);
  await fresh.context().close();

  const page = await openPage(browser, DESKTOP, { signedIn: true });
  await page.goto('/outings');
  await expect(page.getByText('Shared outing')).toBeVisible();
  expect(await shadowCount(page), 'list').toBe(1);
  await page.goto(outingPath);
  await expect(page.getByRole('heading', { name: 'Shared outing' })).toBeVisible();
  expect(await shadowCount(page), 'outing page').toBe(1);
  await openWhenWithRange(page);
  expect(await shadowCount(page), 'open When panel').toBe(1);
  await page.context().close();
});

test('the When trigger and a calendar day show a focus outline', async ({ browser }) => {
  const page = await openPage(browser, DESKTOP, { signedIn: true });
  await page.goto('/outings');
  await page.getByRole('link', { name: 'New outing' }).click();
  await expect(page.getByLabel('Time zone')).not.toHaveValue('');
  const focusedOutline = () =>
    page.evaluate(() => getComputedStyle(document.activeElement as Element).outlineStyle);

  for (let i = 0; i < 12 && (await page.evaluate(() => document.activeElement?.id)) !== 'when'; i++)
    await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.id)).toBe('when');
  expect(await focusedOutline(), 'When trigger').not.toBe('none');

  await page.keyboard.press('Enter');
  await expect(page.locator('#when-panel')).toBeVisible();
  const onDay = () => page.evaluate(() => !!document.activeElement?.closest('td'));
  for (let i = 0; i < 12 && !(await onDay()); i++) await page.keyboard.press('Tab');
  expect(await onDay(), 'tabbed into a day').toBe(true);
  expect(await focusedOutline(), 'calendar day').not.toBe('none');
  await page.context().close();
});

test('a focused invalid field lands below the sticky header', async ({ browser }) => {
  const page = await openPage(browser, PHONE, { signedIn: true });
  await page.goto('/outings');
  await page.getByRole('link', { name: 'New outing' }).click();
  await expect(page.getByLabel('Time zone')).not.toHaveValue('');
  // A short window and a field low on the form, so the page can scroll it to the very top.
  await page.setViewportSize({ width: 390, height: 500 });
  const field = page.getByLabel('Time zone');
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  // Safari and Firefox align a focused field to the top edge; Chromium centres it and would hide
  // the bug. scrollIntoView start honours scroll-padding-top the same way, so use it here.
  await field.evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await settle(page);
  const nav = page.getByRole('navigation', { name: 'Organizer' });
  const navBox = (await nav.boundingBox())!;
  const fieldBox = (await field.boundingBox())!;
  expect(fieldBox.y).toBeGreaterThanOrEqual(navBox.y + navBox.height);
  await page.context().close();
});

const typeViolations = (page: Page) =>
  page.evaluate(() => {
    const out: string[] = [];
    for (const el of Array.from(document.querySelectorAll('body *'))) {
      const tag = el.tagName.toLowerCase();
      const cs = getComputedStyle(el);
      if (tag !== 'optgroup' && tag !== 'option' && Number(cs.fontWeight) > 500)
        out.push(`${tag} weight ${cs.fontWeight}`);
      if (cs.textTransform === 'uppercase' && (Number.parseFloat(cs.letterSpacing) || 0) > 0)
        out.push(`${tag} tracked caps`);
    }
    return out;
  });

test('type: no heavy weights, no tracked capitals', async ({ browser }) => {
  const out = await openPage(browser, DESKTOP);
  await out.goto('/sign-in');
  await settle(out);
  expect(await typeViolations(out), '/sign-in').toEqual([]);
  await out.context().close();

  const page = await openPage(browser, DESKTOP, { signedIn: true });
  for (const path of ['/outings', outingPath]) {
    await page.goto(path);
    await settle(page);
    expect(await typeViolations(page), path).toEqual([]);
  }
  await openWhenWithRange(page);
  await settle(page);
  expect(await typeViolations(page), 'new outing with When open').toEqual([]);
  await page.context().close();
});

test('reduced motion turns every button transition off, the calendar included', async ({
  browser,
}) => {
  const page = await openPage(browser, DESKTOP, { signedIn: true, reducedMotion: true });
  await page.goto('/outings');
  await page.getByRole('link', { name: 'New outing' }).click();
  await page.locator('#when').click();
  await expect(page.locator('#when-panel')).toBeVisible();
  const durations = await page.evaluate(() =>
    Array.from(document.querySelectorAll('button')).map(
      (b) => getComputedStyle(b).transitionDuration,
    ),
  );
  expect(durations.length).toBeGreaterThan(5);
  expect(durations.filter((d) => d.split(',').some((x) => x.trim() !== '0s'))).toEqual([]);
  await page.context().close();
});

test('axe: organizer screens have no violations at 390px and 1280px', async ({ browser }) => {
  const out = await openPage(browser, PHONE);
  for (const size of [PHONE, DESKTOP]) {
    await out.setViewportSize(size);
    await out.goto('/sign-in');
    expect(await axeViolations(out), `sign-in at ${size.width}`).toEqual([]);
  }
  await out.context().close();

  const page = await openPage(browser, PHONE, { signedIn: true });
  const axeBoth = async (label: string, reach: () => Promise<void>) => {
    for (const size of [PHONE, DESKTOP]) {
      await page.setViewportSize(size);
      await reach();
      expect(await axeViolations(page), `${label} at ${size.width}`).toEqual([]);
    }
  };
  await axeBoth('list with outings', () => page.goto('/outings').then(() => undefined));
  await axeBoth('new outing with When open', () => openWhenWithRange(page));
  await axeBoth('unpaid outing', () => page.goto(outingPath).then(() => undefined));

  await page.goto(outingPath);
  await page.getByRole('button', { name: /^Pay C\$/ }).click();
  await expect(page.getByRole('heading', { name: 'Test checkout' })).toBeVisible();
  await page.getByRole('button', { name: 'Pay', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Payment confirmed' })).toBeVisible();
  await page.getByRole('link', { name: 'Go to my outing' }).click();
  await expect(page.getByText(/^Paid/).first()).toBeVisible();
  await axeBoth('paid outing', async () => {
    await page.goto(outingPath);
    // Check the "Outing details" fold open too (the Group fold is open until set-up is done).
    await page.getByRole('button', { name: /^Outing details/ }).click();
    await expect(page.getByRole('heading', { name: 'Payment history' })).toBeVisible();
  });
  await page.context().close();
});
