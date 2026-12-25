# /demo Ink log Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle `/demo` to the approved "Ink log" mockup inside the Gallery system, with the
engine's middle-dot strings replaced by structured fields.

**Architecture:** The engine (`lib/demo/engine.ts`) gains structured fields (`report`,
`reportAge`, `askForUpdate`, timeline `quote`) and comma/colon wording. The 500-line
`demo-player.tsx` is split: the Children/People card and the Activity panel move to their own
files under `components/demo/`, then the player shell is restyled. The page gets the homepage
fonts and chrome. A Playwright file checks every state.

**Tech Stack:** Next.js 15 App Router, Tailwind 3 (`cn` not needed; class strings), Jest +
Testing Library (jsdom), Playwright + `@axe-core/playwright`. pnpm. Node 26.

**Spec:** `docs/superpowers/specs/2026-12-24-demo-ink-log-design.md` (read it first; its Copy
changes table and Decided section are the source of every value below). Mockup screenshots:
`docs/superpowers/specs/assets/2026-12-24-demo-ink-log-mockup-{1280,390}.png`.

## Global Constraints

- UI-only restyle: no element, field, button or behaviour removed (DESIGN.md §1.5); `STEP_MS`,
  tab keyboard logic, Play/Pause/Back/Next logic, `aria-live`, `aria-disabled` unchanged.
- Keep these test ids: `disclaimer`, `story-clock`, `moment-heading`, `moment`, `progress`,
  `question`, `timeline`, `status-<id>`, `report-<id>`, `person-<name>`. New: `activity`.
- Fonts: `font-home-display` (Sentient, weight 300 only, never above 400), `font-home-sans`
  (Hanken, 400/500, never 700, no `font-bold` on `/demo`), `font-home-mono` (Plex Mono 400) for the
  story clock, report-age tags, the out-of-date tag, Activity clocks and "Step N of M".
- No uppercase-with-tracking on `/demo` (no `.eyebrow`, no `uppercase tracking-*`). The global
  `.eyebrow` class stays in `globals.css`.
- Radius: controls and badges 4 px (`rounded`), cards/panels 2 px (`rounded-sm`). Only avatars
  are round.
- One `shadow-lift` element (the Children/People card) and one ink surface
  (`data-testid="activity"`) on the page.
- Copy rules: `BANNED_COPY` (`lib/demo/copy-rules.ts`) never matches; the disclaimer text is
  unchanged word for word.
- Reuse `components/landing/home-styles.ts` (`GALLERY_BUTTON_PRIMARY`, `GALLERY_BUTTON_QUIET`,
  `GALLERY_LINK`, `GALLERY_FOCUS`, `GALLERY_FOCUS_ON_INK`) and `lib/home-fonts.ts`
  (`homeFontVariables`); existing tokens never change, new ones get new names.
- No commit without the founder's explicit approval of that commit (repo rule); each task ends by
  staging and proposing its commit.

## Review Focus

- A 320 px phone with the longest tab ("Riverside Festival / Friends' night out"): no horizontal
  scroll, tabs wrap. → Task 5 e2e.
- Switching outing while Play is running resets to step 0 and stops, in the new markup. → Task 4
  (existing test kept, plus one assertion that Play reads "Play" after the switch).
- A screen reader on an out-of-date child hears report, then age, then "Ask for an update.", and
  never the age twice. → Task 3 unit test on `report-<id>` text order and the `aria-hidden` tag.
- Step 0 and a scene step show the moment's intro paragraph, not an empty moment box. → Task 4
  unit test.
- Reduced motion: no button or tab transition runs under `prefers-reduced-motion: reduce`. →
  Task 5 e2e (computed `transition-duration` is `0s` on Play and a tab).

---

### Task 1: Engine structured fields and wording

**Files:**

- Modify: `apps/web/lib/demo/engine.ts` (`ChildCard`, `TimelineEntry`, `childCard()`, `viewAt()`)
- Modify (stop-gap so the build stays green): `apps/web/components/demo-player.tsx` (the one line
  that renders `child.detail`, and the timeline item renders `quote` after `text`),
  `apps/web/components/demo-player.test.tsx` and `apps/web/e2e/demo.spec.ts` (only the strings this
  task changes)
- Test: `apps/web/lib/demo/engine.test.ts`

**Interfaces:**

- Produces (exported from `engine.ts`):
  - `interface ChildCard { id; name; age: number; badge: string; tone: Tone; report: string; reportAge: string | null; askForUpdate: boolean }` (`detail` removed)
  - `interface TimelineEntry { id; clock; text: string; quote: string | null; tone }`
  - `function placeAfterComma(place: string): string`: lower-cases the first letter.
  - `const KNOWN_PLACES: readonly string[]`: the spec's allow-list, scenario spelling.

- [ ] **Step 1: Update existing assertions and add the failing tests** in `engine.test.ts`:
  - change every `detail` expectation to `report` + `reportAge`, e.g.
    `expect(mia.report).toBe('Aunt Maya can see her, by the steps'); expect(mia.reportAge).toBe('just now'); expect(mia.askForUpdate).toBe(false);`
  - moment 2 Ellie: `report` `'Uncle Daniel was with her, courtyard'`, `reportAge` `'25 min ago'`,
    `askForUpdate` `true`, `badge` `'Out of date · 25 min ago'` (and `'Out of date · 26 min ago'`
    a minute later).
  - timeline: `{ text: 'Aunt Maya can see Mia, by the steps', quote: "I'm on the bench right next to her" }`,
    `{ text: "Uncle Daniel isn't with Mia", quote: 'At the wave pool with Ellie' }`; divider
    `text` `'Earlier: water park'`; Riverside `{ text: "Priya: I'm in", quote: 'Save me a spot' }`;
    the starting report with a comma place: `"You're with Mia, outdoor pool, by the steps"`.
  - no-report child: `report` `'No update yet in this outing'`, `reportAge` `null`.
  - new `it('no structured string carries a middle dot')`: for every outing and every count
    `0..steps.length`, no `child.report`, `person.badge`, `timeline[].text` or non-stale
    `child.badge` contains `' · '`.
  - new `it('scenario places are exactly the known list')`: collect every `report.place` (start
    children and scene children), every reply `place`, every `firstMoment.setting` and scene
    `moment.setting`; `expect(new Set(collected)).toEqual(new Set(KNOWN_PLACES))`; and
    `placeAfterComma` maps each to the spec table's lower-case column (`'Room 214'` →
    `'room 214'`, `'Outdoor pool, by the steps'` → `'outdoor pool, by the steps'`).

- [ ] **Step 2: Run, expect failures:** `pnpm --filter @rallvo/web exec jest lib/demo/engine` → FAIL (no `report`, `quote`, `KNOWN_PLACES`).

- [ ] **Step 3: Implement** in `engine.ts`: replace each `` ` · ${place}` `` with
      `` `, ${placeAfterComma(place)}` ``; split `quoted()` into the `quote` field; divider text
      `` `Earlier: ${placeAfterComma(moment.setting)}` ``; stale badge
      `` `Out of date · ${ago(report.at, now)}` ``; `childCard()` returns `report` / `reportAge` /
      `askForUpdate` (true exactly when the old code appended "Ask for an update."). Every other string
      unchanged (ask/post lines keep their colon and quote in `text`). Remove the `formatAge` import if
      nothing else in `engine.ts` uses it.

- [ ] **Step 4: Keep the player compiling:** in `demo-player.tsx` render
      `` `${child.report}, ${child.reportAge}${child.askForUpdate ? '. Ask for an update.' : ''}` ``
      (or just `report` when `reportAge` is null) where `detail` was, and the timeline quote in curly
      quotes after its text; update `demo-player.test.tsx` (`'Out of date · 25 min'` →
      `'Out of date · 25 min ago'`, `'Earlier · Water park'` → `'Earlier: water park'`, the `report-*`
      strings) and `e2e/demo.spec.ts` (`/Out of date · 25 min ago/`). Task 3 replaces this rendering.
- [ ] **Step 5: Run:** `pnpm --filter @rallvo/web test`, `pnpm --filter @rallvo/web typecheck` and
      `pnpm --filter @rallvo/web lint` → all clean.

- [ ] **Step 6: Stage and propose the commit** `feat(web): demo engine gives structured report, age and quote fields`.

### Task 2: Page chrome, fonts, token, DESIGN.md

**Files:**

- Modify: `apps/web/app/demo/page.tsx`, `apps/web/tailwind.config.ts`, `docs/DESIGN.md`
- Create: `apps/web/app/demo/page.test.tsx`

**Interfaces:**

- Produces: Tailwind colour `on-ink-soft` = `#B9C8C2`; page wrapper
  `data-testid="demo"` with `${homeFontVariables} font-home-sans bg-cream text-ink-soft`.

- [ ] **Step 1: Failing test** `page.test.tsx` (mock `DemoPlayer` to a stub):
      `it('wraps the demo in the homepage fonts and chrome')`: wrapper has `data-testid="demo"` and
      classes `font-home-sans`, `bg-cream`; a link named "Rallvo home" to `/`; a link "Back to Rallvo"
      to `/`; `viewport.themeColor === '#FBFAF6'`. Also a tailwind test (extend the existing tailwind
      config test if present, else in this file): `colors['on-ink-soft'] === '#B9C8C2'`.
- [ ] **Step 2: Run** `pnpm --filter @rallvo/web exec jest app/demo` → FAIL.
- [ ] **Step 3: Implement** the page: `preload('/fonts/sentient/Sentient-Light.woff2', …)` as in
      `app/page.tsx`; nav = cream with `border-b border-rule`, `Brand weight="medium"`, "Back to Rallvo"
      with `GALLERY_LINK`; container `max-w-[1160px] px-5 md:px-8`; `export const viewport = { themeColor: '#FBFAF6' }`;
      metadata unchanged. Add the token. Make the DESIGN.md edits listed in the spec's "DESIGN.md
      updates" section (§2 note, §3.1 `/demo` surfaces + `on-ink-soft`, §4 scope + `/demo` exceptions,
      §5 "Out of date · <age> ago", §9 row: "Demo page: Ink log (Hallmark, option B)", "Approved
      2026-12-24", `https://claude.ai/artifact/XvPTDWnz1qhU7qjp4MhA8D`).
- [ ] **Step 4: Run** the test → PASS; `pnpm --filter @rallvo/web typecheck` clean.
- [ ] **Step 5: Stage and propose the commit** `feat(web): /demo page uses the homepage fonts and chrome`.

### Task 3: Children/People card and Activity panel

**Files:**

- Create: `apps/web/components/demo/children-card.tsx`, `apps/web/components/demo/activity-panel.tsx`, `apps/web/components/demo/demo-badges.ts`
- Create tests: `apps/web/components/demo/children-card.test.tsx`, `apps/web/components/demo/activity-panel.test.tsx`
- Modify: `apps/web/components/demo-player.tsx` (remove `ChildCardView`, `PersonCardView`, `DOT`, the `<aside>`; render the new components), `apps/web/components/demo-player.test.tsx` (`detail` → new wording)

**Interfaces:**

- Consumes: `ChildCard`, `PersonCard`, `TimelineEntry` from Task 1.
- Produces:
  - `ChildrenCard({ children: ChildCard[]; people: PersonCard[] }): JSX.Element`
  - `ActivityPanel({ timeline: TimelineEntry[] }): JSX.Element`
  - test ids: `report-age-<id>` (visible report-age tag, fresh rows only), `activity-clock` (each
    Activity clock), `activity` (the panel), plus the kept ones.
  - `demo-badges.ts`: `BADGE: Record<Tone, string>` (with `bg-teal-tint text-teal-deep`, seen
    `bg-coral-tint text-coral-deep`, none `bg-mist text-slate`, stale `text-stale`), shared with
    Task 4's player for nothing else.

- [ ] **Step 1: Failing tests.**
  - `children-card.test.tsx`:
    - a fresh child shows name, "age 6", badge "With you and Aunt Maya" (`status-mia`), and `report-mia` text is exactly `'Aunt Maya is with her, by the steps, just now.'` (the `, just now.` part sr-only, after the report); the visible tag `data-testid="report-age-mia"` reads "just now", has `aria-hidden="true"` and class `font-home-mono`.
    - a stale child: `status-ellie` shows `'Out of date · 25 min ago'` in `font-home-mono` and `text-stale`, with that visible text `aria-hidden="true"` and an sr-only "Out of date" as its only accessible text (so the age is heard once); no second badge or `report-age-ellie` in the row; the row has `border-dashed border-stale-border bg-stale-tint`; `report-ellie` text is exactly `'Uncle Daniel was with her, courtyard, 25 min ago. Ask for an update.'` (the `, 25 min ago.` part sr-only).
    - accessible text order of a stale row (the row's text with `aria-hidden` nodes removed, whitespace normalised) is `'Ellie age 8 Out of date Uncle Daniel was with her, courtyard, 25 min ago. Ask for an update.'`.
    - the card root has `shadow-lift`; heading "Children", or "People" when `children` is empty; the footnote "Updates older than 15 min are marked out of date." only when children exist.
    - a person row keeps `person-<name>`, the badge and the note in curly quotes.
  - `activity-panel.test.tsx`: root `data-testid="activity"` with `bg-ink`; list `data-testid="timeline"`; an entry shows clock (`data-testid="activity-clock"`, in `font-home-mono`), `text`, and `quote` in curly quotes on its own element; the divider (clock `''`) renders `'Earlier: water park'` with no `uppercase` class; no element has a `rounded-full` dot.
  - In `demo-player.test.tsx` update the `report-*` assertions to the new exact strings above.
- [ ] **Step 2: Run** `pnpm --filter @rallvo/web exec jest components/demo components/demo-player` → FAIL.
- [ ] **Step 3: Implement** both components with the spec's "Children / People card" and "The Activity panel" values (sizes, colours, hairlines, 72 px clock column, 28/24 px padding, `on-ink` / `on-ink-soft`, `coral-light` divider). Wire them into `demo-player.tsx` in today's DOM position.
- [ ] **Step 4: Run** the same command → PASS, and the full suite `pnpm --filter @rallvo/web test` (or `exec jest`) passes.
- [ ] **Step 5: Stage and propose the commit** `feat(web): demo children card and ink activity panel`.

### Task 4: Player shell restyle

**Files:**

- Modify: `apps/web/components/demo-player.tsx`, `apps/web/components/demo-player.test.tsx`

**Interfaces:**

- Consumes: `ChildrenCard`, `ActivityPanel` (Task 3), `GALLERY_*` from `home-styles.ts`.
- Produces: none new.

- [ ] **Step 1: Failing tests** in `demo-player.test.tsx`:
  - `it('shows the plain fiction line and no eyebrow or pill')`: text "A fictional demonstration. Simulated, with no real data." present; "Fictional demonstration" (exact) and "Simulated • No real data" absent; no element with class `eyebrow`.
  - `it('builds the outing sub-line from group and kind')`: Splash Bay → "Saturday at Splash Bay, a family weekend. One Group Pass covers the whole outing."; after switching, Riverside → `` `${group}, a friends' night out. One Group Pass covers the whole outing.` `` (use the scenario's `group`).
  - `moment-heading` text for step 0 is "Moment 1 of 2Can someone watch Mia?Water park" (no "·"), and no element in it has class `uppercase`.
  - `it('shows the intro on step 0 and on a scene step')`: at step 0 and right after the scene step, the moment box contains `outing.firstMoment.intro` / the scene's intro.
  - after a switch while playing, the Play button reads "Play" and progress is "Step 0 of N".
  - Play has the classes of `GALLERY_BUTTON_PRIMARY`; Back/Next of `GALLERY_BUTTON_QUIET`; the chosen quick reply has `bg-ink`; `progress` and `story-clock` have `font-home-mono`.
  - no element in the player has class `font-bold`.
  - The existing tests keep passing (update only strings the spec changed).
- [ ] **Step 2: Run** `pnpm --filter @rallvo/web exec jest components/demo-player` → FAIL.
- [ ] **Step 3: Implement** the spec's "Title block", "Outing tabs", "Layout" and "The story column" sections (moment box, quick replies, typed note in Sentient, caption under an `ink` hairline in `teal-deep`, controls, group update, question rows, the 481 px / 1024 px breakpoints as `min-[481px]:` / `lg:`).
- [ ] **Step 4: Run** the full Jest suite, `pnpm --filter @rallvo/web typecheck`, `pnpm --filter @rallvo/web lint` and `pnpm exec prettier --check apps/web` → all clean.
- [ ] **Step 5: Stage and propose the commit** `feat(web): demo player restyled to the Ink log design`.

### Task 5: Browser checks and after-screenshots

**Files:**

- Create: `apps/web/e2e/demo-checks.spec.ts`
- Modify: `apps/web/e2e/demo.spec.ts` (only strings the spec changed, e.g. `/Out of date · 25 min ago/`)

**Interfaces:**

- Consumes: the page as built; `settle` and `summarise` from `e2e/landing-checks.ts`.

- [ ] **Step 1: Write the checks** (pages from `browser.newContext()`; AxeBuilder needs context pages):
  - axe 0 violations (`summarise` for the message) at 390 px and 1280 px in four states: start; Splash Bay step 4 (click Next ×4); Splash Bay moment 2 start (click Next until `moment-heading` contains "Moment 2 of 2"); Riverside start.
  - at 320 px on Riverside: `document.documentElement.scrollWidth <= 320`.
  - on `/demo`: no element with computed `text-transform: uppercase` and `letter-spacing > 0`; no computed `font-weight > 500`; every element whose family starts with Sentient has weight ≤ 400; `story-clock`, `progress`, every `[data-testid=activity-clock]`, every `[data-testid^=report-age-]` and every stale `[data-testid^=status-]` have the same computed `font-family` as a reference element with class `font-home-mono` added to the page by the test (`next/font` hashes the family name, so never match the literal "IBM Plex Mono"); `document.fonts.check('300 48px Sentient')` is true.
  - in each of these states: start, Splash Bay step 3 (a reply showing a chosen quick reply) and Riverside after its first update reply: exactly one element with computed `box-shadow` not `none` (the Children/People card), and `[data-testid=activity]` is the only element with computed background `rgb(23, 53, 47)` that is not a `button`, not `[role=tab]` and not `[aria-current]`.
  - focus: Tab to the first tab, Play and "Back to Rallvo" and check a visible outline (`outline-style` not `none`).
  - reduced motion (`page.emulateMedia({ reducedMotion: 'reduce' })`): every `button` and `[role=tab]` on the page has computed `transition-duration` of `0s` (every comma-separated part).
- [ ] **Step 2: Run** `PLAYWRIGHT_PORT=3300 PLAYWRIGHT_API_PORT=3301 pnpm --filter @rallvo/web exec playwright test e2e/demo` → all pass (fix the component, not the check, if one fails). The e2e servers must not share `.next` with the 3100 dev server in the main folder, so run them in the `Rallvo-landing` worktree: `git -C ../Rallvo-landing switch --detach <this branch's HEAD>`, then copy the main folder's changed and new files under `apps/web` and `docs` (from `git status --porcelain`, which includes staged-but-uncommitted work) into the worktree, run there, and afterwards `git -C ../Rallvo-landing checkout -- . && git -C ../Rallvo-landing clean -fd apps docs` to drop the copies. Never touch the 3100 server.
- [ ] **Step 3: After-screenshots** at 1280 px and 390 px of the same state as the mockup (Splash Bay step 4) plus the stale state, saved to the session scratchpad and shown to the founder beside mockup B.
- [ ] **Step 4: Stage and propose the commit** `test(web): demo page browser checks`.
