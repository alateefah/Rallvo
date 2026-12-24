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

  // No horizontal scroll at phone width, and no colour-contrast violations.
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of PAGES) {
    await page.goto(path);
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth, `${path} scrollWidth`).toBeLessThanOrEqual(390);
    // The hero fades in; axe must not sample colours mid-animation.
    await page.evaluate(() =>
      Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))),
    );
    const results = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
    const summary = results.violations.flatMap((v) =>
      v.nodes.map(
        (n) => `${n.target.join(' ')} :: ${n.html.slice(0, 120)} :: ${n.any[0]?.message}`,
      ),
    );
    expect(summary, `${path} contrast`).toEqual([]);
  }
}
