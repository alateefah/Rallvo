# Homepage Gallery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convert the homepage on this branch from the superseded dark "Day sheet" build to the
approved light "Gallery" design (mockup A), keeping the copy, structure and tests already built.

**Architecture:** The branch already has the homepage wrapper, homepage metadata, the
`SiteNav`/`SiteFooter` `tone` prop, the outing rows and form-state tests (dark styling). Each task
re-skins one area to the Gallery tokens; Sentient is fetched at build time by its own uncached
script and loaded with a CSS `@font-face`; Hanken Grotesk and Plex Mono stay on `next/font/google`.
The light class strings are added under new `GALLERY_*` names, and each task moves its own area onto
them, so the page renders correctly and the suite stays green between tasks. Each converted section
sets its own ground (`bg-cream`, `bg-sand` or `bg-ink`). The wrapper stays dark until Task 8, which
switches it to cream, then removes the dark tokens and the old `HOME_*` strings once nothing uses them.

**Tech Stack:** Next.js 15 App Router, React 19, Tailwind 3, `next/font/google`, Turborepo, Jest +
RTL (ts-jest), Playwright + axe, pnpm 9, Node 26. New dev dependency: `fflate` (zip extraction).

**Spec:** `docs/superpowers/specs/2026-12-24-homepage-gallery-design.md` (read it first; it fixes
every word of copy and every colour pair). Design rules: `docs/DESIGN.md` §3.1, §4, §5, §8.
Reference look: `docs/superpowers/specs/assets/2026-12-24-gallery-mockup-1280.png` and
`…-390.png`; mockup HTML (read-only):
`/private/tmp/claude-501/-Users-alateefah-Documents-repos/ad7e052a-debd-41d6-971e-3e7323d385bb/scratchpad/hm/a/index.html`.

## As-built notes (2026-12-24)

- The shadow is `shadow-lift` (`boxShadow.lift`): a `boxShadow.card` key shared its name with the `card` colour, so `shadow-card` also set a white shadow colour. A test now fails if a colour and a shadow share a name.
- Hero breakpoints: one column below `lg`; the print is full width below `xl`; the outing card overlaps the print's side only from `xl` (`xl:absolute xl:-left-10 xl:-bottom-8`) and sits under the print, overlapping its bottom edge, below that. The stage is capped at 520 px below `lg`. The Ellie (out of date) row stacks its tag under the lines at every width.

## Global Constraints

- Repo `/Users/alateefah/Documents/repos/Rallvo-landing`, branch `feature/landing-day-sheet`. Paths below are under `apps/web/` unless they start with the repo root.
- **Never commit or stage.** The controller shows the founder the diff and commits only after an explicit yes.
- **Never use port 3000** (the founder's other service), nor 3100/3200 (running servers). e2e: `PLAYWRIGHT_PORT=3300 PLAYWRIGHT_API_PORT=3301 pnpm --filter @rallvo/web test:e2e`. A manual look: start your own `next dev --port 3400`… only if 3400 is free, and stop it after.
- Never read or print `apps/api/.env`, `packages/database/.env` or `apps/web/.env.local`.
- **Sentient font files are never committed** and never modified (no subsetting, renaming or conversion).
- Every word not in the spec's "Copy changes" / "Section labels" tables stays word for word, including list items' full stops. Copy never uses safe, tracked, guaranteed, found or monitor.
- Headings on `/` have no trailing full stop. No eyebrows, uppercase or letter-spaced labels on `/`.
- Sentient: weight 300 (Light), 400 only where a size needs it; never bold, no `<strong>` in Sentient text. Hanken Grotesk 400 body, 500 labels/emphasis/buttons; **no 700 anywhere on `/`** (no `font-bold`, `font-semibold`). Plex Mono 400 only for report ages.
- Colours only from the spec's contrast table. Never `teal` text on `teal-tint` (use `teal-deep`); never `coral-ink` text on `sand`.
- Shadows only on the hero print, the outing card and the contact form card (`shadow-lift`). No `rounded-full` except the logo mark. Buttons 48 px (`min-h-12`), 4 px radius (`rounded`).
- Motion: `transition-colors` only (150–220 ms) + `active:scale-[0.98]` on the primary button; all off under `motion-reduce` (`motion-reduce:transition-none motion-reduce:duration-0 motion-reduce:active:scale-100`).
- Privacy and Terms render exactly as today: `tone="default"` header/footer, tagline "Better experiences, together.", their titles. `.eyebrow` in `globals.css` stays.
- Price and day count only from `GROUP_PASS` / `formatCad` / `PRICE_TAX_NOTE`.
- New Tailwind tokens are added under new names; existing token values never change.
- Verification per task (from the repo root): `pnpm --filter @rallvo/web test`, `pnpm --filter @rallvo/web typecheck`, `pnpm --filter @rallvo/web lint`, `pnpm exec prettier --check <changed files>`.

## Review Focus

1. **Sentient missing on a production deploy** (Fontshare down, file changed upstream, or a cached Turbo build): the deploy must fail, not ship Georgia. → Task 2 tests the production exit code and that `build` depends on the uncached `fonts` task.
2. **Narrow phones (320 px) and tablets (768–1024 px)** with the overlapping card, the large Sentient headline and the stale tag: no horizontal scroll, the card's name, status and tag never overlap. → Task 9 checks `scrollWidth` and bounding boxes at 320, 768 and 1024.
3. **Keyboard users** on the light page and on the ink contact band: the outline is `coral-ink` on light grounds and `coral-light` on the ink band, never invisible. → Task 9 tabs to an element in each and checks the computed outline colour.
4. **Hover on the sand panel**: the quiet button inside the `sand` panel must still show a hover change. → Task 5 asserts the panel's button uses the on-sand quiet recipe.
5. **The licence credit** silently lost (e.g. footer refactor): `/` must always show the full credit with both links while the stand-in photo is used. → Task 3 unit test; Task 9 e2e.

---

### Task 1: Light foundation — tokens, fonts, class strings

**Files:**

- Modify: `tailwind.config.ts`, `lib/home-fonts.ts`, `app/globals.css`, `components/landing/home-styles.ts`, `app/page.test.tsx`, `test/next-font-google.mock.ts`

**Interfaces:**

- Produces Tailwind colours (new names): `card` `#FFFEFB`, `rule` `#DCD5C5`, `ink-soft` `#2F4943`, `muted` `#5B6B66`, `on-ink` `#DCE5E1`. Reused unchanged: `cream`, `sand`, `ink`, `line`, `coral.ink/deep/light/tint`, `teal.deep/tint`, `stale.DEFAULT/border/tint`. Keep the dark tokens (`ink-2`, `ink-3`, `ink-rule`, `mint-ink`, `sage`, `stale-dark`) for now — Task 8 removes them.
- Produces `boxShadow.lift`: `0 0 0 1px rgb(23 53 47 / 0.05), 0.5px 1px 1px rgb(23 53 47 / 0.07), 3px 8px 14px -6px rgb(23 53 47 / 0.12), 14px 36px 64px -28px rgb(23 53 47 / 0.26)` (class `shadow-lift`).
- Produces font families: `font-home-display` → `['Sentient', 'Georgia', 'serif']`; `font-home-sans` → `['var(--font-home-sans)', 'system-ui', 'sans-serif']`; `font-home-mono` unchanged.
- `lib/home-fonts.ts`: `Hanken_Grotesk({ weight: ['400','500'], subsets: ['latin'], display: 'swap', variable: '--font-home-sans', fallback: ['system-ui','sans-serif'] })` replaces Manrope; Prata removed; Plex Mono unchanged. `homeFontVariables` = sans + mono variables. Update the font mock to export `Hanken_Grotesk` (className `Hanken_Grotesk`, variable `Hanken_Grotesk-var`).
- `app/globals.css`: two `@font-face` rules, family `"Sentient"`, `src: url('/fonts/sentient/Sentient-Light.woff2') format('woff2')` weight 300 and `…/Sentient-Regular.woff2` weight 400, `font-style: normal`, `font-display: swap`.
- `components/landing/home-styles.ts`: **add** these under new names. The existing `HOME_*` strings keep their current (dark) values and stay exported until Task 8, so unconverted sections and their tests are untouched:
  - `GALLERY_FOCUS` — `focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral-ink focus-visible:ring-0 focus-visible:ring-offset-0`
  - `GALLERY_FOCUS_ON_INK` — same with `outline-coral-light`
  - `GALLERY_BUTTON_PRIMARY` — `bg-ink text-cream hover:bg-ink-soft`, `min-h-12 rounded px-6 font-medium`, the press + motion-reduce classes, `disabled:opacity-50`, `GALLERY_FOCUS`
  - `GALLERY_BUTTON_QUIET` — `border border-ink bg-transparent text-ink hover:bg-sand`, same size/radius/weight/transition/focus, no press
  - `GALLERY_BUTTON_QUIET_ON_SAND` — as `GALLERY_BUTTON_QUIET` but `hover:bg-card`
  - `GALLERY_LINK` — `text-ink underline decoration-coral-ink underline-offset-4` + `GALLERY_FOCUS`
  - `GALLERY_LINK_ON_INK` — `text-cream underline decoration-coral-light underline-offset-4` + `GALLERY_FOCUS_ON_INK`
- `HomePage` wrapper and `viewport.themeColor` do **not** change in this task (Task 8 switches them).

- [ ] **Step 1: Update the tests** in `app/page.test.tsx`: the wrapper has the classes `Hanken_Grotesk-var` and `IBM_Plex_Mono-var` (not `Prata-var`, `Manrope-var`); body has none. Add `it('gallery styles never use bold')`: none of the `GALLERY_*` strings contains `font-bold` or `font-semibold`; `GALLERY_BUTTON_QUIET_ON_SAND` contains `hover:bg-card`; `GALLERY_FOCUS` contains `outline-coral-ink` and `GALLERY_FOCUS_ON_INK` contains `outline-coral-light`.
- [ ] **Step 2: Run** `pnpm --filter @rallvo/web test -- app/page.test.tsx` — Expected: FAIL.
- [ ] **Step 3: Implement** the Interfaces above.
- [ ] **Step 4: Run** the web suite, typecheck, lint — Expected: PASS, with no existing assertion edited apart from the font-variable ones.
- [ ] **Step 5: Stop for the controller.**

---

### Task 2: Sentient fetch step

**Files:**

- Create: `scripts/fetch-sentient.cjs`, `scripts/fetch-sentient.test.ts`
- File rules: the `.cjs` file starts with `/* eslint-disable @typescript-eslint/no-require-imports */` (the repo's `next/typescript` lint flags `require` in .cjs too; same rule `lib/design-tokens.test.ts` disables). The test file starts with the docblock `/** @jest-environment node */` (the suite default is jsdom, which lacks `fetch`/`Response`/`TextEncoder` and would load fflate's browser build).
- Modify: `package.json` (scripts, devDependency `fflate`), `jest.config.js` (testMatch adds `<rootDir>/scripts/**/*.test.ts`), repo-root `turbo.json`, repo-root `.gitignore`

**Interfaces:**

- `scripts/fetch-sentient.cjs` exports `async function fetchSentient({ fetchImpl, destDir, isProduction, log }): Promise<'ok' | 'skipped' | 'failed'>` and, when run directly (`require.main === module`), calls it with `globalThis.fetch`, `path.join(__dirname, '../public/fonts/sentient')`, `isProduction` (below), `console`, then `process.exit(result === 'failed' && isProduction ? 1 : 0)`.
- `isProduction` uses the same rule as `lib/site-env.ts`: `NEXT_PUBLIC_SITE_ENV === 'production'`, or `NEXT_PUBLIC_SITE_ENV` unset and `VERCEL_ENV === 'production'`. Export it as `isProductionEnv(env: NodeJS.ProcessEnv): boolean`.
- Pinned constants in the file: `SOURCE_URL = 'https://api.fontshare.com/v2/fonts/download/sentient'`; `FILES = { 'Sentient-Light.woff2': '1fbe20abed86cf809102debf40dbfb144c4afa9cfbc68f5a770e6f768085dbe3', 'Sentient-Regular.woff2': '6d7aa67a71b6e507853a59fbe952df16823bd80801ba60d88304122110389e2d' }`; zip path prefix `Sentient_Complete/Fonts/WEB/fonts/`.
- Behaviour: if both files already exist in `destDir` with matching SHA-256 → `'skipped'`. Otherwise fetch the zip, unzip in memory with `fflate.unzipSync`, verify both checksums, and only then write both files (`'ok'`). Any network error, non-2xx, missing entry or checksum mismatch → write nothing, `log.warn(...)` (or `log.error` when production) → `'failed'`.
- `package.json` scripts: `"fonts": "node scripts/fetch-sentient.cjs"`, `"dev": "pnpm run fonts && next dev"`, `"build": "pnpm run fonts && next build"` (covers Vercel running the package script directly).
- `turbo.json`: add task `"fonts": { "cache": false }`; `build.dependsOn` becomes `["^build", "fonts"]` (a cached `build` still re-runs `fonts`).
- `.gitignore`: add `apps/web/public/fonts/sentient/`.

- [ ] **Step 1: Write the failing tests** in `scripts/fetch-sentient.test.ts` (build a real zip in the test with `fflate.zipSync` holding two byte arrays; compute their SHA-256 and inject a `FILES` override — so export `fetchSentient` with an optional `files` parameter defaulting to the pinned `FILES`; use a temp dir from `fs.mkdtempSync`):
  - `it('writes exactly the two pinned files on a good download')` → result `'ok'`, `readdirSync(destDir).sort()` equals the two names;
  - `it('skips when both files are already present and match')` → second call returns `'skipped'` and `fetchImpl` was called once in total;
  - `it('writes nothing on a checksum mismatch')` → `'failed'`, destDir empty;
  - `it('writes nothing when the network fails')` (fetchImpl rejects) and `it('… on a non-2xx response')` → `'failed'`, destDir empty;
  - `it('exits non-zero only in production')`: run the file with `child_process.spawnSync(process.execPath, [script], { env: { …, VERCEL_ENV: 'production', SENTIENT_URL: 'http://127.0.0.1:9/' } })` → status 1; same with `NEXT_PUBLIC_SITE_ENV: 'production'` and no `VERCEL_ENV` → status 1; with neither → status 0. (So the runner reads an optional `SENTIENT_URL` override, test-only, defaulting to `SOURCE_URL`; and `destDir` override `SENTIENT_DEST` pointing at a temp dir.)
  - `it('isProductionEnv matches lib/site-env')`: `{NEXT_PUBLIC_SITE_ENV:'production'}` → true; `{VERCEL_ENV:'production'}` → true; `{VERCEL_ENV:'production', NEXT_PUBLIC_SITE_ENV:'staging'}` → false; `{VERCEL_ENV:'preview'}` → false; `{}` → false.
  - `it('the font folder is git-ignored')`: `spawnSync('git', ['check-ignore', 'apps/web/public/fonts/sentient/x.woff2'], { cwd: repoRoot })` → status 0.
  - `it('build depends on the uncached fonts task')`: parse repo-root `turbo.json`; `tasks.fonts.cache === false` and `tasks.build.dependsOn` contains `'fonts'`.
- [ ] **Step 2: Run** `pnpm --filter @rallvo/web test -- scripts/fetch-sentient` — Expected: FAIL (module missing).
- [ ] **Step 3: Implement** the Interfaces. `pnpm --filter @rallvo/web add -D fflate`.
- [ ] **Step 4: Run** the tests, then the real step once: `pnpm --filter @rallvo/web fonts` → prints ok, `apps/web/public/fonts/sentient/` has the two files, `git status` shows nothing under it. Then web suite, typecheck, lint — Expected: PASS.
- [ ] **Step 5: Stop for the controller.**

---

### Task 3: Light header and footer, with the photo credit

**Files:**

- Modify: `components/brand.tsx`, `components/landing/site-nav.tsx`, `components/landing/site-footer.tsx`, `components/landing/site-chrome.test.tsx`, `app/page.tsx`, `app/page.test.tsx`

**Interfaces:**

- Consumes: Task 1 tokens and `GALLERY_FOCUS`, `GALLERY_BUTTON_QUIET`, `GALLERY_LINK`.
- Produces: `SiteTone = 'default' | 'home'` (rename `'dark'` → `'home'`; `app/page.tsx` passes `tone="home"`). The `'default'` branches and their snapshots stay byte-identical.
- `Brand` gains an optional prop `weight?: 'bold' | 'medium'` (default `'bold'`, so every existing caller renders byte-identically); `'medium'` swaps `font-bold` for `font-medium`. The home nav and home footer pass `weight="medium"`.
- Exported constant `PHOTO_CREDIT = { title: 'Swimming Pool in a hotel in Tamil Nadu 03', author: 'Kritzolina', fileUrl: 'https://commons.wikimedia.org/wiki/File:Swimming_Pool_in_a_hotel_in_Tamil_Nadu_03.jpg', licence: 'CC BY-SA 4.0', licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' }` from `components/landing/photo-credit.ts`.

- [ ] **Step 1: Update the tests** in `site-chrome.test.tsx`: the home nav bar has `bg-cream` and `border-rule` (not `bg-ink`); the four links and "Try the demo" render; every link in the home nav and home footer has `focus-visible:outline-coral-ink`. Home footer: no tagline; the credit paragraph's text is exactly `Pool photograph: “Swimming Pool in a hotel in Tamil Nadu 03” by Kritzolina, CC BY-SA 4.0, resized and colour-treated, via Wikimedia Commons`; link `“Swimming Pool in a hotel in Tamil Nadu 03”` → `fileUrl`; link `CC BY-SA 4.0` → `licenceUrl`. Default footer: no credit (`queryByText(/Pool photograph/)` null). The home nav and home footer contain no element with `font-bold`; `render(<Brand />)` still has `font-bold` (default unchanged). In `app/page.test.tsx` add the two Wikimedia/CC URLs to `ALLOWED`. Default snapshots unchanged.
- [ ] **Step 2: Run** `pnpm --filter @rallvo/web test -- site-chrome page` — Expected: FAIL.
- [ ] **Step 3: Implement.** Home nav: full-width `bg-cream border-b border-rule`, `<Brand weight="medium" />` (not inverse), links `text-ink-soft hover:text-ink` Hanken 500, "Try the demo" `GALLERY_BUTTON_QUIET` (`min-h-11` allowed). Home footer: `bg-cream border-t border-rule`, `<Brand weight="medium" />`, the three links `GALLERY_LINK` text-sm; a base row (`border-t border-rule`, `text-xs text-muted`, flex wrap, space-between): `© {year} Rallvo. All rights reserved.` left, the credit right (its two links `text-muted underline decoration-coral-ink` + `GALLERY_FOCUS`). Credit text built from `PHOTO_CREDIT`.
- [ ] **Step 4: Run** the web suite, typecheck, lint — Expected: PASS, default snapshots unchanged.
- [ ] **Step 5: Stop for the controller.**

---

### Task 4: Hero, the matted photo and the outing card

**Files:**

- Create: `public/images/pool.jpg` (from the mockup's stand-in, resized), `components/landing/outing-card.tsx` (rename of `day-sheet.tsx`), `components/landing/outing-card.test.tsx` (rename of `day-sheet.test.tsx`)
- Delete: `components/landing/day-sheet.tsx`, `components/landing/day-sheet.test.tsx`
- Modify: `components/landing/hero.tsx`

**Interfaces:**

- Consumes: Task 1 tokens, `shadow-lift`, `GALLERY_BUTTON_PRIMARY`, `GALLERY_LINK`; `ClockIcon`.
- Produces: `OutingCard(): JSX.Element`, `OUTING_ROWS: readonly OutingRow[]`, `interface OutingRow { child: string; status: string; sharedBy: string; age: string; stale: boolean }` (same values as today's `DAY_SHEET_ROWS`).

- [ ] **Step 1: Make the photo.** `sips -Z 1200 <scratchpad>/hm/a/pool.jpg --out apps/web/public/images/pool.jpg` (scratchpad = the mockup folder in the plan header). Check: width 1200, under 400 KB (if larger, `sips -s formatOptions 80`).
- [ ] **Step 2: Move the tests** to `outing-card.test.tsx` and adjust: no element in the card has a `md:grid-cols-` class (one stacked row layout at every width); same row/region/list assertions on `OutingCard`; the heading line has "Palm Cove, Saturday" and "5 adults in this outing"; the stale row (the `li` containing "Out of date · 40 min ago") has classes `bg-stale-tint`, `border-dashed`, `border-stale-border`; the recent age tags have `text-teal-deep` and `bg-teal-tint`; the note text is outside the card element. In a hero test (add to `app/page.test.tsx`): the `img` with `src` containing `/images/pool.jpg` has `alt=""` and sits inside an `aria-hidden="true"` element; no text "Palm Cove" appears outside the outing card (no caption).
- [ ] **Step 3: Run** `pnpm --filter @rallvo/web test -- outing-card page` — Expected: FAIL.
- [ ] **Step 4: Implement** per the spec's "The hero" and "The outing card" and mockup A:
  - the hero section sets its own ground `bg-cream` (the wrapper is still ink until Task 8); hero grid `md:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]`, items centred; h1 `font-home-display font-light text-ink text-[clamp(2.75rem,4.6vw+0.75rem,5rem)] leading-[1.04]`; the two sentences `text-lg text-ink-soft max-w-[34ch]`, each its own `<p>`; actions `GALLERY_BUTTON_PRIMARY` "Explore the demo" + `GALLERY_LINK` "Resorts: talk to us";
  - the print: `aria-hidden` wrapper, `bg-card shadow-lift rounded-sm p-4 pb-10`, `md:w-[74%] md:ml-auto`, `next/image` of `/images/pool.jpg` with `alt=""`, `unoptimized`, `fill` inside a `relative aspect-[4/5]` box, `object-cover`, style `filter: sepia(0.22) saturate(0.85) contrast(0.95)`;
  - the card: from `lg` `lg:absolute lg:-left-10 lg:bottom-0 lg:w-[340px]`; below `lg` `relative -mt-24 mx-4 max-w-[340px]` (it overlaps the print's bottom edge instead of its side, so 768–1023 px can't spill past the column); `bg-card shadow-lift rounded-sm p-6`; the region and list as today (`role="region"`, label "Example outing (fictional)", `<ul role="list">`); names Sentient 300 `text-ink`; status `text-ink-soft text-sm`, shared line `text-muted text-xs`; age tags `font-home-mono text-[0.8125rem] rounded px-2 py-1 text-teal-deep bg-teal-tint`; stale `li` `bg-stale-tint border border-dashed border-stale-border rounded px-3`, its status + tag `text-stale`; each row is one stacked layout at every width: name, then status and shared line, the age tag on the right (`grid-cols-[minmax(0,1fr)_auto]`), and below 400 px the tag drops under the lines (keep today's `max-[399px]:` rule); drop today's `md:grid-cols-[…4fr_5fr_3fr]` row grid; the tag may wrap (no `whitespace-nowrap`);
  - the note `text-xs text-muted` under the card, outside it.
- [ ] **Step 5: Run** the web suite, typecheck, lint — Expected: PASS.
- [ ] **Step 6: Stop for the controller.**

---

### Task 5: Audience split and How it works

**Files:** Modify `components/landing/audience-split.tsx`, `components/landing/how-it-works.tsx`, `app/page.test.tsx`

**Interfaces:** Consumes `GALLERY_BUTTON_PRIMARY`, `GALLERY_BUTTON_QUIET_ON_SAND`, tokens.

- [ ] **Step 1: Update the tests:** headings, lead lines and the nine points stay asserted as today; `#partners` has `bg-sand`; its "Talk to us about a pilot" link className contains `hover:bg-card`; How rows each render a step number "01"/"02"/"03" inside an `aria-hidden="true"` element, in order; the three `MOMENTS` texts unchanged.
- [ ] **Step 2: Run** `pnpm --filter @rallvo/web test -- page` — Expected: FAIL.
- [ ] **Step 3: Implement.** Audience: section `bg-cream border-t border-rule`; two equal columns; families plain; resorts `#partners` panel `bg-sand rounded p-10` (no shadow); each column h2 `font-home-display font-light text-ink text-[clamp(2rem,2.5vw+1rem,3.5rem)]`, lead `text-lg text-ink`, ruled list (`border-t border-ink`, each `li` `py-4 border-b border-rule text-ink-soft`), button (families `GALLERY_BUTTON_PRIMARY`, resorts `GALLERY_BUTTON_QUIET_ON_SAND`). How: section `bg-cream border-t border-rule`; h2 as above `max-w-[16ch]`; rows `border-t border-ink`, each row `grid md:grid-cols-[3rem_minmax(0,7fr)_minmax(0,5fr)] py-8 border-b border-rule`: number `text-sm text-muted` (Hanken, `aria-hidden`), pain `font-home-display font-light text-2xl text-ink`, answer lead `font-medium text-ink`, body `text-ink-soft`.
- [ ] **Step 4: Run** the web suite, typecheck, lint — Expected: PASS.
- [ ] **Step 5: Stop for the controller.**

---

### Task 6: Pricing

**Files:** Modify `components/pricing-section.tsx`, `components/pricing-section.test.tsx`, `app/page.test.tsx` if needed

**Interfaces:** Consumes `GALLERY_BUTTON_PRIMARY`, tokens.

- [ ] **Step 1: Update the tests:** the `dl` has exactly three groups: `Paid`/`Once`, `Covers`/`One group`, `Outing length`/`` `Up to ${GROUP_PASS.maxDurationDays} days` `` (each `DT`/`DD`); `queryByText('One time, per group')` and `queryByText('Who pays')` are null; price, `+ applicable taxes`, the full sentence (one `P`, built from `GROUP_PASS.maxDurationDays`), "Available when sign-up opens.", one link "Explore the demo" → `/demo`, no form/button stay asserted.
- [ ] **Step 2: Run** `pnpm --filter @rallvo/web test -- pricing-section` — Expected: FAIL.
- [ ] **Step 3: Implement** section `bg-cream border-t border-rule`, `md:grid-cols-2`. Left: h2 `font-home-display font-light text-2xl text-ink` `{GROUP_PASS.name}`, price `font-home-display font-light text-ink text-[clamp(3.5rem,7vw,6rem)] leading-none tabular-nums` (`data-testid`), `PRICE_TAX_NOTE` `text-sm text-muted`. Right: `<dl>` grid of three (`border-t border-ink`, cells `py-4`, `dt` `text-sm text-muted`, `dd` `font-home-display font-light text-xl text-ink`), the sentence `text-ink-soft`, "Available when sign-up opens." `font-medium text-ink`, `GALLERY_BUTTON_PRIMARY`. Keep `id="pricing"` and `scroll-mt-6`.
- [ ] **Step 4: Run** the web suite, typecheck, lint — Expected: PASS.
- [ ] **Step 5: Stop for the controller.**

---

### Task 7: Contact band and the light form card

**Files:** Modify `components/landing/contact-section.tsx`, `components/contact-form.tsx`, `components/contact-form.test.tsx`, `app/page.test.tsx`

**Interfaces:** Consumes `GALLERY_BUTTON_PRIMARY`, `GALLERY_LINK`, `GALLERY_LINK_ON_INK`, `GALLERY_FOCUS`, tokens. `ContactForm` behaviour, ids and copy unchanged; shared `components/ui/*` not edited.

- [ ] **Step 1: Update the tests** in `contact-form.test.tsx`: field errors and `#contact-failed` (also the 429 case) have `text-coral-deep`, `bg-coral-tint`, `rounded`; `#contact-sent` has `text-teal-deep`, `bg-teal-tint`, `rounded`, `break-words`, `role="status"`, its first line has `font-medium` and no `font-bold`; fields have `rounded-none`, `border-0`, `border-b`, `border-line`, `bg-transparent`, `text-ink`, `focus-visible:outline-coral-ink`, `focus-visible:ring-0`, `disabled:opacity-50`; the Send button has `bg-ink`, `focus-visible:ring-0`, not `focus-visible:ring-2`; the privacy line has `text-muted` and its link `decoration-coral-ink`; no element in the form has `font-bold` or `font-semibold`. In `app/page.test.tsx`: the contact heading text unchanged; `#contact` has `bg-ink`; the section's mailto link className contains `decoration-coral-light`; the form/no-API content sits in an element with `bg-card` and `shadow-lift`.
- [ ] **Step 2: Run** `pnpm --filter @rallvo/web test -- contact-form page` — Expected: FAIL.
- [ ] **Step 3: Implement.** Section `bg-ink`, h2 `font-home-display font-light text-cream`, paragraphs `text-on-ink`, mailto `GALLERY_LINK_ON_INK`. Right: `bg-card shadow-lift rounded-sm p-10 text-ink-soft` card holding the form or the no-API paragraph (its mailto `GALLERY_LINK`). Form: labels `text-sm font-medium text-ink`; inputs/textarea `rounded-none border-0 border-b border-line bg-transparent px-0 text-ink hover:border-ink focus-visible:border-ink placeholder:text-muted aria-[invalid=true]:border-coral-deep disabled:opacity-50` + `GALLERY_FOCUS`; Name and Work email side by side from `md`; Send `GALLERY_BUTTON_PRIMARY` (not full width from `md`); `ERROR_CLASS` `mt-2 rounded bg-coral-tint px-3 py-2 text-sm text-coral-deep`; failed/too-many mailto links `GALLERY_LINK` (no bold); sent box `break-words rounded bg-teal-tint p-6 text-teal-deep`, first line `font-medium`; privacy line `text-sm text-muted`, link `GALLERY_LINK`.
- [ ] **Step 4: Run** the web suite, typecheck, lint — Expected: PASS.
- [ ] **Step 5: Stop for the controller.**

---

### Task 8: Questions, the cream wrapper, page-wide rules, and removing the dark leftovers

**Files:** Modify `components/landing/questions.tsx`, `app/page.tsx`, `app/page.test.tsx`, `tailwind.config.ts`, `components/landing/home-styles.ts`, `lib/home-fonts.ts` (if anything dark remains), any file still referencing removed names

- [ ] **Step 1: Write the tests** in `app/page.test.tsx`: theme colour `'#FBFAF6'`; the wrapper has `bg-cream` and `text-ink-soft` (not `bg-ink`, `text-mint-ink`); `getAllByRole('link', { name: 'Explore the demo' })` length 3 and no `→` in the page text; no `h1,h2,h3` ends with `.`; no `.eyebrow`; no element on `/` has `font-bold` or `font-semibold`; no `.font-home-display` element contains `strong`; the Questions summaries and answers unchanged. Add `it('the dark tokens are gone')` reading `tailwind.config.ts` source: none of `ink-2`, `ink-3`, `ink-rule`, `mint-ink`, `sage`, `stale-dark` appears; and `home-styles.ts` exports no name starting with `HOME_` (only `GALLERY_*` remain).
- [ ] **Step 2: Run** `pnpm --filter @rallvo/web test -- page` — Expected: FAIL.
- [ ] **Step 3: Implement.** Wrapper `className={`${homeFontVariables} font-home-sans bg-cream text-ink-soft`}`; `viewport.themeColor` `#FBFAF6`. Questions: section `bg-cream border-t border-rule`, `md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]`; h2 `font-home-display font-light text-ink`; list `border-t border-ink`, `details` `border-b border-rule`; `summary` `font-home-display font-light text-xl text-ink min-h-11` + `GALLERY_FOCUS`, an `aria-hidden` marker in `text-coral-ink` showing `+` closed and `–` open (two spans toggled with `group-open:`), no rotation; answers `text-ink-soft max-w-[56ch]`. Remove the dark tokens and every `HOME_*` string; grep `app components lib` for each removed name and fix any reference.
- [ ] **Step 4: Run** the web suite, typecheck, lint, and `pnpm --filter @rallvo/web build` — Expected: PASS; build log shows the fonts step.
- [ ] **Step 5: Stop for the controller.**

---

### Task 9: End-to-end checks and after-screenshots

**Files:** Modify `e2e/landing-checks.ts`, `e2e/landing.spec.ts`

- [ ] **Step 1: Add / keep the e2e checks** (run `pnpm --filter @rallvo/web fonts` first so the Sentient load test runs rather than skips):
  - `landing-checks.ts`: contrast + `scrollWidth` loop at 390×844, 768×1024, 1024×768 and 1280×800 for `/`, `/privacy`, `/terms`; `/` at 320×640 has `scrollWidth <= 320`; full axe (`withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa'])`) of `/` at 390 and 1280 → 0 violations.
  - `landing.spec.ts` on `/`:
    - `'the outing card is in the accessibility tree'`: region "Example outing (fictional)" with 3 `listitem`s;
    - `'the name and tag never overlap'`: at 320, 768 and 1024 wide, for each row, the name's, the status line's and the age tag's bounding boxes don't intersect, and the card stays inside the viewport;
    - `'no uppercase tracked labels, no bold'`: no element under `[data-testid="home"]` has computed `text-transform: uppercase` with `letter-spacing` > 0, or `font-weight` ≥ 600;
    - `'Sentient loads for headings'`: `test.skip` with the message "Sentient files missing: run pnpm --filter @rallvo/web fonts" when `apps/web/public/fonts/sentient/Sentient-Light.woff2` doesn't exist (checked with `fs.existsSync`; the Playwright web server runs `next dev` directly and skips the fonts step); otherwise `document.fonts.check('300 48px Sentient')` is true after `document.fonts.ready`. Always (not skipped): the h1's computed `font-family` starts with `Sentient`;
    - `'Sentient text is never above 400'`: every element under `[data-testid="home"]` with visible text whose computed `font-family` starts with `Sentient` has `font-weight` ≤ 400;
    - `'focus is visible on light and on ink'`: Tab to the hero "Explore the demo" → computed `outline-color` `rgb(195, 54, 19)`; focus the contact section's mailto link → `rgb(243, 148, 125)`;
    - `'reduced motion turns transitions off'`: with `reducedMotion: 'reduce'` the hero primary button's `transition-duration` is `0s`;
    - `'error and too-many states pass axe'`: empty submit → axe on `#contact` clean; fill, 429, submit → clean;
    - `'the photo credit is on the homepage only'`: `/` footer has both credit links with the spec's URLs; `/privacy` and `/terms` have no "Pool photograph" text, do have "Better experiences, together.", and titles `Privacy policy | Rallvo` / `Terms of use | Rallvo`.
- [ ] **Step 2: Run** `PLAYWRIGHT_PORT=3300 PLAYWRIGHT_API_PORT=3301 pnpm --filter @rallvo/web test:e2e e2e/landing.spec.ts e2e/demo.spec.ts` and `PLAYWRIGHT_PORT=3300 PLAYWRIGHT_API_PORT=3301 pnpm --filter @rallvo/web test:e2e:no-api` — Expected: all PASS.
- [ ] **Step 3: Full verification** (repo root): `pnpm --filter @rallvo/web test && pnpm --filter @rallvo/web typecheck && pnpm --filter @rallvo/web lint && pnpm build && pnpm exec prettier --check apps/web` — Expected: PASS; `git status` shows no font files.
- [ ] **Step 4: After-screenshots (controller, not committed):** `/` full page at 1280 and 390 and `/privacy` at 1280 into the scratchpad, beside `docs/superpowers/specs/assets/2026-12-24-gallery-mockup-*.png`, for the founder.
- [ ] **Step 5: Stop for the controller** (then `/code-review high` + multi-llm-review on the whole branch diff, then the commit/PR proposal).
