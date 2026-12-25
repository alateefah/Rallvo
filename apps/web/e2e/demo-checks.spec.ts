import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { settle, summarise } from './landing-checks';

type Size = { width: number; height: number };
const PHONE: Size = { width: 390, height: 844 };
const DESKTOP: Size = { width: 1280, height: 800 };

async function openDemo(browser: Browser, size: Size, reducedMotion = false): Promise<Page> {
  const context = await browser.newContext({
    viewport: size,
    ...(reducedMotion ? { reducedMotion: 'reduce' as const } : {}),
  });
  const page = await context.newPage();
  await page.goto('/demo');
  await expect(page.getByTestId('moment-heading')).toBeVisible();
  return page;
}

const nextButton = (page: Page) => page.getByRole('button', { name: 'Next', exact: true });

async function clickNext(page: Page, times: number): Promise<void> {
  for (let i = 0; i < times; i += 1) await nextButton(page).click();
}

async function goToSplashBayMomentTwo(page: Page): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    const text = (await page.getByTestId('moment-heading').textContent()) ?? '';
    if (text.includes('Moment 2 of 2')) return;
    await nextButton(page).click();
  }
  throw new Error('never reached Moment 2 of 2');
}

async function goToRiversideFirstReply(page: Page): Promise<void> {
  await page.getByRole('tab', { name: /Riverside Festival/ }).click();
  await clickNext(page, 2);
  await expect(page.getByTestId('person-Priya')).toHaveText("I'm in");
}

const STATES: { name: string; reach: (page: Page) => Promise<void> }[] = [
  { name: 'start', reach: async () => {} },
  { name: 'Splash Bay step 4', reach: (page) => clickNext(page, 4) },
  { name: 'Splash Bay moment 2 start', reach: goToSplashBayMomentTwo },
  {
    name: 'Riverside start',
    reach: (page) => page.getByRole('tab', { name: /Riverside Festival/ }).click(),
  },
];

for (const size of [PHONE, DESKTOP]) {
  for (const state of STATES) {
    test(`axe: no violations at ${size.width}px, ${state.name}`, async ({ browser }) => {
      const page = await openDemo(browser, size);
      await state.reach(page);
      await settle(page);
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      expect(summarise(results.violations)).toEqual([]);
      await page.context().close();
    });
  }
}

test('Riverside has no horizontal scroll at 320px', async ({ browser }) => {
  const page = await openDemo(browser, { width: 320, height: 640 });
  await page.getByRole('tab', { name: /Riverside Festival/ }).click();
  await settle(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.context().close();
});

test('Splash Bay moment 2 has no horizontal scroll at 320px', async ({ browser }) => {
  const page = await openDemo(browser, { width: 320, height: 640 });
  await goToSplashBayMomentTwo(page);
  await settle(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.context().close();
});

test('type rules: no tracked capitals, no heavy weights, Sentient stays light, mono matches', async ({
  browser,
}) => {
  const page = await openDemo(browser, DESKTOP);
  await goToSplashBayMomentTwo(page);
  await settle(page);

  const result = await page.evaluate(() => {
    const root = document.querySelector('[data-testid=demo]') as HTMLElement;
    const reference = document.createElement('span');
    reference.className = 'font-home-mono';
    reference.textContent = 'reference';
    root.appendChild(reference);
    const monoFamily = getComputedStyle(reference).fontFamily;
    reference.remove();

    const trackedCaps: string[] = [];
    const heavy: string[] = [];
    const heavySentient: string[] = [];
    let sentientCount = 0;
    for (const el of Array.from(root.querySelectorAll('*'))) {
      const cs = getComputedStyle(el);
      const label = `${el.tagName.toLowerCase()}${el.getAttribute('data-testid') ? `[${el.getAttribute('data-testid')}]` : ''}`;
      const letterSpacing = Number.parseFloat(cs.letterSpacing) || 0;
      if (cs.textTransform === 'uppercase' && letterSpacing > 0) trackedCaps.push(label);
      if (Number(cs.fontWeight) > 500) heavy.push(`${label} ${cs.fontWeight}`);
      const firstFamily = cs.fontFamily.split(',')[0]?.trim().replace(/["']/g, '') ?? '';
      if (firstFamily.startsWith('Sentient')) {
        sentientCount += 1;
        if (Number(cs.fontWeight) > 400) heavySentient.push(`${label} ${cs.fontWeight}`);
      }
    }

    const wrongMono: string[] = [];
    const monoSelectors = [
      '[data-testid=story-clock]',
      '[data-testid=progress]',
      '[data-testid=activity-clock]',
      '[data-testid^=report-age-]',
      '[data-testid^=status-]:has(svg)',
    ];
    let monoChecked = 0;
    for (const selector of monoSelectors) {
      for (const el of Array.from(root.querySelectorAll(selector))) {
        monoChecked += 1;
        if (getComputedStyle(el).fontFamily !== monoFamily) {
          wrongMono.push(`${selector} ${getComputedStyle(el).fontFamily}`);
        }
      }
    }
    return {
      trackedCaps,
      heavy,
      heavySentient,
      sentientCount,
      wrongMono,
      monoChecked,
      sentientLoaded: document.fonts.check('300 48px Sentient'),
    };
  });

  expect(result.trackedCaps, 'uppercase with letter-spacing').toEqual([]);
  expect(result.heavy, 'font-weight above 500').toEqual([]);
  expect(result.sentientCount, 'some element uses Sentient').toBeGreaterThan(0);
  expect(result.heavySentient, 'Sentient heavier than 400').toEqual([]);
  expect(result.monoChecked, 'mono elements found').toBeGreaterThan(4);
  expect(result.wrongMono, 'mono elements with another family').toEqual([]);
  expect(result.sentientLoaded, 'Sentient Light loaded').toBe(true);
  await page.context().close();
});

const SURFACES: { name: string; reach: (page: Page) => Promise<void> }[] = [
  { name: 'start', reach: async () => {} },
  { name: 'Splash Bay step 3', reach: (page) => clickNext(page, 3) },
  { name: 'Riverside after first update reply', reach: goToRiversideFirstReply },
];

for (const surface of SURFACES) {
  test(`one shadow and one ink panel: ${surface.name}`, async ({ browser }) => {
    const page = await openDemo(browser, DESKTOP);
    await surface.reach(page);
    await page.mouse.move(0, 0);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await settle(page);

    const found = await page.evaluate(() => {
      const root = document.querySelector('[data-testid=demo]') as HTMLElement;
      const describe = (el: Element) =>
        `${el.tagName.toLowerCase()}${el.getAttribute('data-testid') ? `[${el.getAttribute('data-testid')}]` : ''}`;
      const shadows: string[] = [];
      const inkPanels: string[] = [];
      for (const el of Array.from(root.querySelectorAll('*'))) {
        const cs = getComputedStyle(el);
        if (cs.boxShadow !== 'none')
          shadows.push(`${describe(el)} ${el.textContent?.slice(0, 20)}`);
        // The Brand logo mark in the top bar is ink by design.
        const exempt =
          el.matches('button, [role=tab], [aria-current]') ||
          el.closest('[aria-label="Rallvo home"]') !== null;
        if (cs.backgroundColor === 'rgb(23, 53, 47)' && !exempt) inkPanels.push(describe(el));
      }
      return { shadows, inkPanels };
    });

    expect(found.shadows, 'elements with a box-shadow').toHaveLength(1);
    expect(found.shadows[0]).toMatch(/^section (Children|People)/);
    expect(found.inkPanels).toEqual(['aside[activity]']);
    await page.context().close();
  });
}

test('keyboard focus shows an outline on the tab, Play and the Try the demo link', async ({
  browser,
}) => {
  const page = await openDemo(browser, DESKTOP);
  await page.mouse.move(0, 0);
  const seen = new Map<string, string>();
  for (let i = 0; i < 16; i += 1) {
    await page.keyboard.press('Tab');
    const active = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      return {
        name: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40),
        role: el.getAttribute('role') ?? el.tagName.toLowerCase(),
        outline: getComputedStyle(el).outlineStyle,
      };
    });
    seen.set(`${active.role}:${active.name}`, active.outline);
  }
  const outlineFor = (prefix: string) =>
    [...seen.entries()].find(([key]) => key.startsWith(prefix))?.[1];
  expect(outlineFor('tab:Splash Bay Resort'), 'first tab').toBeDefined();
  expect(outlineFor('tab:Splash Bay Resort')).not.toBe('none');
  expect(outlineFor('button:Play'), 'Play').toBeDefined();
  expect(outlineFor('button:Play')).not.toBe('none');
  expect(outlineFor('a:Try the demo'), 'Try the demo').toBeDefined();
  expect(outlineFor('a:Try the demo')).not.toBe('none');
  await page.context().close();
});

test('reduced motion removes every button and tab transition', async ({ browser }) => {
  const page = await openDemo(browser, DESKTOP, true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const durations = await page.evaluate(() =>
    Array.from(
      document.querySelectorAll('[data-testid=demo] button, [data-testid=demo] [role=tab]'),
    ).map((el) => getComputedStyle(el).transitionDuration),
  );
  expect(durations.length).toBeGreaterThan(4);
  for (const duration of durations) {
    for (const part of duration.split(',')) expect(part.trim()).toBe('0s');
  }
  await page.context().close();
});
