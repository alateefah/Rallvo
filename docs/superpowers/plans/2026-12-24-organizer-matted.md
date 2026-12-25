# Organizer screens: Matted card, with the When field — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle every organizer screen to the Gallery "Matted card" design and replace the four
date/time inputs with one When field, without changing what any screen does or says (apart from the
spec's two copy changes).

**Architecture:** New Gallery presentational parts in `components/organizer/gallery/` replace the
organizer's use of `components/ui/{button,input,label,alert}` (the homepage contact form keeps those).
Two nested layouts give signed-out and signed-in headers. A pure date module in
`components/organizer/domain/` backs a new `WhenField` that writes the same four values `OutingForm`
holds today.

**Tech Stack:** Next.js 15 App Router, React 19, Tailwind 3, Jest + Testing Library (jsdom),
Playwright + `@axe-core/playwright`, pnpm 9, new dependency `react-day-picker` 9 (MIT, brings
`date-fns`).

**Spec:** `docs/superpowers/specs/2026-12-24-organizer-matted-design.md` (read it; it is the authority).
Mockups: `docs/superpowers/specs/assets/2026-12-24-organizer-*.png`.

## Global Constraints

- UI-only restyle: no field, button, message, state or information removed (DESIGN.md §1.5). API
  requests, lock rules, error texts and roles unchanged.
- Only two copy changes: `formatRange` uses " to " instead of " – "; the four date/time inputs become
  the When field. Every other string stays word for word, including §5 middle dots and
  "Toronto time · 6 hours".
- Fonts: `font-home-display` (Sentient, `font-light` only), `font-home-sans` (400/500, never
  `font-bold`), `font-home-mono` only for dates and times. No `.eyebrow`, no `uppercase tracking-*`.
- Radius: controls, badges, alerts 4 px (`rounded`); cards and panels 2 px (`rounded-sm`). Only avatars
  and the logo are round.
- At most one element with a box-shadow (`shadow-lift`) per screen; the spec's Screens table says
  which element and where there is none.
- Buttons: `GALLERY_BUTTON_PRIMARY` for the one primary action per screen, `GALLERY_BUTTON_QUIET` for
  secondary; focus `GALLERY_FOCUS` on every control (all from `components/landing/home-styles.ts`).
  Disabled buttons: `mist` fill, `slate` text, `cursor-not-allowed`, plus the `disabled` attribute.
- `components/ui/{button,input,label,alert}.tsx` and `components/contact-form.tsx` are not modified.
  `components/ui/badge.tsx` may change (organizer-only).
- Types live in their own files (no shared types declared inside component files); pure logic in
  `components/organizer/domain/` with no React imports.
- pnpm only. No commit without the founder's approval: each task ends by staging and proposing.
- e2e runs only in the `Rallvo-landing` worktree on ports 3300/3301; never touch 3000, 3001 or 3100.

## Review Focus

1. Editing an outing whose saved times are not on the hour (e.g. 10:07) must save them unchanged when
   the schedule is sent — pinned in Task 6 (`edit keeps an off-step time exactly`).
2. A spring-forward week: a start on Sun 7 Mar 2027 23:30 in America/Toronto must still allow an end at
   00:30 on Mon 15 Mar (168 real hours), and a start at 23:30 in a normal week must not open an 8th
   day — pinned in Task 1 (`lastEndDay` cases).
3. Opening the When field, picking only a start day, then saving: the existing "Choose an end date and
   time." error must show under the field and focus it — pinned in Task 6.
4. A signed-in page loaded while `/auth/me` fails: the bar still shows My outings and Sign out, no
   name, no layout error — pinned in Task 3.
5. Switching the time zone after picking days: days and times are kept and the summary is unchanged —
   pinned in Task 5.

---

### Task 1: Date formatting and day-limit helpers

**Files:**

- Modify: `apps/web/lib/outing-format.ts` (`formatRange`, new `formatLocalRange`), `apps/web/lib/outing-format.test.ts`
- Modify: `apps/web/app/(organizer)/outings/page.test.tsx:48` (dash → "to")
- Create: `apps/web/components/organizer/domain/when-dates.ts`, `when-dates.test.ts`

**Interfaces:**

- Produces:
  - `formatRange(startIso, endIso, timeZone): string`, now joined by `' to '`.
  - `formatLocalRange(startDate, startTime, endDate, endTime): string` in `lib/outing-format.ts`, as the
    spec names it (strings `YYYY-MM-DD` / `HH:mm` / `''`).
  - `LocalRange = { startDate: string; startTime: string; endDate: string; endTime: string }` in
    `components/organizer/domain/local-range.ts` (used by the When field's props).
  - In `when-dates.ts`:
    - `todayInZone(timeZone: string, now: Date): string`, returning `YYYY-MM-DD`, or `''` when
      `timeZone` is `''` (the create form's zone is empty until it mounts).
    - `lastEndDay(startDate: string, startTime: string, timeZone: string): string`, returning
      `YYYY-MM-DD`, or `''` when `timeZone` or `startDate` is `''`.
    - `toPickerDate(ymd: string): Date` and `fromPickerDate(d: Date): string`, the only way strings
      and DayPicker `Date`s are converted.

- [ ] **Step 1: Write failing tests**
  - `formatRange` same day → `'Fri 25 Dec, 9:00 AM to 4:00 PM'`; two days → `'… to Sat 26 Dec, …'`.
    Update the existing dash assertions.
  - `formatLocalRange`:
    - full, two days → `'Sat 26 Dec, 10:00 AM to Mon 28 Dec, 4:00 PM'`;
    - same day → `'Sat 26 Dec, 10:00 AM to 4:00 PM'`;
    - start day only → `'Sat 26 Dec, pick an end day'`;
    - days, no times → `'Sat 26 Dec to Mon 28 Dec, pick the times'`;
    - only start time missing → `'Sat 26 Dec to Mon 28 Dec, 4:00 PM, pick the start time'`;
    - only end time missing → `'Sat 26 Dec, 10:00 AM to Mon 28 Dec, pick the end time'`;
    - all empty → `''`;
    - `'2026-12-26','10:07',…` → contains `'10:07 AM'`; `'00:30'` → `'12:30 AM'`.
  - `todayInZone('Pacific/Honolulu', new Date('2026-12-25T05:00:00Z'))` → `'2026-12-24'`;
    `todayInZone('America/Toronto', same)` → `'2026-12-25'`.
  - `todayInZone('', now)` → `''` (no throw).
  - `lastEndDay`, all in `'America/Toronto'` unless named:
    - `('2026-12-26','10:00')` → `'2027-01-02'`; `('2026-12-26','')` → `'2027-01-02'` (from 00:00);
    - `('2026-12-26','23:30')` → `'2027-01-02'` (168 h ends 2 Jan 23:30, so 3 Jan stays closed);
    - `('2027-03-07','23:30')` → `'2027-03-15'` (clocks go forward 14 Mar, so 168 real hours end at
      00:30 on 15 Mar; Review Focus 2);
    - `('2027-03-21','22:30','Antarctica/Troll')` → `'2027-03-29'` (a 2-hour clock change);
    - `('2026-12-26','10:00','')` → `''`.
  - `toPickerDate('2026-12-26')` has local `getFullYear() 2026`, `getMonth() 11`, `getDate() 26`;
    `fromPickerDate(toPickerDate(x)) === x` for `'2026-12-26'`, `'2027-03-14'`, `'2027-11-07'`.
  - In `outings/page.test.tsx:48`, use `/Sat 9 Jan, 10:00 AM to Sun 10 Jan, 6:00 PM · Toronto time/`.
- [ ] **Step 2: Run** `pnpm --filter @rallvo/web exec jest lib/outing-format components/organizer/domain "app/\(organizer\)/outings/page"` and see the new assertions FAIL.
- [ ] **Step 3: Implement.**
  - `formatLocalRange` formats the strings directly, with the weekday from `Date.UTC(y, m-1, d)` read
    in `timeZone: 'UTC'`. There is no zone conversion.
  - `lastEndDay` turns the start wall time (or 00:00) into an instant in `timeZone`, adds exactly
    168 hours, and returns that instant's date in `timeZone`. Wall time → instant: guess the instant
    as the wall time read as UTC, then correct by the zone's offset at the guess (read with
    `Intl.DateTimeFormat` parts), repeated once more so a clock change is handled.
  - `todayInZone` uses `Intl.DateTimeFormat('en-CA', { timeZone, year, month, day })`.
  - `toPickerDate` is `new Date(y, m - 1, d)` (local midnight); `fromPickerDate` reads
    `getFullYear/getMonth/getDate`. Never `new Date('YYYY-MM-DD')` or `toISOString()`, which shift a
    day west of UTC.
- [ ] **Step 4: Run** the same command → PASS, also with `TZ=America/Toronto` and with
      `TZ=Pacific/Kiritimati` in front of it; then `pnpm --filter @rallvo/web test` → all pass.
- [ ] **Step 5: Stage** and propose `feat(web): organizer date helpers and "to" in date ranges`.

### Task 2: Gallery parts and the Badge restyle

**Files:**

- Create in `apps/web/components/organizer/gallery/`:
  - `field.tsx`, `text-input.tsx`, `select-input.tsx`, `gallery-button.tsx`, `notice.tsx`;
  - `gallery-classes.ts`, holding the shared class strings `INPUT_CLASS`, `LOCKED_INPUT_CLASS` and
    `CARD_CLASS`, where `CARD_CLASS = 'rounded-sm bg-card shadow-lift'`;
  - a `*.test.tsx` for each component.
- Modify: `apps/web/components/ui/badge.tsx`, `badge.test.tsx`

**Interfaces:**

- Produces (props types in `gallery/types.ts`):
  - `Field({ id, label: ReactNode, hint?: ReactNode, hintId?, children })`: a visible
    `<label htmlFor={id}>` (Hanken 500, 14 px, `text-ink`), with the hint in 13 px `text-muted`.
  - `TextInput`: `forwardRef<HTMLInputElement>`, all input props, with `INPUT_CLASS`:
    `h-12 w-full rounded border border-line bg-card px-3 text-base text-ink placeholder:text-muted aria-[invalid=true]:border-coral-deep ${GALLERY_FOCUS}`.
    When `disabled`, it adds `LOCKED_INPUT_CLASS`: `disabled:bg-sand disabled:text-slate disabled:opacity-100`.
  - `SelectInput`: the same for `<select>`.
  - `GalleryButton({ variant: 'primary' | 'quiet', ...button props })`, also `GalleryButtonLink` for
    `next/link`. Classes are `GALLERY_BUTTON_PRIMARY` or `GALLERY_BUTTON_QUIET`, plus
    `disabled:bg-mist disabled:text-slate disabled:border-mist disabled:cursor-not-allowed disabled:opacity-100`.
  - `Notice({ variant: 'error' | 'success' = 'error', ...div props })`: `rounded px-4 py-3 text-sm`,
    with error `bg-coral-tint text-coral-deep` and success `bg-teal-tint text-teal-deep`. The caller
    sets `role`, exactly as with `Alert`.
- Badge: base becomes `inline-flex items-center rounded px-2 py-1 text-[13px] font-medium`. The
  variants keep their colours.

- [ ] **Step 1: Write failing tests:**
  - Each part renders its label or role and the classes above.
  - `GalleryButton` disabled has the `disabled` attribute and `bg-mist`.
  - `Notice` keeps a caller's `role="alert"`.
  - Badge has `rounded` and `font-medium`, and not `rounded-full` or `font-bold`.
  - `contact-form.test.tsx` still passes unchanged (run it).
- [ ] **Step 2: Run** `pnpm --filter @rallvo/web exec jest components/organizer/gallery components/ui/badge components/contact-form` → the new tests FAIL.
- [ ] **Step 3: Implement** the parts. Badge: change the base classes only.
- [ ] **Step 4: Run** the same command → PASS; full `pnpm --filter @rallvo/web test` → all pass, with
      any snapshot or class tests of `OutingStatusBadge` updated for the new badge classes only.
- [ ] **Step 5: Stage** and propose `feat(web): Gallery parts for organizer screens`.

### Task 3: Headers and organizer chrome

**Files:**

- Modify: `apps/web/app/(organizer)/layout.tsx`, `layout.test.tsx`
  - Keep the flag and host checks.
  - Wrap in `homeFontVariables font-home-sans min-h-screen bg-cream text-ink-soft`.
  - Preload Sentient-Light as `app/demo/page.tsx` does.
  - Drop the old header.
  - Restyle the previews screen (Sentient title, no bold, `GALLERY_LINK`; same copy).
- Create: `apps/web/app/(organizer)/sign-in/layout.tsx`, which renders `<SiteNav tone="home" homeLinks />`,
  then a `max-w-[640px]` column.
- Create: `apps/web/app/(organizer)/outings/layout.tsx`, which renders `<OrganizerNav />`, then the same
  column.
- Create: `apps/web/components/organizer/organizer-nav.tsx`, `organizer-nav.test.tsx`
- Modify: `apps/web/components/landing/site-nav.tsx`, `site-chrome.test.tsx`
  - Add `homeLinks?: boolean`.
  - When true, or when `current === 'demo'`, section links are `/#…`.
  - `aria-current` stays only for `current === 'demo'`.
- Modify: `apps/web/components/organizer/page-bar.tsx`
  - Use `GALLERY_LINK`.
  - Replace the "←" with an inline chevron SVG (`aria-hidden`).
  - Keep `textLink`'s export name, restyled to `inline-flex min-h-11 items-center text-sm ${GALLERY_LINK}`.
  - The bar's border is `border-rule`.
- Modify: `apps/web/app/(organizer)/outings/page.tsx`
  - Remove the name and Sign out row and its `signOut`.
  - Restyle the page itself in Task 7.

**Interfaces:**

- Consumes: `useMe()` from `lib/use-me`; `apiFetch` from `lib/api`; `Brand`.
- Produces:
  - `OrganizerNav()` (client): the bar is
    `border-b border-rule bg-cream`, with
    `nav.mx-auto.flex.max-w-7xl.items-center.justify-between.px-5.py-5.md:px-8`.
  - Left: `<Link href="/" aria-label="Rallvo home"><Brand weight="medium" /></Link>`.
  - Right group:
    - "My outings" (`/outings`, with `aria-current="page"` when the pathname is exactly `/outings`);
    - then the name (`text-muted truncate max-w-[40vw]`, rendered empty while loading or on failure);
    - then a "Sign out" button.
  - Sign out posts `/auth/sign-out` (errors ignored) and then `router.replace('/sign-in')`, which is the
    code moved from `outings/page.tsx`.

- [ ] **Step 1: Write failing tests:**
  - `OrganizerNav`:
    - shows My outings, the mocked name and Sign out;
    - `aria-current` on `/outings` only;
    - Sign out calls `apiFetch('/auth/sign-out', { method: 'POST' })` and then `replace('/sign-in')`,
      also when the call rejects;
    - with `useMe` → `{ organizer: null, loading: false }`, it still shows My outings and Sign out
      (Review Focus 4).
  - `SiteNav tone="home" homeLinks`: links are `/#how` and so on, with no `aria-current`.
  - Organizer layout: the wrapper has `font-home-sans` and `bg-cream`, and the old header is gone.
  - `outings/page.test.tsx`: no "Sign out" in the page body.
- [ ] **Step 2: Run** `pnpm --filter @rallvo/web exec jest components/organizer/organizer-nav components/landing "app/\(organizer\)"` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command → PASS; full web test → pass.
- [ ] **Step 5: Stage** and propose `feat(web): organizer headers match the homepage`.

### Task 4: Sign-in screens

**Files:**

- Modify the three pages under `apps/web/app/(organizer)/sign-in/` (`page.tsx`, `check-email/page.tsx`,
  `verify/page.tsx`) and their tests.

**Interfaces:**

- Consumes: Gallery parts (Task 2), `CARD_CLASS`.

The layout is given in the spec's Screens table:

- **Sign-in:** the email form sits in `CARD_CLASS p-6`.
  - The `For organizers` eyebrow is removed, because DESIGN.md §4 bans eyebrows. It was a label, not
    information: the title says "Sign in to plan an outing".
  - The approved mockup already drops it. Name it in the stage proposal so the founder sees it.
- **Check-email:** "Nothing arrived?" sits on `rounded-sm bg-sand p-4`. The mail icon circle stays,
  on `teal-tint`. "Send a new link" is a quiet button; "Use a different email" is a `GALLERY_LINK`.
- **Verify:**
  - The name form sits in `CARD_CLASS`.
  - "Email confirmed" uses an inline check SVG instead of "✓".
  - The expired, error and verifying states are plain, with the same copy.
- **Titles:** `font-home-display font-light text-[clamp(1.75rem,1.2vw+1.3rem,2.125rem)] leading-tight text-ink`.

- [ ] **Step 1: Update and add tests:**
  - Each page has no `.font-bold` and no `.eyebrow`, and the title has `font-home-display`.
  - Exactly one `.shadow-lift` on sign-in and on verify's name step, none on check-email.
  - All existing behaviour tests unchanged and passing.
- [ ] **Step 2: Run** `pnpm --filter @rallvo/web exec jest "app/\(organizer\)/sign-in"` → FAIL.
- [ ] **Step 3: Implement** with the Gallery parts.
- [ ] **Step 4: Run** → PASS; full web test → pass.
- [ ] **Step 5: Stage** and propose `feat(web): sign-in screens in the Matted card design`.

### Task 5: The When field

**Files:**

- Modify: `apps/web/package.json` to add `react-day-picker` (exact `9.x` that is at least two weeks old;
  `pnpm --filter @rallvo/web add react-day-picker@<version>`), and `pnpm-lock.yaml`.
- Create: `apps/web/components/organizer/when-field.tsx`, `when-field.test.tsx`,
  `components/organizer/when-field-types.ts`.

**Interfaces:**

- Consumes: `formatLocalRange`, `todayInZone`, `lastEndDay`, `toPickerDate`, `fromPickerDate`,
  `LocalRange` (Task 1); `TextInput`,
  `GalleryButton` (Task 2).
- Produces:

  ```ts
  interface WhenFieldProps {
    value: LocalRange;
    onChange: (next: LocalRange) => void;
    timeZone: string;
    locked: boolean;
    describedBy?: string; // error and lock ids, joined by the form
    invalid: boolean;
    now?: Date; // tests
  }
  ```
  - The label is "When". The trigger is a `<button type="button" id="when">` with `aria-expanded`,
    `aria-controls="when-panel"`, `aria-describedby={describedBy}`, and `data-invalid` when invalid.
    It shows `formatLocalRange(value.startDate, value.startTime, value.endDate, value.endTime)` in
    mono, or "Start and end" in `text-muted`.
  - The panel is `#when-panel`, in normal flow under the trigger, with `CARD_CLASS`. Opening it is
    the only shadow, and the trigger is not inside a card. It contains:
    - the line "Choose the start day, then the end day";
    - `<DayPicker mode="range">`, controlled. `numberOfMonths` comes from a
      `matchMedia('(min-width: 640px)')` effect: 1 on the server and first render, 2 once wide. Never
      hide a rendered month with CSS (arrow keys would move focus into it).
      - Every `Date` given to or read from DayPicker goes through `toPickerDate` / `fromPickerDate`.
      - `today={toPickerDate(todayInZone(timeZone, now))}`, and
        `defaultMonth={toPickerDate(value.startDate || todayInZone(timeZone, now))}`.
      - `disabled`: `{ before: toPickerDate(todayInZone(timeZone, now)) }`; while picking the end day
        only, also `{ after: toPickerDate(lastEndDay(value.startDate, value.startTime, timeZone)) }`.
        When `timeZone` is `''`, no disabled matchers, `today` and `defaultMonth` are left out, and
        nothing throws. Already-chosen past days still render as selected.
      - `onDayClick` implements the spec's picking rules itself, rather than DayPicker's
        extend-or-shrink.
    - "Start time" and "End time" `TextInput type="time"` (ids `start-time`, `end-time`);
    - a mono summary line;
    - a Done primary button.
  - Escape on the panel and Done both close it and focus the trigger.
  - `locked` → the trigger is `disabled` with `LOCKED_INPUT_CLASS`, and the panel cannot open.
  - Style DayPicker through its `classNames` prop with Tailwind tokens, with no shadow and no ring:
    the selected ends are `bg-ink text-cream rounded`, the middle is `bg-teal-tint`, and disabled
    days are `text-muted line-through`. The caption, weekday headers and days are `font-normal` (the
    browser bolds `th` by default), and day and nav buttons carry `motion-reduce:transition-none`.
  - Import its base CSS only if needed; it must add no box-shadow.

- [ ] **Step 1: Write failing tests** (`now = new Date('2026-12-24T15:00:00Z')`, `timeZone = 'America/Toronto'`):
  - Closed, empty: "Start and end"; `aria-expanded="false"`.
  - Open: clicking the trigger shows `#when-panel` and the 26 Dec day button. Done closes it and the
    trigger has focus. Escape does the same.
  - Picking:
    - click 26 → `onChange` gets `startDate '2026-12-26', endDate ''`;
    - then 28 → `endDate '2026-12-28'`;
    - then 30 → `startDate '2026-12-30', endDate ''` (restart);
    - from start 26, clicking 24 → start `'2026-12-24'`;
    - the same day twice → start = end.
  - Disabled: 23 Dec is disabled. With start 26 and no end, 3 Jan is disabled and 2 Jan is enabled.
    With no start, 3 Jan is enabled.
  - Opening month: with `value.startDate '2027-04-10'` the panel shows April 2027; empty, it shows
    December 2026. The day marked today is 24 Dec (Toronto), and with `timeZone 'Pacific/Kiritimati'`
    it is 25 Dec.
  - Empty zone: with `timeZone ''` the field renders and opens without throwing.
  - Months: with `matchMedia` mocked to match, 2 months render; not matching, 1.
  - A kept past day: `value.startDate '2026-12-20'` renders 20 Dec as selected and the summary shows
    it.
  - Times: typing `10:07` in Start time → `onChange` with `startTime '10:07'`. The value prop
    `'10:07'` shows unchanged.
  - Locked: the trigger is disabled and clicking it does not open the panel.
  - Invalid: `data-invalid="true"` and the `aria-describedby` passthrough.
  - Time zone switch (Review Focus 5): rerender with `timeZone 'Pacific/Honolulu'` → the same
    `value`, the same summary, and `onChange` not called.
  - Run these tests with `TZ=America/Toronto` as well as the default.
- [ ] **Step 2: Run** `pnpm --filter @rallvo/web exec jest components/organizer/when-field` → FAIL.
- [ ] **Step 3: Install** react-day-picker, then **implement**.
- [ ] **Step 4: Run** → PASS. Run `pnpm --filter @rallvo/web typecheck` and `lint` → clean, and
      `pnpm audit --prod --audit-level high` → no new advisories.
- [ ] **Step 5: Stage** and propose `feat(web): When field with a range calendar`.

### Task 6: Outing form and the new and edit pages

**Files:**

- Modify: `apps/web/components/organizer/outing-form.tsx`, `outing-form.test.tsx`,
  `outing-form.ssr.test.tsx`
- Modify: `apps/web/app/(organizer)/outings/new/page.tsx`, `outings/[id]/edit/page.tsx` and its test
- Modify: `apps/web/e2e/organizer-payment.spec.ts` (`createOuting` only)

**Interfaces:**

- Consumes: `WhenField` (Task 5), the Gallery parts (Task 2).

- The four date/time inputs are replaced by `<WhenField>`, which gets and sets the same four state
  values (`startDate` and the others). Submit, `scheduleChanged`, the body and the error mapping stay
  unchanged.
- Errors:
  - `start-error` and `end-error` `Notice`s render under the When field, start first.
  - `describedBy` joins the error ids and `schedule-locked`.
  - The focus-first-invalid query becomes `'[aria-invalid="true"], [data-invalid="true"]'`.
- The name and time-zone inputs use `Field`, `TextInput` and `SelectInput`. "Save outing" is a primary
  `GalleryButton`.
- "After payment" sits on `rounded-sm bg-sand p-4`, with the heading as plain `font-medium text-ink`
  text (no eyebrow).
- New and edit pages: titles in Sentient as in Task 4. Status alerts use `Notice` with the same
  roles and copy.
- e2e `createOuting`:
  - click When;
  - click the start and end days with `getByRole('button', { name: new RegExp(<day's date text>) })`
    scoped to `#when-panel`, a partial match, because react-day-picker adds words such as "Today" or
    "selected" to the label;
  - fill `#start-time` and `#end-time`;
  - click Done.
  - Keep the 3-days-ahead dates and the `10:00` and `16:00` times.

- [ ] **Step 1: Update and add tests:**
  - The create body is the same as today for name, zone, `startLocal '…T10:00'` and `endLocal`.
  - Edit without schedule changes sends no schedule (as today).
  - **`edit keeps an off-step time exactly`:** a draft at 10:07 to 16:23 shows `10:07 AM` on the
    trigger; changing only the end day and saving sends `startLocal '…T10:07'` and `endLocal`
    ending `T16:23` (Review Focus 1).
  - **Start day only, then Save:** "Choose an end date and time." shows in `#end-error`, and the When
    trigger has focus (Review Focus 3).
  - A server `end` error with 168 hours appends "This one is …" (as today).
  - `scheduleLocked` → the When trigger is disabled and described by `schedule-locked`.
  - `outing-form.ssr.test.tsx`: the server render (empty zone) still succeeds and shows the When
    field.
  - No `.font-bold` and no `.eyebrow`.
- [ ] **Step 2: Run** `pnpm --filter @rallvo/web exec jest components/organizer/outing-form "app/\(organizer\)/outings/\[id\]/edit"` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS; full web test → pass.
- [ ] **Step 5: Stage** and propose `feat(web): outing form uses the When field`.

### Task 7: Outings list, outing page, pay card, delete draft

**Files:**

- Modify:
  - `apps/web/app/(organizer)/outings/page.tsx`, `outings/[id]/page.tsx`;
  - `components/organizer/pay-card.tsx`, `delete-draft.tsx`;
  - their tests.

The look is fixed by the spec's Screens table:

- **List:** one `CARD_CLASS` holding every outing as rows split by `border-rule`.
  - The outing name is in Sentient 22 px.
  - The range is in mono, with "· Toronto time" kept in muted text.
  - The "Not paid. Edit the dates to pay." text is kept.
  - "New outing" is a primary `GalleryButtonLink` (min-h-11).
  - The empty text sits on `rounded-sm bg-sand p-6` in Sentient 20 px.
- **Outing page:**
  - The badge moves under the `h1`.
  - The times block becomes `CARD_CLASS`, holding "Starts" and "Ends" as label and mono value rows,
    then "Toronto time · 6 hours", then destination and venue.
  - Payment history rows are ruled (`border-b border-rule`), with mono times and the same status
    colours.
- **PayCard:**
  - Unpaid and checkout-open panels sit on `rounded-sm bg-sand p-6`.
  - The price is `font-home-display font-light text-5xl text-ink`.
  - Pay and Continue are primary; Cancel checkout is quiet.
  - The paid panel is on `teal-tint`. The held panel is plain `rounded-sm border border-rule`.
  - Same copy and error `Notice`.
- **DeleteDraft:** the confirm box is `rounded-sm border border-rule bg-card p-4` (no shadow), and the
  text buttons keep `coral-deep`.

- [ ] **Step 1: Update and add tests:**
  - Exactly one `.shadow-lift` on the list (with outings) and on the outing page.
  - None on the empty list.
  - The badge comes after the `h1` in DOM order.
  - The price has `font-home-display`.
  - No `.font-bold`; every existing behaviour test still passes.
- [ ] **Step 2: Run** `pnpm --filter @rallvo/web exec jest "app/\(organizer\)/outings" components/organizer/pay-card components/organizer/delete-draft` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS; full web test → pass.
- [ ] **Step 5: Stage** and propose `feat(web): outings list and outing page in the Matted card design`.

### Task 8: Checkout result pages

**Files:**

- Modify the success and cancelled pages under `apps/web/app/(organizer)/outings/[id]/checkout/`
  (`success/page.tsx` and `cancelled/page.tsx`), and their tests.

- Every result state sits in `CARD_CLASS p-6`, except two: "Payment confirmed" (`rounded-sm bg-teal-tint p-6`,
  no shadow) and held for review (plain, no shadow).
- Titles are in Sentient (`text-[26px]`), with the same roles (`status` and `alert`).
- "Back to my outing" is a quiet `GalleryButtonLink`; "Go to my outing" and "Try again" are primary.
- The spinner keeps `motion-safe:animate-spin`.

- [ ] **Step 1: Update tests:**
  - Each state has its title in `font-home-display`.
  - At most one `.shadow-lift`.
  - Same copy and roles.
- [ ] **Step 2: Run** `pnpm --filter @rallvo/web exec jest "app/\(organizer\)/outings/\[id\]/checkout"` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS; full web test → pass.
- [ ] **Step 5: Stage** and propose `feat(web): checkout result pages in the Matted card design`.

### Task 9: The homepage footer on signed-out pages and /demo

**Files:**

- Modify: `apps/web/components/landing/site-footer.tsx`, `site-chrome.test.tsx`
  - Add `photoCredit?: boolean` (default `true`) to `SiteFooter`. With `tone="home"` and
    `photoCredit={false}`, the "Pool photograph: …" paragraph is left out; everything else is unchanged.
  - The homepage (`app/page.tsx`) is not changed and keeps the credit.
- Modify: `apps/web/app/(organizer)/sign-in/layout.tsx`, the previews screen in
  `apps/web/app/(organizer)/layout.tsx`, `apps/web/app/demo/page.tsx`, and their tests.
  - Each renders `<SiteFooter tone="home" photoCredit={false} />` after its content.
  - The page wrapper becomes `flex min-h-screen flex-col` with the content in `flex-1`, so the
    footer sits at the bottom on short pages.

- [ ] **Step 1: Write failing tests:**
  - `SiteFooter tone="home" photoCredit={false}`: no text matching `/Pool photograph/`; Privacy,
    Terms, hello@rallvo.com and the © line present.
  - The existing "home footer shows the photo credit" test still passes unchanged.
  - Sign-in layout, the previews screen and `/demo` each render a `contentinfo` landmark with the
    Privacy link and no photo credit.
  - `outings/layout.tsx` renders no `contentinfo`.
- [ ] **Step 2: Run** `pnpm --filter @rallvo/web exec jest components/landing "app/\(organizer\)" app/demo` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS; full web test → pass.
- [ ] **Step 5: Stage** and propose `feat(web): homepage footer on sign-in and demo pages`.

### Task 10: Sticky header

**Files:**

- Modify: `apps/web/components/landing/site-nav.tsx` (the `tone="home"` bar only; the default tone is
  unchanged), `apps/web/components/organizer/organizer-nav.tsx`, and their tests
  (`site-chrome.test.tsx`, `organizer-nav.test.tsx`).
  - The outer bar element of each gets `sticky top-0 z-40`; it keeps `bg-cream` and
    `border-b border-rule` so content scrolls under an opaque bar. No transition or animation.
- Modify the section targets on the homepage: `components/landing/how-it-works.tsx` (`#how`),
  `components/landing/audience-split.tsx` (`#families`, `#partners`),
  `components/pricing-section.tsx` (`#pricing`), `components/landing/contact-section.tsx`
  (`#contact`): `scroll-mt-6` becomes `scroll-mt-28` (the bar is about 88 px tall).

- [ ] **Step 1: Write failing tests:**
  - `SiteNav tone="home"` (with and without `current="demo"` / `homeLinks`): the bar element has
    `sticky`, `top-0` and `z-40`. `SiteNav` default tone: no `sticky`.
  - `OrganizerNav`: the bar has `sticky`, `top-0`, `z-40`.
  - Each of the five section targets has `scroll-mt-28` (render the homepage, query by id).
- [ ] **Step 2: Run** `pnpm --filter @rallvo/web exec jest components/landing components/organizer/organizer-nav app/page` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS; full web test → pass.
- [ ] **Step 5: Stage** and propose `feat(web): sticky header on the homepage, demo and organizer screens`.

### Task 11: DESIGN.md, browser checks, after-screenshots

**Files:**

- Modify: `docs/DESIGN.md` (§3.1, §4, §9, worded as in the spec's "DESIGN.md updates").
- Create: `apps/web/e2e/organizer-checks.spec.ts`

- [ ] **Step 1: Write the checks.**
  - Use `browser.newContext()` pages, and sign in through Mailpit as `organizer-payment.spec.ts`
    does.
  - **axe 0 violations** at 390 and 1280, on: sign-in; the list with one outing; new-outing with the
    When panel open and a range picked; the unpaid outing; the paid outing (pay through the fake
    checkout).
  - **Sticky header:** on `/` at 1280, scroll to the bottom; the header's bounding box top is 0 and
    it is visible. Click "Pricing"; the `#pricing` heading's top is below the header's bottom.
  - **Footer:** `/sign-in` and `/demo` show the footer with no "Pool photograph" text; `/outings`
    has no `contentinfo`.
  - **No horizontal scroll** at 320 (`scrollWidth <= 320`) on sign-in, the list and the open When
    panel.
  - **Box-shadows:** move the mouse to (0,0) and blur, then count elements whose computed `box-shadow`
    is not `none`. Expect exactly 1 on sign-in, the list, the outing page and the open When panel, and
    0 on check-email and the empty list.
  - **Focus:** Tab to the When trigger, then into a calendar day; `outline-style` is not `none` for
    both.
  - **Type:** no computed `font-weight > 500` on any element except `optgroup` and `option`; nothing
    uppercase with `letter-spacing > 0`.
  - **Reduced motion:** in a context made with `browser.newContext({ reducedMotion: 'reduce' })` (as
    `demo-checks.spec.ts` does), every `button`, the calendar's included, has `transition-duration`
    `0s`.
- [ ] **Step 2: Run e2e in the worktree.**
  - First `git -C ../Rallvo-landing status --porcelain` must print nothing. If it prints anything,
    stop and report it; never discard work there.
  - `git -C ../Rallvo-landing switch --detach <HEAD>`.
  - Copy the changed and new files under `apps/web` and `docs` into the worktree.
  - Run `pnpm install` if `package.json` changed.
  - Run `PLAYWRIGHT_PORT=3300 PLAYWRIGHT_API_PORT=3301 pnpm --filter @rallvo/web exec playwright test e2e/organizer e2e/demo-checks`.
    Expect all to pass, `organizer-payment.spec.ts` included.
  - Clean up (safe only because status was empty before the copy): `git -C ../Rallvo-landing checkout -- . && git -C ../Rallvo-landing clean -fd apps docs`.
- [ ] **Step 3: After-screenshots** of every screen at 390 and 1280 on port 3100 (the controller does
      this), shown next to the mockup boards.
- [ ] **Step 4: Stage** and propose `test(web): organizer browser checks; DESIGN.md covers organizer screens`.
