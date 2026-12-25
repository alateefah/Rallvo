import fs from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { runLandingChecks, settle, summarise } from './landing-checks';

async function fillForm(page: Page) {
  await page.goto('/');
  const contact = page.locator('#contact');
  await contact.getByLabel('Your name').fill('Test Person');
  await contact.getByLabel('Work email').fill('pilot@example.com');
  await contact.getByLabel('Resort or attraction').fill('Splash Bay');
  return contact;
}

test('the form submits and shows Sent', async ({ page }) => {
  await page.route('**/v1/contact', (r) =>
    r.fulfill({ status: 202, json: { status: 'received' } }),
  );
  const contact = await fillForm(page);
  await contact.getByRole('button', { name: 'Send' }).click();
  await expect(contact.getByRole('status')).toContainText(
    'Thanks, Test Person. Your message is with us.',
  );
});

test('a 500 shows Failed and keeps the values', async ({ page }) => {
  await page.route('**/v1/contact', (r) => r.fulfill({ status: 500, json: {} }));
  const contact = await fillForm(page);
  await contact.getByRole('button', { name: 'Send' }).click();
  await expect(contact.getByRole('alert')).toContainText("That didn't go through.");
  await expect(contact.getByLabel('Your name')).toHaveValue('Test Person');
  await expect(contact.getByLabel('Work email')).toHaveValue('pilot@example.com');
  await expect(contact.getByLabel('Resort or attraction')).toHaveValue('Splash Bay');
  await expect(contact.getByRole('button', { name: 'Send' })).toBeEnabled();
  await expect(contact.getByRole('button', { name: 'Send' })).toHaveText('Send');
});

test('a 429 asks to email instead, with a mailto link, and keeps the values', async ({ page }) => {
  await page.route('**/v1/contact', (r) => r.fulfill({ status: 429, json: {} }));
  const contact = await fillForm(page);
  await contact.getByRole('button', { name: 'Send' }).click();
  await expect(contact.getByRole('alert')).toContainText(
    'Too many messages. Please email hello@rallvo.com instead.',
  );
  await expect(contact.getByRole('alert').getByRole('link')).toHaveAttribute(
    'href',
    'mailto:hello@rallvo.com',
  );
  await expect(contact.getByLabel('Your name')).toHaveValue('Test Person');
  await expect(contact.getByLabel('Work email')).toHaveValue('pilot@example.com');
});

test('landing checks pass', async ({ page }) => {
  await runLandingChecks(page);
});

test('the outing card is in the accessibility tree', async ({ page }) => {
  await page.goto('/');
  const region = page.getByRole('region', { name: 'Example outing (fictional)' });
  await expect(region).toBeVisible();
  await expect(region.getByRole('listitem')).toHaveCount(3);
});

test('the name and tag never overlap', async ({ page }) => {
  type Box = { x: number; y: number; width: number; height: number };
  const hit = (a: Box, b: Box) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  for (const width of [320, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await settle(page);
    const region = page.getByRole('region', { name: 'Example outing (fictional)' });
    const rows = region.getByRole('listitem');
    await expect(rows).toHaveCount(3);
    for (let i = 0; i < (await rows.count()); i++) {
      const row = rows.nth(i);
      const name = await row.locator('> span').first().boundingBox();
      const status = await row.locator('> div').boundingBox();
      const tag = await row.locator('> span').last().boundingBox();
      expect(name && status && tag, `row ${i} at ${width}`).toBeTruthy();
      expect(hit(name!, tag!), `name/tag row ${i} at ${width}`).toBe(false);
      expect(hit(status!, tag!), `status/tag row ${i} at ${width}`).toBe(false);
      expect(hit(name!, status!), `name/status row ${i} at ${width}`).toBe(false);
    }
    const card = await region.boundingBox();
    expect(card!.x, `card left at ${width}`).toBeGreaterThanOrEqual(0);
    expect(card!.x + card!.width, `card right at ${width}`).toBeLessThanOrEqual(width);
  }
});

test('from 1280 the outing card sits half on the photo, a third of the way down', async ({
  page,
}) => {
  for (const width of [1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await settle(page);
    const print = await page.getByTestId('hero-print').boundingBox();
    const card = await page
      .getByRole('region', { name: 'Example outing (fictional)' })
      .boundingBox();
    expect(print && card, `boxes at ${width}`).toBeTruthy();
    // The card starts about a third of the way down the photo, not level with its top.
    const startsAt = (card!.y - print!.y) / print!.height;
    expect(startsAt, `card top at ${width}`).toBeGreaterThan(0.25);
    expect(startsAt, `card top at ${width}`).toBeLessThan(0.42);
    // About half the card's width is on the photo, half hangs to its left (founder, 2026-12-24).
    const overlap =
      Math.min(card!.x + card!.width, print!.x + print!.width) - Math.max(card!.x, print!.x);
    expect(overlap / card!.width, `share of card on photo at ${width}`).toBeGreaterThan(0.4);
    expect(overlap / card!.width, `share of card on photo at ${width}`).toBeLessThan(0.6);
    // It starts left of the photo, and the heading stays on one line.
    expect(card!.x, `card left at ${width}`).toBeLessThan(print!.x);
    const title = await page.getByText('Palm Cove, Saturday').boundingBox();
    expect(title!.height, `title lines at ${width}`).toBeLessThan(40);
    // Whatever hangs below the photo stays inside the hero, clear of the next section.
    const hero = await page.locator('section').first().boundingBox();
    expect(card!.y + card!.height, `card inside hero at ${width}`).toBeLessThanOrEqual(
      hero!.y + hero!.height,
    );
  }
});

test('no uppercase tracked labels, no bold', async ({ page }) => {
  await page.goto('/');
  const offenders = await page.locator('[data-testid="home"]').evaluate((home) =>
    [home, ...home.querySelectorAll('*')].flatMap((el) => {
      const cs = getComputedStyle(el);
      const problems: string[] = [];
      if (cs.textTransform === 'uppercase' && parseFloat(cs.letterSpacing) > 0)
        problems.push('uppercase+tracking');
      if (Number(cs.fontWeight) >= 600) problems.push(`weight ${cs.fontWeight}`);
      return problems.map((p) => `${el.tagName.toLowerCase()}.${el.className} ${p}`);
    }),
  );
  expect(offenders).toEqual([]);
});

const SENTIENT_FILE = path.join(
  __dirname,
  '..',
  'public',
  'fonts',
  'sentient',
  'Sentient-Light.woff2',
);

test('Sentient loads for headings', async ({ page }) => {
  await page.goto('/');
  const family = await page
    .locator('h1')
    .first()
    .evaluate((el) => getComputedStyle(el).fontFamily);
  expect(family.replace(/["']/g, '')).toMatch(/^Sentient/);
  test.skip(
    !fs.existsSync(SENTIENT_FILE),
    'Sentient files missing: run pnpm --filter @rallvo/web fonts',
  );
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return document.fonts.check('300 48px Sentient');
  });
  expect(loaded).toBe(true);
});

test('Sentient text is never above 400', async ({ page }) => {
  await page.goto('/');
  const { examined, offenders } = await page.locator('[data-testid="home"]').evaluate((home) => {
    let examined = 0;
    const offenders = [...home.querySelectorAll('*')].flatMap((el) => {
      const hasText = [...el.childNodes].some(
        (n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '',
      );
      const cs = getComputedStyle(el);
      if (!hasText || cs.display === 'none' || cs.visibility === 'hidden') return [];
      if (!cs.fontFamily.replace(/["']/g, '').startsWith('Sentient')) return [];
      examined++;
      return Number(cs.fontWeight) > 400 ? [`${el.tagName.toLowerCase()} ${cs.fontWeight}`] : [];
    });
    return { examined, offenders };
  });
  expect(examined, 'Sentient elements examined').toBeGreaterThan(0);
  expect(offenders).toEqual([]);
});

test('focus is visible on light and on ink', async ({ page }) => {
  await page.goto('/');
  const cta = page.getByRole('link', { name: 'Explore the demo' }).first();
  const tabTo = async (target: Locator) => {
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press('Tab');
      if (await target.evaluate((el) => el === document.activeElement)) return;
    }
    throw new Error('never reached the target with Tab');
  };
  await tabTo(cta);
  await expect(cta).toBeFocused();
  await expect(cta).toHaveCSS('outline-color', 'rgb(195, 54, 19)');
  const mail = page.locator('#contact a[href="mailto:hello@rallvo.com"]').first();
  await tabTo(mail);
  await expect(mail).toBeFocused();
  await expect(mail).toHaveCSS('outline-color', 'rgb(243, 148, 125)');
});

test.describe('reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });
  test('reduced motion turns transitions off', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Explore the demo' }).first()).toHaveCSS(
      'transition-duration',
      '0s',
    );
  });
});

test('error and too-many states pass axe', async ({ page }) => {
  const axe = async (label: string) => {
    await settle(page);
    const results = await new AxeBuilder({ page })
      .include('#contact')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(summarise(results.violations), label).toEqual([]);
  };
  await page.route('**/v1/contact', (r) => r.fulfill({ status: 429, json: {} }));
  const contact = await fillForm(page);
  await contact.getByLabel('Your name').fill('');
  await contact.getByLabel('Work email').fill('');
  await contact.getByLabel('Resort or attraction').fill('');
  await contact.getByRole('button', { name: 'Send' }).click();
  await expect(contact.getByRole('alert').first()).toBeVisible();
  await axe('empty submit');
  await contact.getByLabel('Your name').fill('Test Person');
  await contact.getByLabel('Work email').fill('pilot@example.com');
  await contact.getByLabel('Resort or attraction').fill('Splash Bay');
  await contact.getByRole('button', { name: 'Send' }).click();
  await expect(contact.getByRole('alert')).toContainText('Too many messages');
  await axe('429');
});

test('the photo credit is on the homepage only', async ({ page }) => {
  await page.goto('/');
  const footer = page.getByRole('contentinfo').last();
  await expect(
    footer.getByRole('link', { name: '\u201CSwimming Pool in a hotel in Tamil Nadu 03\u201D' }),
  ).toHaveAttribute(
    'href',
    'https://commons.wikimedia.org/wiki/File:Swimming_Pool_in_a_hotel_in_Tamil_Nadu_03.jpg',
  );
  await expect(footer.getByText('Pool photograph', { exact: false })).toHaveText(
    'Pool photograph: \u201CSwimming Pool in a hotel in Tamil Nadu 03\u201D by Kritzolina, CC BY-SA 4.0, resized and colour-treated, via Wikimedia Commons',
  );
  await expect(footer.getByRole('link', { name: 'CC BY-SA 4.0' })).toHaveAttribute(
    'href',
    'https://creativecommons.org/licenses/by-sa/4.0/',
  );
  for (const [p, title] of <[string, string][]>[
    ['/privacy', 'Privacy policy | Rallvo'],
    ['/terms', 'Terms of use | Rallvo'],
  ]) {
    await page.goto(p);
    await expect(page.getByText('Pool photograph')).toHaveCount(0);
    await expect(page.getByText('Better experiences, together.')).toBeVisible();
    await expect(page).toHaveTitle(title);
  }
});
