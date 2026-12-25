# Demo page redesign: Ink log

Approved direction: 2026-12-24 (founder: "go with Ink log, wording changes ok"; confirmed: mostly
light cream page, one ink Activity panel, Sentient / Hanken Grotesk / IBM Plex Mono). Mockups:
https://claude.ai/artifact/XvPTDWnz1qhU7qjp4MhA8D (option B). Reference screenshots of mockup B,
committed beside this spec: `assets/2026-12-24-demo-ink-log-mockup-1280.png` and
`assets/2026-12-24-demo-ink-log-mockup-390.png`. Made with the Hallmark design skill inside the
locked Gallery system. Design rules: `docs/DESIGN.md` §3.1, §4 and §5. Where the mockup and this
text differ, this file fixes the words; the mockup shows the look. The mockup shows one state
(Splash Bay, step 4 of 12); this file says how every other state looks.

## Why

The homepage now uses the Gallery design, and its main button ("Explore the demo") leads to
`/demo`, which still has the old look: Arial, bold everywhere, rounded cards, an uppercase eyebrow
and a teal Play button. The jump between the two pages is the most visible seam on the site. The
goal is a `/demo` that reads as the same product as the homepage, with the homepage's outing card
coming to life as the story plays. Success is the founder's sign-off on after-screenshots that
match mockup B, plus the checks under Tests.

## Goals

- Restyle `/demo` to mockup B at 1280 px and 390 px, in every state the player can show.
- Use the homepage fonts on `/demo`: Sentient Light (headings, outing names, moment titles,
  children's names, the quoted typed reply), Hanken Grotesk (everything else), IBM Plex Mono (every
  clock time and report age, the step counter).
- The page's signature: the children shown in the homepage's outing card, beside the group's
  Activity log on one ink panel.

## Non-goals

- No change to what the player does: the outings, steps, captions, timings (`STEP_MS`), tab
  keyboard behaviour, Play/Pause/Back/Next logic, `aria-live` announcements and the reduced-motion
  behaviour stay as they are.
- No change to the demo scripts' events, people, places or captions
  (`2026-12-23-demo-scenarios.md`), apart from the separators listed under Copy changes.
- The organizer app screens (sign-in, outings, checkout), Privacy and Terms are not restyled here.

## Anti-goals

- Anything removed from the screen. DESIGN.md §1.5: a restyle never drops information, fields,
  buttons or behaviour. Every element described under Decided below is still shown.
- Any claim that a child is safe, tracked or found; the disclaimer stays word for word.
- A second ink surface or a second shadowed card on the page.
- Colour as the only signal: the Activity dots are removed, and every state keeps its words.

## Copy changes

All approved by the founder on 2026-12-24.

| Where                     | Today                                                                              | New                                                                                                                                                                                      |
| ------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Above the title (eyebrow) | "FICTIONAL DEMONSTRATION" (uppercase, tracked)                                     | removed; see the next row                                                                                                                                                                |
| Pill beside the title     | "Simulated • No real data"                                                         | one plain line under the title: **"A fictional demonstration. Simulated, with no real data."**                                                                                           |
| Outing sub-line           | "Saturday at Splash Bay · Family weekend · one Group Pass covers the whole outing" | "Saturday at Splash Bay, a family weekend. One Group Pass covers the whole outing." Rule: `{group}, a {kind with its first letter lower-cased}. One Group Pass covers the whole outing.` |
| Moment heading            | "MOMENT 1 OF 2" (uppercase) "Can someone watch Mia?" "· Water park"                | "Moment 1 of 2", the title, then the setting, separated by space only, no dot                                                                                                            |
| Child card detail         | "Aunt Maya is with her · By the steps · just now"                                  | "Aunt Maya is with her, by the steps" with the age ("just now") in its own mono tag                                                                                                      |
| Out-of-date child detail  | "Uncle Daniel was with her · Courtyard · 25 min ago. Ask for an update."           | "Uncle Daniel was with her, courtyard. Ask for an update." with no separate age tag: the row's one tag says "Out of date · 25 min ago"                                                   |
| Out-of-date badge         | "Out of date · 25 min" (Hanken badge)                                              | one mono tag with the clock icon, as on the homepage: **"Out of date · 25 min ago"**                                                                                                     |
| Place with its own comma  | "You're with Mia · Outdoor pool, by the steps"                                     | "You're with Mia, outdoor pool, by the steps" (Activity) and "You're with her, outdoor pool, by the steps" (card)                                                                        |
| Activity line             | "Aunt Maya can see Mia · By the steps · “I'm on the bench right next to her”"      | "Aunt Maya can see Mia, by the steps" with the quote on its own line under it                                                                                                            |
| Activity moment divider   | "EARLIER · WATER PARK" (uppercase, tracked)                                        | "Earlier: water park"                                                                                                                                                                    |
| Activity update reply     | "Priya: I'm in · “Save me a spot”"                                                 | "Priya: I'm in" with the quote on its own line under it                                                                                                                                  |
| Typed notes elsewhere     | question rows and Riverside person rows: the note after the answer, in quotes      | unchanged words; the note stays on the same row after the answer, in curly quotes, in `muted`                                                                                            |

Rules behind the table:

- A place or setting that follows a comma or a colon has its first letter lower-cased, as the
  approved demo script already writes them. Today's full list, which a test pins (a new place
  must be added to the list on purpose):

  | In `scenarios.ts`           | Shown after a comma or colon |
  | --------------------------- | ---------------------------- |
  | By the fountain             | by the fountain              |
  | By the steps                | by the steps                 |
  | Courtyard                   | courtyard                    |
  | Outdoor pool                | outdoor pool                 |
  | Outdoor pool, by the steps  | outdoor pool, by the steps   |
  | Room 214                    | room 214                     |
  | Wave pool                   | wave pool                    |
  | Water park (setting)        | water park                   |
  | Back at the hotel (setting) | back at the hotel            |
  | Main gate (setting)         | main gate                    |
  | Main stage (setting)        | main stage                   |

  Where a place stands on its own (the moment's place line, the setting beside the moment title)
  it keeps its capital.

- The out-of-date status keeps its middle dot, "Out of date · 25 min ago", because it is the §5
  status label and the homepage shows it the same way; it gains "ago" to match the homepage tag.
  All other labels, captions, quick replies, end lines and the disclaimer stay word for word.
- The middle dots go from the engine's strings (`lib/demo/engine.ts`), not only from the screen:
  the card detail and the Activity line become structured fields (see Decided), so screen readers
  hear the same words people read.

## Approaches considered

1. **A · Paper**: all light, the moment as the one shadowed card, Activity as a hairline timeline.
   Calmest, but it loses today's strong two-column split and has no link to the homepage card.
2. **B · Ink log (chosen)**: the children in the homepage outing card, Activity on the one ink
   panel. It keeps today's layout, so people who know the demo find everything where it was, and it
   ties the page to the homepage.
3. Keep today's demo and only swap fonts: rejected; the rounded cards, bold type and teal button
   would still clash with the homepage.

## Decided

### Page and chrome

- The page wrapper on `/demo` gets the homepage font variables (`homeFontVariables`) and
  `font-home-sans`, ground `bg-cream`, body text `ink-soft`. `/demo` preloads
  `Sentient-Light.woff2` the same way `/` does. Theme colour `#FBFAF6`.
- Top bar: the homepage's own nav (`SiteNav tone="home" current="demo"`), so the header is the same
  on every Gallery page: the logo linking home, the four section links pointing at the homepage
  sections (`/#how`, `/#families`, `/#partners`, `/#pricing`), and "Try the demo" shown as the
  current page (`aria-current="page"`, the primary ink button). It keeps the homepage nav's width
  (`max-w-7xl`), slightly wider than the 1160 px content. No "Back to Rallvo" link. (Changed after
  build, founder decision 2026-12-24.)
- Container: max width 1160 px, centred; 20 px side padding on phones, 32 px from 768 px. `/demo` is a
  marketing page with two columns, not an app screen, so §2's 640 px app width does not apply; DESIGN.md says so.

### Title block

- h1 "See how Rallvo works" in Sentient Light, 32–48 px fluid, `ink` (a `/demo` exception to §4's 26–30 px, recorded in DESIGN.md; see below).
- Under it, in `muted`, 14 px: "A fictional demonstration. Simulated, with no real data."
- The disclaimer (unchanged words, `data-testid="disclaimer"` kept) sits between two 1 px `rule`
  hairlines, 14 px `ink-soft`, measure about 72 characters. No coral box.

### Outing tabs

- The two outings are boxed buttons with a 4 px radius: unselected `card` ground with a 1 px
  `line` border, outing name in Sentient Light 20 px `ink`, kind in 12 px `muted`. Selected: `ink`
  ground, name in `cream`, kind in `on-ink`. At least 44 px tall.
- From 481 px they sit in a row with 8 px between them; at 480 px and below they are a two-column
  grid and their text may wrap (no horizontal scroll at 320 px).
- Roles, `aria-selected`, roving `tabIndex`, arrow/Home/End keys and `aria-controls` unchanged.

### Layout

- Below 1024 px: one column in the order story, then Activity. From 1024 px: two columns,
  `minmax(0,1.5fr)` story and `minmax(0,1fr)` Activity, 56 px apart. Today's DOM order is kept.

### The story column

- Outing name (h2) in Sentient Light 28 px, the story clock (`data-testid="story-clock"`) in Plex
  Mono 15 px `ink` on the right. Under it the sub-line from Copy changes, 14 px `muted`.
- "In this group" in `muted`, then each adult's name in 14 px Hanken 500 `ink`, separated by space
  only. No pills.
- Moment heading (`data-testid="moment-heading"` kept): "Moment 1 of 2" in 14 px `muted` (only
  when there is more than one moment, as today), the title (h3) in Sentient Light 22 px, the
  setting in 14 px `muted`.
- **The moment box** (`data-testid="moment"` kept): no shadow, 1 px `rule` border, 2 px radius,
  24 px padding.
  - Avatar: 36 px round `sand` circle with the initial (unchanged logic), `ink`.
  - Action line ("Aunt Maya replied") in Hanken 500 `ink`.
  - Quick replies: 4 px radius, 1 px `line` border, 12 px `ink-soft`; the chosen one `ink` ground
    with `cream` text (was teal). `aria-current` kept.
  - Place line: the pin icon (kept, `aria-hidden`) and the place in 14 px `ink`.
  - Typed note: in Sentient Light 20 px `ink`, in curly quotes, no bubble. The sr-only "Typed: "
    prefix is kept.
  - The intro paragraph (before the first step and on a scene step): 16 px `ink-soft`.
  - Caption (`role="status"`, `aria-live="polite"`, the sr-only description kept): under a 1 px
    `ink` hairline, Hanken 500 `teal-deep` (7.64:1 on cream, 7.91:1 on card). No tinted box.
- **Controls:** Play/Pause/Play again is the homepage primary button (`GALLERY_BUTTON_PRIMARY`:
  `ink` fill, `cream` text, 48 px, 4 px radius). Back and Next are the homepage quiet button
  (`GALLERY_BUTTON_QUIET`: transparent, 1 px `ink` border). `aria-disabled` and its 50% opacity
  unchanged. "Step 4 of 12" (`data-testid="progress"`) in Plex Mono 13 px `muted`, at the right;
  under 481 px it drops to its own line.
- **Group update** (when shown): a 1 px `teal` border box, 2 px radius, on `teal-tint`;
  "Group update from Priya" in 12 px Hanken 500 `teal-deep`, the text in 16 px Hanken 500 `ink`.
- **Question** (`data-testid="question"` kept): a section head row, the title ("Your question
  about Mia") in Sentient Light 20 px and "2 of 3 replied" / "All sorted" in 14 px `muted`, over a
  1 px `ink` hairline. One row per adult over 1 px `rule` hairlines: the name in Hanken 500 `ink`
  (130 px column from 481 px, stacked above the answer below that), the answer in `ink-soft`, the
  typed note in `muted`. "No reply yet" stays italic in `slate` (DESIGN.md §5).
- **Children / People card**: the one shadowed card on the page (`shadow-lift`, `card` ground,
  2 px radius, 24 px padding), styled like the homepage outing card.
  - Head: "Children" (or "People") in Sentient Light 22 px over a 1 px `ink` hairline.
  - Child row (over 1 px `rule` hairlines, none under the last row): the name in Sentient Light
    30 px `ink` with "age 6" in 14 px `muted` beside it, then the report line in 14 px `ink-soft`.
    On the right, stacked: the status badge (`data-testid="status-<id>"`) and the report-age tag.
  - Reading order (the DOM order, which a screen reader follows): name, child's age, status
    badge, then `data-testid="report-<id>"`, which holds, in order, the report sentence, the report
    age and, when out of date, "Ask for an update.". The report age is shown once, in the tag on the
    right; inside `report-<id>` it is sr-only, so it is read right after the report it belongs to and
    never before "Ask for an update." is reached. The visible tag is `aria-hidden`.
  - Badges, 4 px radius, Hanken 500 12 px, by tone (DESIGN.md §5): with = `teal-deep` on
    `teal-tint`; seen = `coral-deep` on `coral-tint`; none = `slate` on `mist`. The report-age tag
    (Plex Mono 13 px) uses the same pair as its row's badge.
  - **An out-of-date child row is the homepage's stale row:** the whole row on `stale-tint` with
    the dashed `stale-border`, 12 px padding. It has **one** tag and no separate badge: "Out of
    date · 25 min ago" in Plex Mono 13 px `stale`, with the clock icon, on no ground of its own
    (the row's tint is its ground); this tag carries `data-testid="status-<id>"`. Colours in the
    row: the name `ink` (10.75:1 on `stale-tint`), "age 8" `muted` (4.56:1), the report line and
    "Ask for an update." `stale` (6.75:1).
  - Person row (Riverside Festival): avatar, name in Hanken 500 `ink`, badge (`data-testid`
    kept), and the typed note in 14 px `muted` in curly quotes; same hairlines.
  - The footnote "Updates older than 15 min are marked out of date." in 12 px `muted`, inside the
    card, when children are shown (as today).

### The Activity panel (the ink band)

- `ink` ground, 2 px radius, 28 px padding (24 px under 481 px), no shadow. From 1024 px it sits in
  the right column, top-aligned with the story column and not sticky.
- "Activity" (h2) in Sentient Light 24 px `cream`, over a 1 px hairline in `on-ink` at 35%.
- Each entry (`data-testid="timeline"` kept on the list): a 72 px column with the clock in Plex
  Mono 13 px `on-ink`, then the line in 14 px `on-ink` (10.30:1) and, if there is one, the quote
  under it in `on-ink-soft` (`#B9C8C2`, 7.63:1, a new token). Rows over 1 px hairlines in `on-ink`
  at 18%. No dots, no vertical line.
- Moment divider: "Earlier: water park" in 13 px Hanken 500 `coral-light` (5.89:1), sentence case,
  over a 1 px hairline, spanning both columns.
- The panel has nothing focusable today. If a focusable element is ever added inside it, its ring is
  2 px `coral-light` (`GALLERY_FOCUS_ON_INK`).
- The panel carries `data-testid="activity"`; it is the page's one ink band. Ink-filled controls
  (the selected tab, Play, the chosen quick reply) are controls, not surfaces, and don't count.

### Engine changes (`lib/demo/engine.ts`)

- `ChildCard.detail: string` becomes `report: string` (the sentence with the place joined by a
  comma, lower-cased as above), `reportAge: string | null` ("just now", "25 min ago"; `null` when
  there is no report) and `askForUpdate: boolean` (true when the report is out of date; the screen
  then adds the sentence "Ask for an update." after the report). "No update yet in this outing"
  stays as the report when there is none. `ChildCard.age: number` (the child's age, "age 6") is
  unchanged.
- The stale `badge` becomes `Out of date · ${reportAge}` ("Out of date · 25 min ago").
- `TimelineEntry.text` loses its ` · “note”` tail; a new `quote: string | null` carries the note.
  The place is joined with a comma. The divider text becomes "Earlier: {setting lower-cased}".
- Every other badge, the tones, replies, captions, end lines and every other field are unchanged.

### Fonts and shared pieces

- Reuse the homepage pieces: `homeFontVariables`, the Sentient `@font-face` rules, `shadow-lift`,
  `GALLERY_BUTTON_PRIMARY`, `GALLERY_BUTTON_QUIET`, `GALLERY_LINK`, `GALLERY_FOCUS`,
  `GALLERY_FOCUS_ON_INK`. New tokens only where none exists (`on-ink-soft`).
- No bold (700) on `/demo`; Sentient never above 400. No uppercase-with-tracking anywhere on the
  page; the global `.eyebrow` class stays for the screens that still use it.

### Contrast on `/demo`

| Pair                                 | Ratio         |
| ------------------------------------ | ------------- |
| `muted` on `cream` / on `card`       | 5.38 / 5.57   |
| `teal-deep` on `cream` / on `card`   | 7.64 / 7.91   |
| `teal-deep` on `teal-tint`           | 6.82          |
| `coral-deep` on `coral-tint`         | 6.05          |
| `slate` on `mist`                    | 6.75          |
| `stale` on `stale-tint`              | 6.75          |
| `cream` on `ink` / `on-ink` on `ink` | 12.67 / 10.30 |
| `on-ink-soft` on `ink`               | 7.63          |
| `coral-light` on `ink`               | 5.89          |

### DESIGN.md updates (same change)

- §3.1: the Gallery surfaces now cover `/` and `/demo`; on `/demo` the one shadowed card is the
  Children/People card and the one ink band is the Activity panel. Add `on-ink-soft`.
- §4: the font, label and radius rules apply to `/` and `/demo`. Add the `/demo` exceptions: the
  page title is 32–48 px fluid; Plex Mono also sets the story clock and the step counter ("Step 4
  of 12"), which are times and positions in the story.
- §2: note that `/demo` is a two-column marketing page, so the 640 px app-screen width does not
  apply to it.
- §5: the out-of-date label reads "Out of date · <age> ago" ("Out of date · 25 min ago"), as on
  the homepage.
- §9: add "Demo page: Ink log (Hallmark, option B)", approved 2026-12-24, with the mockup link.

## Left to the builder

- Exact Tailwind class names; new tokens are added under new names, existing ones never change.
- How the structured engine fields are rendered, within the words above.
- Spacing details matched to the mockup screenshots at 390 px and 1280 px.

## Tests

- Keep every existing test passing except where this spec changes copy or the engine's fields;
  update those assertions to the new words. That is how "nothing removed" is proven.
- New or adjusted regression tests:
  - engine: `report`, `reportAge` and `askForUpdate` for a fresh, an out-of-date and a no-report
    child, with lower-cased places; the stale badge "Out of date · 25 min ago"; timeline `text`
    without middle dots and with `quote`; the divider "Earlier: water park"; across every step of
    both outings, no `ChildCard.report`, `PersonCard.badge`, `TimelineEntry.text`, divider text or
    non-stale badge contains " · " (scenario captions and end lines are not checked: they have no
    dots and are fixed by the scenarios spec);
  - the places and settings in `scenarios.ts` are exactly the allow-list above, each with its
    lower-cased form;
  - the player: the reading order of a child row (report, then report age, then "Ask for an
    update.");
  - the player: "A fictional demonstration. Simulated, with no real data." is shown and the old
    eyebrow and pill are gone; the disclaimer text is unchanged; the sub-line follows the rule for
    both outings; "Moment 1 of 2" is sentence case;
  - `/demo` has no element with uppercase text and letter spacing, no computed font weight above
    500, Sentient never above 400, and every clock, report-age tag, the out-of-date tag and the step counter in Plex Mono;
  - exactly one element with the card shadow on `/demo`, and `data-testid="activity"` is the only
    element with `bg-ink` that is not a button or tab;
  - axe at 0 violations on `/demo` at 390 px and 1280 px, at the start, mid-story (step 4), on a
    stale state (Splash Bay moment 2) and on the Riverside people view; no horizontal scroll at
    320 px; focus visible on the tabs, buttons and links (all on cream);
  - the existing `e2e/demo.spec.ts` flows (play through both moments, switch outing, links) pass.
- After-screenshots at 1280 px and 390 px go to the founder next to mockup B.
