import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

const PAGES = ['/', '/privacy', '/terms'];

export async function runLandingChecks(page: Page): Promise<void> {
  // Every in-page anchor points at an element that exists.
  await page.goto('/');
  const hrefs = await page
    .locator('a[href^="#"]')
    .evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
  for (const href of new Set(hrefs)) {
    if (href === '#') continue;
    await expect(page.locator(`[id="${href.slice(1)}"]`), `anchor ${href}`).toHaveCount(1);
  }

  for (const path of ['/privacy', '/terms']) {
    const response = await page.request.get(path);
    expect(response.status(), path).toBe(200);
  }

  // No horizontal scroll and no colour-contrast violations at the breakpoints that matter.
  const SIZES = [
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1024, height: 768 },
    { width: 1280, height: 800 },
  ];
  for (const size of SIZES) {
    await page.setViewportSize(size);
    for (const path of PAGES) {
      await page.goto(path);
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(scrollWidth, `${path} scrollWidth at ${size.width}`).toBeLessThanOrEqual(size.width);
      await settle(page);
      const results = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
      expect(summarise(results.violations), `${path} contrast at ${size.width}`).toEqual([]);
    }
  }

  // Smallest phones: still no horizontal scroll.
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  // Full WCAG A/AA axe pass of the homepage on a phone and a desktop.
  for (const size of SIZES.filter((s) => s.width === 390 || s.width === 1280)) {
    await page.setViewportSize(size);
    await page.goto('/');
    await settle(page);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(summarise(results.violations), `/ axe at ${size.width}`).toEqual([]);
  }
}

// The hero fades in; axe must not sample colours mid-animation.
export async function settle(page: Page): Promise<void> {
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))),
  );
}

type AxeResults = Awaited<ReturnType<AxeBuilder['analyze']>>;

export function summarise(violations: AxeResults['violations']): string[] {
  return violations.flatMap((v) =>
    v.nodes.map(
      (n) => `${v.id} ${n.target.join(' ')} :: ${n.html.slice(0, 120)} :: ${n.any[0]?.message}`,
    ),
  );
}
