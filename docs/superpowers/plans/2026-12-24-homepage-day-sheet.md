# Homepage Day sheet Implementation Plan

> **Superseded 2026-12-24.** Tasks 1–6 were built and committed; the founder's choice was the light Gallery option, so Tasks 7–8 will not run. See `docs/superpowers/specs/2026-12-24-homepage-gallery-design.md` and its plan.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle the homepage (`/`) to the approved Day sheet mockup, with the new fonts, copy and
tests, without changing Privacy, Terms, `/demo` or the app screens.

**Architecture:** The homepage gets a wrapper element carrying the three `next/font` CSS variables
and the ink ground. New colour tokens are added to Tailwind under new names only. Shared pieces
(`SiteFooter`, `SiteNav`) get a `tone` prop whose `"default"` renders exactly today's markup. Each
homepage section is restyled in its own component file; shared button/focus class strings live in
one file so every section uses the same recipe.

**Tech Stack:** Next.js 15 App Router, React 19, Tailwind 3, `next/font/google`, Jest + RTL,
Playwright + axe. pnpm 9.

**Spec:** `docs/superpowers/specs/2026-12-24-homepage-day-sheet-design.md` (read it first; it fixes
every word of copy). Design rules: `docs/DESIGN.md` §3.1 and §4. Mockup (the look):
`/private/tmp/claude-501/-Users-alateefah-Documents-repos/ad7e052a-debd-41d6-971e-3e7323d385bb/scratchpad/hm/b/index.html`,
screenshots `…/scratchpad/hm/pub/b-d.png` (1280) and `b-m.png` (390). Artifact:
https://claude.ai/artifact/KQkJhDhesBGn88hQF1ccct (option B).

## Global Constraints

- Work in `/Users/alateefah/Documents/repos/Rallvo-landing` on branch `feature/landing-day-sheet`. All paths below are under `apps/web/`.
- **Never commit or stage.** Leave changes in the working tree; the controller shows the founder the diff and commits only after an explicit yes.
- **Never use port 3000** (the founder's other service). Run e2e as `PLAYWRIGHT_PORT=3300 PLAYWRIGHT_API_PORT=3301 pnpm --filter @rallvo/web test:e2e` (and the same env for `test:e2e:no-api`). Stop only servers you started.
- Never read or print `apps/api/.env`, `packages/database/.env` or `apps/web/.env.local`.
- Every word not in the spec's "Copy changes" and "Section labels" tables stays word for word.
- Copy never uses safe, tracked, guaranteed, found or monitor (the FAQ question "Does Rallvo track children?" stays).
- Headings on `/` have no trailing full stop. No eyebrows, no uppercase, no letter-spaced labels on `/`.
- Prata is weight 400 only: no `font-bold`, `font-semibold` or `<strong>` on Prata text. Manrope: 400 body, 500 labels/emphasis, 700 on buttons only. IBM Plex Mono 400 only for report ages.
- New Tailwind tokens are **added under new names**; no existing token value changes.
- Primary buttons 48 px tall (`min-h-12`), 4 px radius (`rounded`). No shadows on ink surfaces. No `rounded-full` except status dots/avatars.
- Motion: `transition-colors` only (150–220 ms) plus `active:scale-[0.98]` on the primary button; both off under `motion-reduce`.
- Privacy and Terms must render exactly as today (header, footer with tagline "Better experiences, together.", titles). `.eyebrow` in `globals.css` stays.
- Price and day count always come from `GROUP_PASS` / `formatCad` / `PRICE_TAX_NOTE` in `@rallvo/shared`.
- Use pnpm. Verification per task: `pnpm --filter @rallvo/web test`, `pnpm --filter @rallvo/web typecheck`, `pnpm --filter @rallvo/web lint`, `pnpm exec prettier --check <changed files>`.

## Review Focus

1. **Narrow phones (320 px)** with the large Prata names and the age tags: no horizontal scroll and no overlap. → Task 3 drops the age tag under the lines below 400 px; Task 8 adds a 320 px `scrollWidth` check and a check that Ellie's name and tag boxes don't intersect.
2. **Keyboard users on the dark page**: every focusable element shows a visible `coral-light` outline (outline, not box-shadow ring, so it survives Windows forced-colours mode). → Task 8 tabs through the hero and checks the computed outline colour.
3. **Reduced motion**: the press scale and colour transitions are off. → Task 8 emulates `reducedMotion: 'reduce'` and checks the primary button's computed `transition-duration` is `0s`.
4. **No-API build** (form replaced by the mailto paragraph) on the dark contact section: still AA. → Task 6 restyles that branch; the existing `landing-no-api.spec.ts` axe run covers it (run it in Task 8).
5. **Long names in the contact "sent" message** (e.g. an 80-character name, the `CONTACT_LIMITS.name` maximum) on dark: wraps inside its box. → Task 6 keeps `break-words` on the sent box and adds a unit test asserting the class stays.

---

### Task 1: Foundation — tokens, fonts, homepage wrapper, metadata, shared class strings

**Files:**

- Modify: `tailwind.config.ts`
- Create: `lib/home-fonts.ts`
- Create: `test/next-font-google.mock.ts`
- Create: `test/style.mock.ts` (`export default {};`)
- Modify: `jest.config.js` (add two `moduleNameMapper` entries: `'^next/font/google$'` → the font mock, `'\\.css$'` → the style mock; `app/layout.tsx` imports `./globals.css`, which ts-jest cannot parse)
- Create: `components/landing/home-styles.ts`
- Modify: `app/page.tsx`
- Modify: `app/globals.css` (homepage reduced-motion rule only if Tailwind `motion-reduce:` can't express it; otherwise untouched)
- Test: `app/page.test.tsx`

**Interfaces:**

- Produces: Tailwind colours `ink-2` `#122B26`, `ink-3` `#1E423B`, `ink-rule` `#2C4D46`, `mint-ink` `#D6E2DD`, `sage` `#9FB5AE`, `stale-dark` `{ DEFAULT: '#F8E6BF', border: '#C9A04A' }` (existing `coral.light` `#F3947D`, `coral.deep`, `sand`, `cream`, `ink`, `slate` are reused, unchanged).
- Produces: Tailwind font families `font-home-display` → `['var(--font-home-display)', 'Georgia', 'serif']`, `font-home-sans` → `['var(--font-home-sans)', 'system-ui', 'sans-serif']`, `font-home-mono` → `['var(--font-home-mono)', 'ui-monospace', 'monospace']`.
- Produces: `homeFontVariables: string` exported from `lib/home-fonts.ts` (the three fonts' `.variable` class names joined by spaces).
- Produces from `components/landing/home-styles.ts` (plain string constants):
  - `HOME_FOCUS` — `focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral-light focus-visible:ring-0 focus-visible:ring-offset-0` (the `ring-0` parts cancel the ink box-shadow ring that the shared `Input`/`Button`/textarea classes carry; tailwind-merge does not treat `outline-*` as conflicting with `ring-*`)
  - `HOME_BUTTON_PRIMARY` — coral fill, ink text, `min-h-12 rounded px-6 font-bold`, hover `bg-coral-light`, `transition-colors duration-200 active:scale-[0.98] motion-reduce:transition-none motion-reduce:duration-0 motion-reduce:active:scale-100 disabled:opacity-50`, plus `HOME_FOCUS` (in Tailwind 3 `transition-none` only sets `transition-property`, so `duration-0` is needed too)
  - `HOME_BUTTON_SECONDARY` — transparent, `border border-sage text-cream`, hover `bg-ink-3`, same size/radius/transition/focus, no press scale
  - `HOME_BUTTON_ON_SAND` — `bg-ink text-cream`, hover `bg-ink-3`, same size/radius/transition/press/focus
  - `HOME_LINK` — `text-cream underline decoration-coral underline-offset-4` + `HOME_FOCUS`
- Produces: `HomePage` renders `<div data-testid="home" className={`${homeFontVariables} font-home-sans bg-ink text-mint-ink`}>` around nav, `<main>` and footer.

- [ ] **Step 1: Write the failing tests** in `app/page.test.tsx` (new `describe('HomePage metadata')`):

```ts
import HomePage, { metadata, viewport } from './page';
import { metadata as rootMetadata, viewport as rootViewport } from './layout';

it('has its own title, description and theme colour', () => {
  const title = 'Rallvo: who has the kids, and since when';
  const description =
    'Families on a trip share which adult has each child, and when. Built for travelling families and the resorts that host them.';
  expect(metadata.title).toEqual({ absolute: title });
  expect(metadata.description).toBe(description);
  expect(metadata.openGraph).toMatchObject({ title, description, url: '/', siteName: 'Rallvo', type: 'website' });
  expect(metadata.twitter).toMatchObject({ card: 'summary_large_image', title, description });
  expect(viewport.themeColor).toBe('#17352F');
});

it('leaves the root layout metadata alone, so Privacy and Terms keep their titles', () => {
  expect(rootMetadata.title).toEqual({ default: 'Rallvo — Better experiences, together', template: '%s | Rallvo' });
  expect(rootViewport.themeColor).toBe('#FBFAF6');
});

it('puts the font variables on the homepage wrapper, not on body', () => {
  render(<HomePage />);
  const home = screen.getByTestId('home');
  expect(home.className).toContain('font-home-sans');
  expect(home.className).toContain('bg-ink');
  expect(home).toContainElement(screen.getByRole('main'));
  expect(home).toContainElement(screen.getByRole('contentinfo'));
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @rallvo/web test -- app/page.test.tsx`
Expected: FAIL (`metadata` is undefined on `./page`; no `home` test id).

- [ ] **Step 3: Implement**
  - `lib/home-fonts.ts`: `Prata({ weight: '400', subsets: ['latin'], display: 'swap', variable: '--font-home-display', fallback: ['Georgia', 'serif'] })`; `Manrope({ weight: ['400','500','700'], … variable: '--font-home-sans', fallback: ['system-ui','sans-serif'] })`; `IBM_Plex_Mono({ weight: '400', … variable: '--font-home-mono', fallback: ['ui-monospace','monospace'] })`. `adjustFontFallback` is left at its default (on). Export `homeFontVariables`.
  - `test/next-font-google.mock.ts`: each loader (`Prata`, `Manrope`, `IBM_Plex_Mono`) returns `{ className: '<name>', variable: '<name>-var', style: { fontFamily: '<name>' } }`. Map `'^next/font/google$'` to it in `jest.config.js`.
  - `app/page.tsx`: export `metadata` and `viewport` with the values in the test (title uses `{ absolute }`); wrap the existing tree in the `data-testid="home"` div. Sections and their order are untouched in this task.

- [ ] **Step 4: Run the full web suite, typecheck, lint**

Run: `pnpm --filter @rallvo/web test && pnpm --filter @rallvo/web typecheck && pnpm --filter @rallvo/web lint`
Expected: all PASS (existing copy tests still pass: no copy changed yet).

- [ ] **Step 5: Stop for the controller** (no commit).

---

### Task 2: `SiteNav` and `SiteFooter` tone

**Files:**

- Modify: `components/landing/site-nav.tsx`, `components/landing/site-footer.tsx`
- Modify: `app/page.tsx` (pass `tone="dark"` to both)
- Create: `components/landing/site-chrome.test.tsx`
- Modify: `app/page.test.tsx` (the `LegalPage landmarks` describe)

**Interfaces:**

- Consumes: `HOME_FOCUS`, `HOME_BUTTON_SECONDARY` from Task 1; colour tokens from Task 1.
- Produces: `SiteNav({ tone = 'default' }: { tone?: 'default' | 'dark' })`, `SiteFooter({ tone = 'default' }: { tone?: 'default' | 'dark' })`. Exported type `SiteTone = 'default' | 'dark'` from `site-footer.tsx`.

- [ ] **Step 1: Write the failing tests** in `components/landing/site-chrome.test.tsx`:

```tsx
it('default footer is unchanged: tagline shown', () => {
  render(<SiteFooter />);
  expect(screen.getByText('Better experiences, together.')).toBeInTheDocument();
});
it('dark footer drops the tagline and keeps the links and copyright', () => {
  render(<SiteFooter tone="dark" />);
  expect(screen.queryByText('Better experiences, together.')).toBeNull();
  for (const name of ['Privacy', 'Terms', 'hello@rallvo.com'])
    expect(screen.getByRole('link', { name })).toBeInTheDocument();
  expect(screen.getByText(/© \d{4} Rallvo\. All rights reserved\./)).toBeInTheDocument();
});
it("default nav renders today's markup", () => {
  const { container } = render(<SiteNav />);
  expect(container.innerHTML).toMatchSnapshot();
});
it('dark nav keeps the four links and Try the demo, on ink with a hairline', () => {
  const { container } = render(<SiteNav tone="dark" />);
  const bar = container.firstElementChild as HTMLElement;
  expect(bar.className).toContain('bg-ink');
  expect(bar.className).toContain('border-ink-rule');
  expect(bar).toContainElement(screen.getByRole('navigation', { name: 'Site' }));
  for (const name of [
    'How it works',
    'Families',
    'Resorts & attractions',
    'Pricing',
    'Try the demo',
  ])
    expect(screen.getByRole('link', { name })).toBeInTheDocument();
});
```

Write the default-nav snapshot **before** editing `site-nav.tsx` (run once to record it), so it proves `"default"` is unchanged. Do the same with a `SiteFooter` default snapshot, with the clock frozen (`jest.useFakeTimers().setSystemTime(new Date('2026-06-01'))` in that test, `jest.useRealTimers()` after) because the footer prints the current year.

In `app/page.test.tsx` `LegalPage landmarks`: add `it.each([['Privacy', PrivacyPage], ['Terms', TermsPage]])('%s keeps the default footer with the tagline', …)` rendering each page and asserting `getByText('Better experiences, together.')` (import `TermsPage` from `./terms/page`).

- [ ] **Step 2: Run** `pnpm --filter @rallvo/web test -- site-chrome` — Expected: the snapshot tests pass (recorded), the dark tests FAIL.

- [ ] **Step 3: Implement** the `tone` prop. `"default"` returns exactly the current JSX. `"dark"`: nav inside a full-width `bg-ink border-b border-ink-rule` bar, `Brand inverse`, links `text-mint-ink hover:text-cream` with `font-medium` (500) and `HOME_FOCUS`, "Try the demo" with `HOME_BUTTON_SECONDARY` (`min-h-11` is acceptable in the nav). Dark footer: `bg-ink border-t border-ink-rule`, links `text-mint-ink` with `HOME_FOCUS`, copyright `text-sage`, no tagline. The home `Brand` link gets `HOME_FOCUS` in both the dark nav and the dark footer. Add a unit test that every link in the dark nav and dark footer has `focus-visible:outline-coral-light` in its className.

- [ ] **Step 4: Run** the web suite, typecheck, lint — Expected: PASS, snapshots unchanged.

- [ ] **Step 5: Stop for the controller.**

---

### Task 3: Hero and the day sheet

**Files:**

- Create: `components/landing/day-sheet.tsx`
- Create: `components/landing/day-sheet.test.tsx`
- Modify: `components/landing/hero.tsx`
- Modify: `app/page.test.tsx` (hero copy assertions only)
- Modify: `app/globals.css` (delete `.hero-grid`, `.fade-up`, `.fade-up-delay` and their keyframes/reduced-motion lines: used only by the old hero)

**Interfaces:**

- Consumes: Task 1 tokens, fonts, `HOME_BUTTON_PRIMARY`, `HOME_LINK`; `ClockIcon` from `components/icons.tsx`.
- Produces: `DaySheet(): JSX.Element` and `DAY_SHEET_ROWS: readonly DaySheetRow[]` where `interface DaySheetRow { child: string; status: string; sharedBy: string; age: string; stale: boolean }`.

- [ ] **Step 1: Write the failing tests** in `day-sheet.test.tsx`:

```tsx
it('is exposed to assistive technology as a labelled region with a list', () => {
  render(<DaySheet />);
  const region = screen.getByRole('region', { name: 'Example outing (fictional)' });
  expect(region.closest('[aria-hidden="true"]')).toBeNull();
  expect(within(region).getAllByRole('listitem')).toHaveLength(3);
});
it('shows the heading line and the note', () => {
  render(<DaySheet />);
  expect(screen.getByText('Palm Cove, Saturday')).toBeInTheDocument();
  expect(screen.getByText('5 adults in this outing')).toBeInTheDocument();
  expect(
    screen.getByText('A fictional outing. Every line is what an adult shared, with its age.'),
  ).toBeInTheDocument();
});
it.each([
  ['Mia', 'With you, at the pool deck', 'Shared by you', '2 min ago'],
  ['Theo', 'With Aunt Maya, at the snack bar', 'Shared by Aunt Maya', '6 min ago'],
  [
    'Ellie',
    'Was with Uncle Daniel, at the wave pool',
    'Shared by Uncle Daniel',
    'Out of date · 40 min ago',
  ],
])('row %s says who has them, who shared it and how long ago', (child, status, shared, age) => {
  render(<DaySheet />);
  const row = screen.getAllByRole('listitem').find((li) => li.textContent?.startsWith(child))!;
  for (const text of [status, shared, age]) expect(within(row).getByText(text)).toBeInTheDocument();
});
it('only Ellie is out of date, with a hidden clock icon and a dashed tag', () => {
  render(<DaySheet />);
  const stale = screen.getByText('Out of date · 40 min ago');
  expect(stale.closest('[class*="border-dashed"]')).not.toBeNull();
  expect(stale.parentElement!.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  expect(screen.getAllByText(/Out of date/)).toHaveLength(1);
});
```

In `app/page.test.tsx` spot-check: replace `'Better experiences, together.'` with `'Who has the kids, and since when'`; add assertions that both hero sentences render exactly: `'Adults on your trip share who has each child, and when, without giving children another device.'` and `'Built for families on a trip, and for the resorts and attractions that host them.'`; change the demo-link count to `getAllByRole('link', { name: /^Explore the demo( →)?$/ })` length 3 (Task 7 pins it exactly); add `expect(screen.queryByText('Stay close. Stay in the moment.')).toBeNull()`.

- [ ] **Step 2: Run** `pnpm --filter @rallvo/web test -- day-sheet page` — Expected: FAIL.

- [ ] **Step 3: Implement.**
  - `DaySheet`: `<div role="region" aria-label="Example outing (fictional)">` → heading line (flex, `text-sm font-medium text-sage`, "Palm Cove, Saturday" in `text-cream`, bottom `border-b-[1.5px] border-coral`) → `<ul>` of rows from `DAY_SHEET_ROWS` (exact strings from the test) → note `text-xs text-sage`.
  - Row layout: desktop `md:grid md:grid-cols-[minmax(0,4fr)_minmax(0,5fr)_minmax(0,3fr)] items-center border-b border-ink-rule py-4`; child name `font-home-display text-[clamp(2rem,3vw+0.5rem,3rem)] leading-tight text-cream` (stale: `text-sage`); status line `text-mint-ink` with the shared line under it `text-sm text-sage`; age tag `justify-self-end font-home-mono text-sm rounded border border-ink-rule px-2 py-1 text-cream whitespace-nowrap`. Stale tag: `border-dashed border-stale-dark-border text-stale-dark inline-flex items-center gap-1` with `<ClockIcon aria-hidden="true" className="h-4 w-4" />`. Phone (400–767 px): `grid grid-cols-[minmax(0,1fr)_auto]`, name row 1 col 1, age tag col 2 spanning rows 1–2, status + shared lines row 2 col 1. Below 400 px (`max-[399px]:`): one column; the age tag drops to row 3, left-aligned (`justify-self-start`), so the stale tag (about 240 px wide) never squeezes the name. Ruling: this narrow-width fallback is a builder detail the spec leaves open.
  - `Hero`: no eyebrow; `h1` `font-home-display font-normal text-cream text-[clamp(3rem,5.6vw+0.5rem,5.75rem)] leading-[1.02]` "Who has the kids, and since when"; side column (desktop grid `minmax(0,7fr) minmax(0,4fr)`, aligned end) with the two sentences as two `<p>` (`text-lg text-mint-ink`, second on its own line, no `<strong>`), then "Explore the demo" (`HOME_BUTTON_PRIMARY`, `/demo`) and "Resorts: talk to us" (`HOME_LINK`, `#contact`). Then `<DaySheet />` full width below. Headline, one sentence and the primary button must be visible at 1280×800 without scrolling.

- [ ] **Step 4: Run** the web suite, typecheck, lint — Expected: PASS.

- [ ] **Step 5: Stop for the controller.**

---

### Task 4: Audience split and How it works

**Files:**

- Modify: `components/landing/audience-split.tsx`, `components/landing/how-it-works.tsx`
- Modify: `app/page.test.tsx` (these sections' heading assertions)

**Interfaces:**

- Consumes: Task 1 tokens, fonts, `HOME_BUTTON_PRIMARY`, `HOME_BUTTON_SECONDARY`.
- Produces: nothing new; `id="families"`, `id="partners"`, `id="how"` keep their elements.

- [ ] **Step 1: Update the failing assertions** in `app/page.test.tsx` spot-check:
  - headings now: `'For families'`, `'For resorts & attractions'` (level 2, inside `#partners` — query `within(container.querySelector('#partners'))`), `'“Wait, who has Mia?” Now you can just check'`;
  - the old headings become lead lines: `getByText('Everyone on the trip knows who has the kids')` and `getByText('A calmer day for families, and for your staff')` are not headings (`queryByRole('heading', { name: … })` is null);
  - `getByRole('link', { name: 'Talk to us about a pilot' })` has `href="#contact"` (no arrow);
  - every family and resort point string from `audience-split.tsx` still renders (add one `it` that loops over the five family and four resort strings, built with `formatCad`/`GROUP_PASS` for the price line);
  - `queryByText('How it works', { selector: 'p' })` is null (eyebrow gone), while the nav link "How it works" still exists.

- [ ] **Step 2: Run** `pnpm --filter @rallvo/web test -- page` — Expected: FAIL.

- [ ] **Step 3: Implement.**
  - Audience: full-width `bg-ink-2` band with a top `border-t border-ink-rule`; two equal columns (`md:grid-cols-2`), no cards, no check icons (delete `Check` and `Points`). Each column: `h2` (`font-home-display font-normal text-cream text-[clamp(2rem,3.5vw+0.5rem,3.5rem)]`), lead line (`text-lg text-cream`, no full stop), a ruled `<ul>` (`border-t border-sage`, each `li` `py-4 border-b border-ink-rule`), then the button: families "Explore the demo" (`HOME_BUTTON_PRIMARY`, `/demo`), resorts "Talk to us about a pilot" (`HOME_BUTTON_SECONDARY`, `#contact`). Keep `scroll-mt-6`.
  - How it works: no eyebrow; `h2` as above with `max-w-[18ch]`; three rows under `border-t-[1.5px] border-coral`, each `md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] py-8 border-b border-ink-rule`: the pain line in `font-home-display text-2xl text-cream`, the answer on the right with the lead in `font-medium text-cream` and the body in `text-mint-ink`. `MOMENTS` text unchanged.

- [ ] **Step 4: Run** the web suite, typecheck, lint — Expected: PASS.

- [ ] **Step 5: Stop for the controller.**

---

### Task 5: Pricing on the cream band

**Files:**

- Modify: `components/pricing-section.tsx`, `components/pricing-section.test.tsx`

**Interfaces:**

- Consumes: Task 1 `HOME_BUTTON_ON_SAND`, fonts. `GROUP_PASS`, `formatCad`, `PRICE_TAX_NOTE`.
- Produces: `PricingSection` keeps `id="pricing"` and `data-testid="group-pass-price"`.

- [ ] **Step 1: Update the tests** in `pricing-section.test.tsx`:
  - `'one time · per group'` → `getByText('One time, per group')`;
  - the link text is exactly `'Explore the demo'`;
  - new `it('shows the figure row as a description list')`: `getByText('Who pays')` / `'1 adult'`, `'Guests'` / `'No cost'`, `'Outing'` / `` `Up to ${GROUP_PASS.maxDurationDays} days` ``, each label a `DT` and value a `DD`;
  - new `it('keeps the full sentence')`: `getByText('One adult pays; everyone they invite joins at no cost. One outing of up to 7 days. No subscription.')` (build the 7 from `GROUP_PASS.maxDurationDays`; match on a `P` element's full `textContent`);
  - `queryByText('Pricing')` is null (eyebrow gone); heading `GROUP_PASS.name` still present.

- [ ] **Step 2: Run** `pnpm --filter @rallvo/web test -- pricing-section` — Expected: FAIL.

- [ ] **Step 3: Implement** a full-width `bg-sand text-ink` band (`scroll-mt-6`), content in the page container: `h2` `font-home-display font-normal text-2xl` `{GROUP_PASS.name}`; a `<dl>` row (`md:grid-cols-[minmax(0,5fr)_repeat(3,minmax(0,2fr))] border-t-[1.5px] border-ink`, cells separated by `border-r border-ink/20`, stacked with bottom rules on phones). The row is one `<dl>` of four `<div>` groups. First group: `<dt className="sr-only">Price</dt>`, then a `<dd>` holding the price `<span data-testid="group-pass-price">` in `font-home-display text-[clamp(3.5rem,6vw,5.5rem)] leading-[0.95] text-coral-deep tabular-nums`, then `PRICE_TAX_NOTE` and "One time, per group" in `text-sm text-slate`. Then three groups of `dt`/`dd`: `dt` `text-sm font-medium text-slate`, `dd` `font-home-display text-3xl text-ink`. Below: the full sentence (`text-slate`), then a ruled foot row with "Available when sign-up opens." (`font-medium text-ink`) and "Explore the demo" (`HOME_BUTTON_ON_SAND`, `/demo`).

- [ ] **Step 4: Run** the web suite, typecheck, lint — Expected: PASS (the `page.test.tsx` checks for "+ applicable taxes" and "Available when sign-up opens." still pass).

- [ ] **Step 5: Stop for the controller.**

---

### Task 6: Contact section and the dark form

**Files:**

- Modify: `components/landing/contact-section.tsx`, `components/contact-form.tsx`
- Modify: `components/contact-form.test.tsx`, `app/page.test.tsx` (contact heading only)

**Interfaces:**

- Consumes: Task 1 tokens, `HOME_FOCUS`, `HOME_BUTTON_PRIMARY`, `HOME_LINK`.
- Produces: `ContactForm` keeps its props, ids (`contact-name`, `contact-sent`, `contact-failed`, `hp_field`, …), validation, honeypot, focus handling and API calls unchanged. Ruling: `ContactForm` is only rendered on the homepage, so it is restyled in place (no `tone` prop). The shared `Input`, `Label`, `Button` in `components/ui/` are **not** edited; dark classes are passed through their `className` (they merge with `tailwind-merge`).

- [ ] **Step 1: Write the failing tests** in `contact-form.test.tsx` (reuse the file's existing helpers for typing and mocking the API):
  - `it('field errors use the dark error style with role alert')`: submit empty, the name error `getByRole('alert')` has classes `text-coral-light`, `bg-ink-3`, `border-coral-light`;
  - `it('a 429 shows the same dark style')`: mock a `rate_limited` result, the `#contact-failed` element has the same three classes and contains a `mailto:hello@rallvo.com` link;
  - `it('the sent message wraps long names')`: submit with an 80-character name (`'A'.repeat(CONTACT_LIMITS.name)`, the maximum that passes validation), `#contact-sent` has `break-words`, `role="status"`, `text-cream`, `bg-ink-3`;
  - `it('dark controls carry no ink ring')`: the name input, the textarea and the Send button className each contain `focus-visible:ring-0` and `focus-visible:outline-coral-light`, and the button contains `disabled:opacity-50`;
  - `it('fields are square dark inputs')`: `getByLabelText('Your name')` has `bg-ink-2`, `border-sage`, `text-cream`, `rounded-none`.

  In `app/page.test.tsx`: heading `'Bring Rallvo to your guests'`; `queryByText('For resorts & attractions', { selector: '#contact p' })` is null.

- [ ] **Step 2: Run** `pnpm --filter @rallvo/web test -- contact-form page` — Expected: FAIL.

- [ ] **Step 3: Implement.**
  - `ContactSection`: `bg-ink border-t border-ink-rule`, no eyebrow, `h2` "Bring Rallvo to your guests" in `font-home-display font-normal text-cream`; the two paragraphs unchanged in words, `text-mint-ink`; the mailto link `HOME_LINK`. Remove the white card: the form sits directly on ink. The no-API paragraph uses `text-mint-ink` with `HOME_LINK`.
  - `ContactForm`: `ERROR_CLASS` → `mt-2 rounded border border-coral-light bg-ink-3 px-3 py-2 text-sm text-coral-light`; inputs/textarea → `rounded-none border-sage bg-ink-2 text-cream placeholder:text-sage hover:border-mint-ink aria-[invalid=true]:border-coral-light` + `HOME_FOCUS` (its `ring-0` parts cancel the shared ink ring); labels `text-sm font-medium text-cream`; Name and Work email side by side from `md` up; submit button `HOME_BUTTON_PRIMARY` (keep `disabled` behaviour, disabled at 50% opacity), not full width from `md` up; the privacy line `text-sm text-sage` with its link `HOME_LINK`; the mailto links inside `FailedLine` and `RateLimitedLine` also use `HOME_LINK` (drop their `font-bold`); sent box `break-words rounded bg-ink-3 p-6 text-cream`. All copy unchanged.

- [ ] **Step 4: Run** the web suite, typecheck, lint — Expected: PASS.

- [ ] **Step 5: Stop for the controller.**

---

### Task 7: Questions, and the page-wide copy rules

**Files:**

- Modify: `components/landing/questions.tsx`
- Modify: `app/page.test.tsx`

**Interfaces:**

- Consumes: Task 1 tokens, fonts, `HOME_FOCUS`.

- [ ] **Step 1: Write the failing tests** in `app/page.test.tsx`:
  - pin the demo links: `getAllByRole('link', { name: 'Explore the demo' })` length 3, and `container.textContent` contains no `→`;
  - `it('no heading on the homepage ends with a full stop')`: every `h1,h2,h3` `textContent.trim()` does not end with `.`;
  - `it('uses no eyebrow class and no bold on display text')`: `container.querySelector('.eyebrow')` is null; no element with class `font-home-display` also has `font-bold`, `font-semibold` or contains a `strong`;
  - keep every existing test in the file passing (links allow-list, anchors, order, landmarks, removed sections, banned words, form labels, no-API branch).

- [ ] **Step 2: Run** `pnpm --filter @rallvo/web test -- page` — Expected: FAIL only where Questions still uses `font-bold` on what becomes display text (and any leftover arrow).

- [ ] **Step 3: Implement** Questions on ink: `h2` "Questions" in `font-home-display font-normal text-cream`; list `border-t border-sage`, each `details` `border-b border-ink-rule`; `summary` in `font-home-display text-xl text-cream` (no bold), `min-h-11`, `HOME_FOCUS`, an `aria-hidden` marker in `text-coral` showing `+` when closed and `–` when open (two spans toggled with `group-open:hidden` / `hidden group-open:inline`; no rotation, since motion is colour only); answers `text-mint-ink max-w-[56ch]`. Questions and answers word for word.

- [ ] **Step 4: Run** the web suite, typecheck, lint — Expected: PASS.

- [ ] **Step 5: Stop for the controller.**

---

### Task 8: End-to-end checks and after-screenshots

**Files:**

- Modify: `e2e/landing-checks.ts`, `e2e/landing.spec.ts`

**Interfaces:**

- Consumes: the finished page from Tasks 1–7.

- [ ] **Step 1: Add the e2e checks.**
  - `landing-checks.ts`: run the existing scrollWidth + axe `color-contrast` loop at **both** 390×844 and 1280×800; add a 320×640 `scrollWidth <= 320` check for `/`. Also run a **full** axe scan (`new AxeBuilder({ page }).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze()`) of `/` at 390 and 1280 and expect 0 violations (Privacy and Terms keep the contrast-only scan: they are out of scope).
    - At 320×640, Ellie's name and her age tag bounding boxes don't intersect.
  - `landing.spec.ts`, new tests on `/`:
    - `'the day sheet is in the accessibility tree'`: `page.getByRole('region', { name: 'Example outing (fictional)' })` is visible and has 3 `listitem`s;
    - `'no uppercase tracked labels on the homepage'`: evaluate every element under `[data-testid="home"]`; none has computed `text-transform: uppercase` together with `letter-spacing` above `0px`;
    - `'Prata is never bold'`: every `.font-home-display` element and every descendant of one has computed `font-weight` ≤ 400;
    - `'focus is visible on the dark page'`: press Tab until "Explore the demo" in the hero is focused; computed `outline-style` is `solid` and `outline-color` is `rgb(243, 148, 125)`;
    - `'reduced motion turns transitions off'`: new context with `reducedMotion: 'reduce'`; the hero primary button's computed `transition-duration` is `0s` and `transition-property` is `none`;
    - `'error and too-many states pass axe on dark'`: submit the empty form → axe `color-contrast` on `#contact` is clean; then fill it, route `**/v1/contact` to 429, submit → axe clean again;
    - `'Privacy and Terms keep the default footer'`: `/privacy` and `/terms` each show "Better experiences, together." in the footer; titles are `Privacy policy | Rallvo` and `Terms of use | Rallvo`.
  - Keep the existing e2e tests unchanged (they only use labels and roles that still exist).

- [ ] **Step 2: Run e2e** (local Postgres + Mailpit must be up; never port 3000):

Run: `PLAYWRIGHT_PORT=3300 PLAYWRIGHT_API_PORT=3301 pnpm --filter @rallvo/web test:e2e e2e/landing.spec.ts e2e/demo.spec.ts`
then `PLAYWRIGHT_PORT=3300 PLAYWRIGHT_API_PORT=3301 pnpm --filter @rallvo/web test:e2e:no-api`
Expected: all PASS, axe 0 violations at 390 and 1280.

- [ ] **Step 3: Full verification**

Run (from the repo root): `pnpm --filter @rallvo/web test && pnpm --filter @rallvo/web typecheck && pnpm --filter @rallvo/web lint && pnpm --filter @rallvo/web build && pnpm exec prettier --check apps/web`
Expected: all PASS; the build succeeds with the fonts downloaded at build time.

- [ ] **Step 4: After-screenshots (controller, not committed).** With a dev server on port 3300, capture `/` full-page at 1280 and 390 into the scratchpad (`…/scratchpad/hm/after/`), plus `/privacy` at 1280 to show it is unchanged, and put them beside the mockup screenshots for the founder.

- [ ] **Step 5: Stop for the controller** (then `/code-review high` + multi-llm-review on the whole diff, then the commit proposal).
