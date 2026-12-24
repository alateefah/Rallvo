# Homepage redesign: Gallery

Approved direction: 2026-12-24 (founder: "A · Gallery. Light cream, Sentient serif, hairlines,
matted resort photo"). Mockups: https://claude.ai/artifact/KQkJhDhesBGn88hQF1ccct (option A).
Reference screenshots of mockup A, committed beside this spec:
`assets/2026-12-24-gallery-mockup-1280.png` and `assets/2026-12-24-gallery-mockup-390.png`.
Built with the Hallmark design skill (its Atelier theme, on the Rallvo palette).
Design rules: `docs/DESIGN.md` §3.1 and §4. This spec replaces
`2026-12-24-homepage-day-sheet-design.md` (the dark option B, built in error and superseded).
Where the mockup and this text differ, this file fixes the words; the mockup shows the look.

## Why

The founder finds the current homepage bare and AI-looking. The unslop audit (2026-12-24) found
Arial everywhere, hierarchy carried by bold alone, uppercase eyebrows, fully rounded shapes with
soft shadows, a graph-paper hero, decorative circles, equal template cards and a generic headline.
The goal is a calm, light, hospitality-like page that looks designed and specific to Rallvo.
Success is the founder's sign-off on after-screenshots that match mockup A, plus the checks under
Tests.

## Goals

- Restyle the homepage (`/`) to mockup A at 1280 px and 390 px.
- Use the new fonts on the homepage only: Sentient (headings, children's names, figures), Hanken
  Grotesk (everything else), IBM Plex Mono (report ages).
- The hero's signature: the outing card resting on a matted resort photograph.

### The hero

- Left: h1 **"Who has the kids, and since when"**, then the two sentences, each its own line:
  **"Adults on your trip share who has each child, and when, without giving children another
  device."** and **"Built for families on a trip, and for the resorts and attractions that host
  them."** Then "Explore the demo" (primary, `/demo`) and the link "Resorts: talk to us"
  (`#contact`).
- Right: a matted print (white mat, thin card edge, one soft shadow) holding the pool photograph
  in a 4:5 frame. **No caption** under the print: the photo is not of Palm Cove, so nothing beside
  it names a place (the mockup's "Palm Cove / Saturday" caption is dropped). The outing card
  overlaps the print's lower left corner. From 1280 px (founder, 2026-12-24): half the card's
  width sits on the print and half hangs to its left, and the card's top is a third of the way
  down the print, so the hero stays short.
- The photograph is decorative: `alt=""`. It carries a light warm treatment (sepia 0.22,
  saturation 0.85, contrast 0.95, applied in CSS, the file itself unmodified apart from resizing).

### The outing card

A heading line, three rows. Every row says who has the child, where, **who shared it** and **how
long ago** (DESIGN.md §2).

- Heading line: **"Palm Cove, Saturday"** (Sentient) left, **"5 adults in this outing"** right.
- Rows, in order:

| Child (Sentient) | Status line                               | Shared line              | Age tag (Plex Mono)                     |
| ---------------- | ----------------------------------------- | ------------------------ | --------------------------------------- |
| Mia              | "With you, at the pool deck"              | "Shared by you"          | "2 min ago"                             |
| Theo             | "With Aunt Maya, at the snack bar"        | "Shared by Aunt Maya"    | "6 min ago"                             |
| Ellie            | "Was with Uncle Daniel, at the wave pool" | "Shared by Uncle Daniel" | clock icon + "Out of date · 40 min ago" |

- Recent rows: age tag in `teal-deep` on `teal-tint` (DESIGN.md §5 "With an adult" style).
- Ellie is the stale state, styled exactly as DESIGN.md §5 (the same as `/demo`): the whole row on
  `stale-tint` with a dashed `stale-border`, the status line and tag in `stale`, the clock icon
  `aria-hidden`.
- No note under the card (founder, 2026-12-24): the card's accessible name, "Example outing (fictional)", already says it is fictional.
- **Phones (below `md`), as in mockup A:** the print goes full width; the card follows it with a
  96 px upward overlap onto the print's lower part and a 16 px inset on each side. Inside the card each row is name, then the status line, then the shared
  line, with the age tag on the right; below 400 px the tag drops under the lines.
- **Accessible:** the card is real content, a list (`<ul role="list">`) inside a region labelled
  "Example outing (fictional)". The print and its photograph are `aria-hidden`.

## Non-goals

- The app screens, `/demo`, Privacy and Terms are not restyled. They keep Arial and their current
  look until their own mockups are approved.
- No new sections, features, claims or numbers.

## Anti-goals

- Any section, sentence, link, form field or behaviour from the current homepage removed or
  changed in meaning, beyond the copy changes below.
- Copy that uses safe, tracked, guaranteed, found or monitor. The FAQ question "Does Rallvo track
  children?" stays as it is.
- Any change to Privacy, Terms, `/demo` or the app screens, including their titles.
- Contrast below WCAG AA anywhere; the axe scan stays at 0 violations.
- The Sentient font files committed to the repository (their licence forbids publishing them; see
  Fonts).

## Copy changes

Everything not in these tables stays word for word, including every list item's full stop.

| Where          | Now                                                | New                                                                                                                                                                                                                                                                                                                                                  |
| -------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hero eyebrow   | "Stay close. Stay in the moment."                  | removed                                                                                                                                                                                                                                                                                                                                              |
| Hero headline  | "Better experiences, together."                    | "Who has the kids, and since when"                                                                                                                                                                                                                                                                                                                   |
| Hero paragraph | one paragraph, second sentence bold                | the two sentences above, each its own line, neither bold                                                                                                                                                                                                                                                                                             |
| Hero card      | one card (Ellie with Aunt Maya)                    | the outing card above, on the matted photograph                                                                                                                                                                                                                                                                                                      |
| Headings       | trailing full stops                                | no full stop                                                                                                                                                                                                                                                                                                                                         |
| Button arrows  | "Explore the demo →", "Talk to us about a pilot →" | the same words, no arrow                                                                                                                                                                                                                                                                                                                             |
| Pricing meta   | "one time · per group"                             | replaced by the figure row: "Paid: Once", "Covers: One group", "Outing length: Up to 7 days" (the day count from `GROUP_PASS`)                                                                                                                                                                                                                       |
| Footer tagline | "Better experiences, together." (homepage)         | removed on the homepage; Privacy and Terms keep it                                                                                                                                                                                                                                                                                                   |
| Footer credit  | none                                               | "Pool photograph: “Swimming Pool in a hotel in Tamil Nadu 03” by Kritzolina, CC BY-SA 4.0, resized and colour-treated, via Wikimedia Commons" (homepage footer only). The title links to https://commons.wikimedia.org/wiki/File:Swimming_Pool_in_a_hotel_in_Tamil_Nadu_03.jpg and "CC BY-SA 4.0" to https://creativecommons.org/licenses/by-sa/4.0/ |

### Section labels (eyebrows)

| Section  | Now: eyebrow + heading                                                         | New                                                                                                   |
| -------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| Families | "For families" + "Everyone on the trip knows who has the kids."                | heading "For families"; "Everyone on the trip knows who has the kids" as the lead line                |
| Resorts  | "For resorts & attractions" + "A calmer day for families, and for your staff." | heading "For resorts & attractions"; "A calmer day for families, and for your staff" as the lead line |
| How      | "How it works" + "“Wait, who has Mia?” Now you can just check."                | heading only: "“Wait, who has Mia?” Now you can just check". The nav link and `#how` stay             |
| Pricing  | "Pricing" + "Rallvo Group Pass"                                                | heading only: "Rallvo Group Pass". The nav link and `#pricing` stay                                   |
| Contact  | "For resorts & attractions" + "Bring Rallvo to your guests."                   | heading only: "Bring Rallvo to your guests"                                                           |

### Homepage metadata

Unchanged from what is already built: `app/page.tsx` exports its own title **"Rallvo: who has the
kids, and since when"**, description **"Families on a trip share which adult has each child, and
when. Built for travelling families and the resorts that host them."**, matching Open Graph and
Twitter text. `viewport.themeColor` becomes **`#FBFAF6`** (cream), the page's ground. The root
layout is untouched.

## Approaches considered

- **A · Gallery** (Atelier): light cream, Sentient, hairlines, the outing card on a matted resort
  photo. Chosen by the founder.
- **B · Day sheet** (Hedgerow): an ink-green page with the product as the picture. Built by
  mistake for Tasks 1–6 of the earlier plan and superseded; its reusable parts (homepage metadata,
  the header/footer `tone` prop, the outing rows and their tests, the form-state tests) carry over.
- Also compared, not chosen: an unslop polish, a hairline version, an Astryx version.

## Decided

- **Sections and order are unchanged:** nav, hero, audience split, how it works, pricing, contact,
  questions, footer.
- **Ground:** cream (`#FBFAF6`) throughout; sections separated by `rule` hairlines. The resorts
  column is a `sand` panel. Contact is the one ink band.
- **Header:** cream, a hairline under it, the Rallvo logo (the existing `Brand` mark), four links
  in `ink-soft`, "Try the demo" as the quiet button (ink outline, ink text).
- **Audience:** two equal columns. Families on cream; resorts in the `sand` panel (4 px radius,
  no shadow). Each: h2, lead line, a ruled list (first rule `ink`, the rest `rule`), then the
  button: families "Explore the demo" (primary), resorts "Talk to us about a pilot" (quiet). No
  check icons, no cards beyond the one panel.
- **How it works:** the heading, then three ruled rows: a small step number "01"–"03" in the body
  face (`muted`), the problem in Sentient on the left, the answer on the right (its lead in
  Hanken 500 `ink`, its body in `ink-soft`). The step numbers are decorative (`aria-hidden`).
- **Pricing:** two columns on cream. Left: h2 "Rallvo Group Pass", the price huge in Sentient
  `ink` (from `formatCad(GROUP_PASS.amountMinor)`, `data-testid="group-pass-price"`), then
  "+ applicable taxes" in `muted`. Right: a ruled `<dl>` of three figures (label in Hanken `muted`,
  value in Sentient `ink`): Paid / Once, Covers / One group, Outing length / Up to
  {GROUP_PASS.maxDurationDays} days. Then the existing sentence unchanged: "One adult pays;
  everyone they invite joins at no cost. One outing of up to 7 days. No subscription." Then
  "Available when sign-up opens." (Hanken 500 `ink`) and the primary button "Explore the demo".
- **Contact:** the ink band. Left: h2 "Bring Rallvo to your guests" in cream Sentient, the two
  paragraphs in `on-ink`, the mailto link cream with a `coral-light` underline. Right: a white
  card (2 px radius, the soft card shadow) holding the existing form: labels in Hanken 500 `ink`,
  underline-only fields (1 px `line` bottom border, `ink` on hover/focus), Name and Work email
  side by side from `md` up, the primary "Send" button. The states use the light colours the form
  had before this redesign (main at `12b8737`), with the 4 px radius rule applied:
  - field errors and the "failed" / "too many" message: `coral-deep` text on `coral-tint`,
    `rounded` (4 px), `role="alert"`;
  - sent: `teal-deep` text on `teal-tint`, `rounded`, `role="status"`, `break-words`; its first
    line in Hanken 500, not bold;
  - the privacy line under the button: "We use your details only to reply to you. See our Privacy
    policy." in `muted`, text-sm, "Privacy policy" as an ink link with a `coral-ink` underline;
  - the mailto links inside the failed / too-many messages: ink with a `coral-ink` underline,
    Hanken 500 (no bold).

  The no-API paragraph sits in the same white card, `ink-soft`, its mailto link styled the same.

- **Questions:** on cream; h2 left, the list right; summaries in Sentient `ink`; a `coral-ink` "+"
  that becomes "–" when open (no rotation); answers in `ink-soft`.
- **Footer (homepage):** cream with a hairline above, the logo, the three links underlined, then a
  base row with the copyright left and the photo credit right, both in `muted`. No tagline.
  Privacy and Terms keep today's footer exactly (the `tone` prop's default).
- **Buttons:** primary is `ink` fill with cream text, 48 px, 4 px radius; quiet is a 1 px `ink`
  outline with ink text. Hover: the primary fill darkens to `ink-soft`; the quiet button fills
  with `sand` on cream, and with `card` (white) inside the `sand` panel, so its hover always shows.
  On the ink band the primary button is the same ink-filled one inside the white card.
- **Links and focus:** links are ink with a `coral-ink` underline. The focus ring is a 2 px
  `coral-ink` outline on cream/white/sand, 2 px `coral-light` on the ink band; outline, not box
  shadow, so it survives forced-colours mode.
- **Shadows:** only the print and the outing card in the hero, and the contact form card, use the
  one soft card shadow. Nothing else has a shadow.
- **Shared styles:** `.eyebrow` in `globals.css` stays for the screens that use it.
- **Fonts:**
  - Sentient Light (300) for display: headings, children's names, the price and figures. Regular
    (400) only if a size needs it. No bold, no `<strong>` in Sentient text.
  - Hanken Grotesk 400 (body) and 500 (labels, emphasis) via `next/font/google`; 700 is not used
    (buttons are 500).
  - IBM Plex Mono 400 only for report ages, via `next/font/google`.
  - **Sentient is fetched at build time, never committed.** The licence (ITF FFL 2.0) allows
    self-hosting for our own website and forbids redistributing the files, including in a public
    repository; the files are used unmodified (no subsetting, renaming or format conversion).
    - **Source:** the official zip `https://api.fontshare.com/v2/fonts/download/sentient`. From it,
      exactly two files: `Sentient_Complete/Fonts/WEB/fonts/Sentient-Light.woff2` (SHA-256
      `1fbe20abed86cf809102debf40dbfb144c4afa9cfbc68f5a770e6f768085dbe3`) and
      `Sentient_Complete/Fonts/WEB/fonts/Sentient-Regular.woff2` (SHA-256
      `6d7aa67a71b6e507853a59fbe952df16823bd80801ba60d88304122110389e2d`).
    - **Destination:** `apps/web/public/fonts/sentient/` (git-ignored), served at
      `/fonts/sentient/…`.
    - **Its own uncached step:** a `fonts` script in `apps/web` (with `"cache": false` in
      `turbo.json`), run before `build` and `dev`, so a cached build can never skip it.
    - **Loading:** a plain CSS `@font-face` rule (family "Sentient", weights 300 and 400,
      `font-display: swap`) in the homepage stylesheet, **not** `next/font/local`, so a missing
      file can never break the build. The family stack is `Sentient, Georgia, serif`.
    - **When the download fails or a checksum does not match:** on production builds
      (`VERCEL_ENV=production`) the step exits with an error and the deploy fails, so the live site
      never ships without Sentient. On every other build (local, CI, previews) it prints a warning,
      writes nothing, and headings fall back to Georgia.
  - The Hanken Grotesk and Plex Mono variables are set on the homepage wrapper, not `<body>`;
    `display: swap`.
- **The photograph:** the Wikimedia file "Swimming Pool in a hotel in Tamil Nadu 03" by
  Kritzolina, CC BY-SA 4.0, resized to at most 1200 px wide and stored in `apps/web/public/`. The
  credit is in the homepage footer (see Copy changes). It is a stand-in the founder may replace
  later; replacing it removes the credit line.
- **Motion:** hover and focus change colour only (150–220 ms); the primary button has a 0.98 press
  scale; under `prefers-reduced-motion` all transitions and the press are off.

### Contrast on the homepage

All measured; all pass WCAG AA (4.5:1 text, 3:1 control edges).

| Use                                 | Text / edge on ground                                                              | Ratio                |
| ----------------------------------- | ---------------------------------------------------------------------------------- | -------------------- |
| Headings, strong text               | `ink` `#17352F` on cream                                                           | 12.67:1              |
| Body text                           | `ink-soft` `#2F4943` on cream / on white card                                      | 9.33 / 9.66:1        |
| Secondary text, labels, captions    | `muted` `#5B6B66` on cream / sand / white                                          | 5.38 / 4.61 / 5.57:1 |
| Text in the resorts panel           | `ink` / `ink-soft` on sand                                                         | 10.87 / 8.00:1       |
| Link underline, focus ring on light | `coral-ink` `#C33613` on cream / white                                             | 5.21 / 5.40:1        |
| Coral text on sand                  | not used: `coral-ink` on sand is 4.47:1 — use `coral-deep` (5.92:1) if ever needed | —                    |
| Recent age tag                      | `teal-deep` on `teal-tint` (not `teal`, 4.48:1)                                    | 6.82:1               |
| Out of date row                     | `stale` on `stale-tint`; dashed `stale-border` edge                                | 6.75:1; 3.84:1       |
| Form field edge                     | `line` `#857F70` on white                                                          | 3.95:1               |
| Form errors, failed, too many       | `coral-deep` on `coral-tint`                                                       | 6.05:1               |
| Form sent message                   | `teal-deep` on `teal-tint`                                                         | 6.82:1               |
| Contact band text                   | cream / `on-ink` `#DCE5E1` on ink                                                  | 12.67 / 10.30:1      |
| Focus ring on the ink band          | `coral-light` `#F3947D` on ink                                                     | 5.89:1               |
| Primary button                      | cream on ink                                                                       | 12.67:1              |

Disabled controls use 50% opacity and are exempt (WCAG 1.4.3).

## Left to the builder

- Exact Tailwind class names; new tokens are added under new names, existing ones never change.
  The dark-option tokens added for option B that nothing uses any more are removed.
- How the font step is written, within the rules under Fonts; Jest and Playwright must not need
  the network.
- Spacing details matched to the mockup screenshots at 390 px and 1280 px.

## Tests

- Keep every existing test passing except where this spec changes copy; that is how "nothing
  removed" is proven.
- New or adjusted regression tests:
  - the outing card renders three list items with exactly the rows above, each with a "Shared by"
    line and an age; only Ellie has "Out of date · 40 min ago";
  - the card is found by role and accessible name; the photograph has `alt=""` and is not exposed;
  - the footer credit renders with both links on `/` only; Privacy and Terms keep the default
    footer with the tagline and their titles;
  - `/` theme colour is `#FBFAF6`; the root layout metadata is unchanged;
  - no element under the homepage has uppercase text with letter spacing; headings have no full
    stop; Sentient text never has a computed weight above 400; no `font-bold` anywhere on `/`;
  - the font step, with the network stubbed: a good download writes exactly the two pinned files;
    a failed download or a checksum mismatch writes nothing and exits 0 outside production and
    non-zero when `VERCEL_ENV=production`; `public/fonts/sentient/` is git-ignored;
  - the contact form's error, "too many" and sent states pass axe;
  - full axe scan of `/` at 390 px and 1280 px at 0 violations; no horizontal scroll at 320 px;
    focus visible on the light page and on the ink band; transitions off under reduced motion.
- After-screenshots at 1280 px and 390 px go to the founder next to mockup A.
