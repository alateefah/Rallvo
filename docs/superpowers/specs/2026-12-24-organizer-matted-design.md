# Organizer screens: Matted card redesign, with one "When" field

Approved by the founder on 2026-12-24 from the Hallmark mockups (direction **B, Matted card**, plus
the single start-and-end field): https://claude.ai/artifact/DgZj2FqE6bS3QicMpFwtAC

Screenshots: `assets/2026-12-24-organizer-mockup-390-1.png`, `assets/2026-12-24-organizer-mockup-390-2.png`
(each row: before, A, B; B was chosen) and `assets/2026-12-24-organizer-when-field-mockup.png`. The
mockup's time dropdowns became any-minute time boxes after review.

## Intent

The homepage and `/demo` now use the Gallery look; the organizer screens still use the older look
(bold Arial, coral pill buttons, an uppercase eyebrow). Signing in should feel like the same
product. Organizers also asked for the outing dates to work like booking a flight: one field that
holds the start and the end, picked in one go.

## Goals

- Every organizer screen uses the Gallery system: cream ground, Sentient Light headings, Hanken
  Grotesk text, Plex Mono for dates and times, ink buttons with a 4 px radius, hairline rules.
- On screens that have a main object, it sits on the homepage's matted card (`bg-card` plus
  `shadow-lift`): **at most one shadowed card per screen**, never a card inside a card. The Screens
  table says which screens have one.
- One header across the site: signed-out screens use the homepage header; signed-in screens use the
  same bar with the account links.
- The four start and end inputs become one **When** field that opens a range calendar with both
  times.

## Non-goals

- No change to what the API accepts or returns, the payment flow, the lock rules or any error
  message text, except the two copy changes listed below.
- No new screens. No home-screen install (PWA). The invitations and children screens don't exist yet.
- The homepage contact form must not change. `components/ui/*` stays as it is, apart from `Badge`, which
  only organizer screens use. Organizer screens stop importing `Button`, `Input`, `Label` and `Alert` from
  `components/ui/` and use new Gallery parts in `components/organizer/gallery/` instead (see Shared parts).

## Anti-goals

- Removing any field, button, message, state or piece of information (DESIGN.md §1.5).
- A calendar a keyboard or screen-reader user cannot operate.
- Showing a past day as selectable, or letting the form send a different schedule than the field shows.

## Screens (all at 640 px app width, designed at 390 px first)

Routes under `app/(organizer)/`. Each row says which element is the matted card.

| Screen                                         | Matted card                                                                 | Other surfaces                                                                     |
| ---------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `/sign-in`                                     | the email form (label, input, button)                                       | note and "Trouble signing in?" line on the ground                                  |
| `/sign-in/check-email`                         | none                                                                        | "Nothing arrived?" on a `sand` panel; status and alert messages unchanged          |
| `/sign-in/verify` (name step)                  | the name form                                                               | "Email confirmed" in `teal-deep` with a drawn check icon (not the ✓ character)     |
| `/sign-in/verify` (signing in, expired, error) | none                                                                        | plain text on the ground, same copy                                                |
| `/outings` (empty)                             | none                                                                        | the empty message on a `sand` panel, in Sentient 20 px                             |
| `/outings` (list)                              | the list, one card holding every outing, rows split by `rule` hairlines     | loading and error states unchanged                                                 |
| `/outings/new`, `/outings/[id]/edit`           | none (the form sits on the ground)                                          | "After payment" on a `sand` panel; edit-page status alerts unchanged               |
| `/outings/[id]`                                | the times block (Starts, Ends, time zone and length, destination and venue) | the pass panel on `sand`; paid panel on `teal-tint`; payment history as ruled rows |
| checkout success, cancelled                    | the result card (cancelled, closing, couldn't close, held, confirming)      | "Payment confirmed" on `teal-tint` with no shadow                                  |

Every other state keeps its copy and moves to the same tokens: checkout open (pass panel on `sand`, "Continue to
payment" primary, "Cancel checkout" quiet), held for review (plain card copy, no shadow), "Start time
passed" badge, the delete-draft confirm (a `rule`-bordered box, no shadow), and the spinner on
"Confirming your payment…" (kept, with its reduced-motion rule).

## Shared chrome

- `app/(organizer)/layout.tsx` keeps the flag and preview-host checks and drops its own header. Two
  nested layouts add the header: `app/(organizer)/sign-in/layout.tsx` (signed out) and
  `app/(organizer)/outings/layout.tsx` (signed in).
- `app/(organizer)/layout.tsx` wraps its children in `homeFontVariables`, `font-home-sans`,
  `bg-cream`, `text-ink-soft`, and preloads `Sentient-Light.woff2` like `/` and `/demo` do.
- **Signed out** (`/sign-in/*`): `SiteNav tone="home"` with a new `current` value of none, so section
  links point at `/#how` and so on (the `/demo` behaviour, generalised: `current="demo"` keeps its
  meaning; a new `homeLinks` boolean, or equivalent, makes the links absolute without marking a page current).
- **Signed in** (`/outings/*`): a new client `OrganizerNav` in `components/organizer/`. It uses the same bar
  (cream, `rule` bottom border, `max-w-7xl`, `Brand weight="medium"` linking to `/`), and on the right
  "My outings" (`aria-current="page"` on `/outings`), the organizer's name in `muted`, and "Sign out".
  This moves the name and "Sign out" from the top of `/outings` into the bar, so they appear on every
  signed-in page. The sign-out code is the same: it moves into `OrganizerNav`. On phones all three
  stay visible. While the name loads, its slot is empty (no layout shift: "My outings" and "Sign out"
  sit at the edges and never move); if loading fails, the name is left out and Sign out still works.
  A long name is cut with an ellipsis (`truncate`, at most 40% of the bar), so nothing overflows at
  320 px.
- The "Sign-in isn't available on previews" screen gets the same fonts and ground; copy unchanged.
- **Footer** (founder decision, 2026-12-24): every page that shows the homepage header (`/sign-in/*`,
  the previews screen and `/demo`) also ends with the homepage footer, `SiteFooter tone="home"`, but
  without the pool photograph credit, since those pages do not show the photograph. The credit stays
  on `/` only. Signed-in pages (`/outings/*`) have no footer.
- **Sticky header** (founder decision, 2026-12-24): the homepage header (`SiteNav tone="home"`, on `/`,
  `/demo`, `/sign-in/*` and the previews screen) and `OrganizerNav` stay pinned to the top of the
  screen while the page scrolls (`sticky top-0 z-40`, same cream bar and `rule` border, no
  animation), so the section links and the account links are always reachable. Section targets on
  `/` (`#how`, `#families`, `#partners`, `#pricing`, `#contact`) get a scroll margin at least the
  bar's height so a jumped-to heading is never hidden under it.
- `PageBar` ("My outings" back link and the optional "Edit") keeps its place under the header. The
  "←" becomes a drawn chevron, and the links use `GALLERY_LINK`.

## Shared parts

New presentational parts in `components/organizer/gallery/`, each in its own file with its own test:
`Field` (label, hint, error slot), `TextInput`, `SelectInput`, `GalleryButton` (primary, quiet, on the
`GALLERY_BUTTON_*` constants), `Notice` (the alert: same `role` rules and colours as `Alert`, 4 px
radius). Every organizer import of `components/ui/{button,input,label,alert}` moves to these:
sign-in, check-email, verify, outings list, outing page, new and edit pages, checkout success and
cancelled, `outing-form`, `pay-card` and `delete-draft`. `components/contact-form.tsx` keeps its imports.

## Type, controls and colour

- Page titles: Sentient Light, 30–34 px (DESIGN.md §4 page title). No bold anywhere on these screens.
- Labels: Hanken 500, 14 px, `ink`. Hints and notes: 13–14 px, `muted`. "(optional)" in `muted` 400.
- Inputs and selects: 48 px tall, 4 px radius, 1 px `line` border, `card` fill. Invalid fields get a
  `coral-deep` border. Locked fields: `sand` fill, `slate` text.
- Buttons: `GALLERY_BUTTON_PRIMARY` (ink) for the one primary action per screen; `GALLERY_BUTTON_QUIET`
  for secondary actions ("Send a new link", "Back to my outing", "Cancel checkout"). Disabled buttons:
  `mist` fill, `slate` text, `not-allowed` cursor, plus the `disabled` attribute. "Delete draft" stays a
  `coral-deep` text button.
- Badges (`components/ui/badge.tsx`): 4 px radius, Hanken 500, 13 px. Same labels and colours (§5).
  The status badge moves from above the title to just under it.
- Alerts: 4 px radius; same colours and roles.
- Mono (`font-home-mono`) for dates and times only: the Starts and Ends values, list date ranges,
  payment history times and the When field's value. Never on labels or buttons.
- Focus: `GALLERY_FOCUS` (2 px `coral-ink` outline) on every control; `GALLERY_FOCUS_ON_INK` is not
  needed (no ink surfaces remain).
- The Group Pass price: Sentient Light 48 px in `ink` on `sand`; tax note and "one time, whole group" in
  `ink-soft` 13 px.

## Copy changes (the only two)

1. Date ranges use "to" in place of the en dash: `formatRange` in `lib/outing-format.ts` returns "Sun
   27 Dec, 10:00 AM to 4:00 PM" (same day) and "Sat 26 Dec, 10:00 AM to Mon 28 Dec, 4:00 PM". Its
   unit tests change to match.
2. "Starts" and "Ends" inputs become the **When** field (below). The labels Starts and Ends stay on
   the outing page.

Everything else is the existing text, word for word, including the middle dots in DESIGN.md §5 status
labels and "Toronto time · 6 hours".

## The When field

A new client component `components/organizer/when-field.tsx`, used by `OutingForm` in place of the
four inputs.

**Closed:** a button styled as an input, labelled "When" (a visible `<label>`/`aria-labelledby`), with a
calendar icon. It shows the value as "Sat 26 Dec, 10:00 AM to Mon 28 Dec, 4:00 PM" (mono), or the placeholder "Start
and end" when empty. The text comes from a new pure function `formatLocalRange(startDate, startTime,
endDate, endTime)` in `lib/outing-format.ts` that formats the four local strings directly (no time-zone
conversion, no instant), so it always shows exactly what will be sent. Partial states: start day only
reads "Sat 26 Dec, pick an end day"; days without times read "Sat 26 Dec to Mon 28 Dec, pick the
times"; one time missing shows the other and "pick the end time" (or start). `aria-expanded` and
`aria-controls` point at the panel.

**Open:** a panel directly below the field, in the page flow (not a modal and not floating), so it works the
same on a phone and needs no focus trap. It holds:

- The line "Choose the start day, then the end day" in `muted`.
- A range calendar from **react-day-picker** (v9, MIT, with date-fns). Two months side by side from
  640 px wide, one month with previous and next buttons below that. Its own keyboard grid navigation
  and labels are kept.
- Picking: the first tap sets the start day and clears the end day; the second tap sets the end day
  (the same day twice makes a one-day outing). A tap before the start day, or any tap once both days
  are set, starts a new range from that day with no end day. This is controlled by the field, not
  react-day-picker's default extend-or-shrink behaviour.
- Disabled days: days before today in the selected time zone. Only while the end day is being picked,
  days after the last day that can still hold an end within 168 hours of the start are disabled too
  (the start day plus 7 days; when no start time is chosen yet, measured from 00:00). Elapsed hours,
  not calendar days, decide it, so a clock change never blocks an outing the API accepts. The exact
  limit is still checked by the existing server error, which keeps its "This one is …" message.
- Days already chosen that are now in the past (editing a draft whose start has passed, or a time
  zone change that moves "today") stay shown as selected and keep their values; they just can't be
  picked again. Save sends them as today, and the existing server error explains what to change.
- Start time and End time: two native `<input type="time">` fields with visible labels, any minute
  allowed, as today (founder decision 2026-12-24). Phones show their own time picker; values stay
  `HH:mm`, so existing outings keep their exact times. Styled like the other inputs (48 px, 4 px
  radius, `line` border, `card` fill).
- A summary line of the current choice (mono) and a **Done** button (primary) that closes the panel
  and returns focus to the field. Escape also closes it and returns focus. Selections made before
  closing are kept either way.

**Values:** the field reads and writes the same four values `OutingForm` holds today (`startDate`,
`startTime`, `endDate`, `endTime`), so submit, change detection, `scheduleChanged` and the request body
don't change.

**Errors:** the `start` and `end` errors (client checks and server errors from `outingFormError`) both
show under the When field, in the order start then end, with the existing ids `start-error` and `end-error`.
The field button is not given `aria-invalid` (not allowed on the button role): it links the errors through
`aria-describedby`, shows a `coral-deep` border, and carries `data-invalid="true"`. The form's
focus-first-invalid query becomes `[aria-invalid="true"], [data-invalid="true"]`.

**Locked** (`scheduleLocked`): the field is a disabled button with `sand` fill showing the value; the
panel cannot open; `schedule-locked` ("Locked because the pass covers these dates") is linked through
`aria-describedby`, as today.

**Time zone** stays its own select above the When field. Changing it keeps the chosen days and times
(they are local to the outing's zone, as today).

## DESIGN.md updates

- §3.1: the Gallery direction now covers organizer screens; "App screens keep today's palette" is
  replaced by: organizer screens use Gallery, with one shadowed card per screen (the matted card above).
- §4: the scope notes ("other screens keep Arial") are updated to say every current screen uses
  Gallery; the Shadows line allows one card per organizer screen.
- §9: a row for "Organizer screens: Matted card (Hallmark, option B) and the When field", Approved
  2026-12-24, with the mockup link above.

## Testing

- Unit (Jest, jsdom), regression tests for every behaviour:
  - When field: opening and closing, Escape and Done returning focus, range picking (start, end,
    same-day, restart after a complete range, tap before start), the 168-hour end-day limit including
    a spring clock change, disabled past days, an already-chosen past day kept, any-minute
    times kept exactly, locked state, both errors shown and linked, and the summary text.
  - `OutingForm`: same request body as today for create and edit (schedule only when changed).
  - `formatRange` "to" output, and `formatLocalRange` for full and partial values.
  - `app/(organizer)/outings/page.test.tsx` and any other test asserting the en dash change to "to".
  - `OrganizerNav`: shows My outings, the name and Sign out; sign out calls the API and goes to `/sign-in`.
  - No `font-bold` or `.eyebrow` under the organizer layout.
- Browser (Playwright, `e2e/`):
  - `organizer-payment.spec.ts` changes only to fill dates through the When field, and then passes.
  - A new `organizer-checks.spec.ts`:
    - axe at 390 and 1280 on sign-in, the outings list, the new-outing form with the calendar open,
      the unpaid outing and the paid outing;
    - no horizontal scroll at 320;
    - at most one element with a computed box-shadow per screen, and exactly one where the Screens
      table names a matted card, checked with the mouse moved away and nothing focused (focus rings
      are box-shadows; the calendar's own styles must add none);
    - visible focus on the When field and a calendar day;
    - reduced motion turns transitions off.
- e2e runs in the Rallvo-landing worktree on ports 3300/3301 (never 3000 or 3100).

## Left to the builder

Exact spacing within the tokens, the calendar's class names and styling hooks, how `SiteNav`'s absolute-link option is
named, and the file split inside `components/organizer/` (types in their own files where shared).
