# Homepage redesign: Day sheet

> **Superseded 2026-12-24** by `2026-12-24-homepage-gallery-design.md`. The founder's choice was the light option A (Gallery); this dark option B was built by mistake.

Approved direction: 2026-12-24. Mockups: https://claude.ai/artifact/KQkJhDhesBGn88hQF1ccct (option B).
Built with the Hallmark design skill (its Hedgerow theme, recoloured to the Rallvo palette).
Design rules: `docs/DESIGN.md` §3.1 and §4. This spec is the source of truth wherever the mockup and
this text differ; the mockup shows the look, this file fixes the words.

## Why

The founder finds the current homepage bare and AI-looking. The unslop audit (2026-12-24) found:

- the system font (Arial) everywhere;
- hierarchy carried by bold alone (118 bold uses);
- uppercase letter-spaced eyebrows above every heading;
- everything fully rounded, with soft shadows;
- a graph-paper hero background and decorative circles;
- equal template card rows;
- a generic headline ("Better experiences, together.").

The goal is a homepage that looks designed and specific to Rallvo. Success is the founder's sign-off
on after-screenshots that match the approved mockup, plus the objective checks under Tests.

## Goals

- Restyle the homepage (`/`) to the Day sheet mockup at 1280 px and 390 px.
- Use the new fonts (Prata, Manrope, IBM Plex Mono) on the homepage only.
- Make the hero's signature a large day sheet of the fictional outing (below).

### The hero day sheet

A heading line, three rows, then a note. Every row says who has the child, where, **who shared it**
and **how long ago**, per DESIGN.md §2.

- Heading line: **"Palm Cove, Saturday"** on the left, **"5 adults in this outing"** on the right.
- Rows, in this order:

| Child (Prata) | Status line                               | Shared line              | Age tag                                 |
| ------------- | ----------------------------------------- | ------------------------ | --------------------------------------- |
| Mia           | "With you, at the pool deck"              | "Shared by you"          | "2 min ago"                             |
| Theo          | "With Aunt Maya, at the snack bar"        | "Shared by Aunt Maya"    | "6 min ago"                             |
| Ellie         | "Was with Uncle Daniel, at the wave pool" | "Shared by Uncle Daniel" | clock icon + "Out of date · 40 min ago" |

- The Ellie row is the stale state (DESIGN.md §5): the child's name in `sage`, the age tag in dashed
  `stale` style with the clock icon. "Was with" makes clear it is an old report, never a current one.
- Note under the rows: **"A fictional outing. Every line is what an adult shared, with its age."**
- **Desktop:** one line per row: name | status line with the shared line under it in `sage` | age tag
  right-aligned.
- **Phone (390 px):** name on the first line with the age tag on the right; the status line and the
  shared line stacked under the name.
- **Accessible:** the day sheet is real content, not `aria-hidden` (the current hero card is). It is
  a list (`<ul>`/`<li>`) inside a region labelled "Example outing (fictional)". The clock icon is
  `aria-hidden`; "Out of date" is in the text.

## Non-goals

- The app screens, `/demo`, Privacy and Terms are not restyled. They keep Arial and their current
  look until their own mockups are approved.
- No new sections, features, claims or numbers.
- No photographs.

## Anti-goals

These would make it a failure even if it ships:

- Any section, sentence, link, form field or behaviour from the current homepage removed or changed
  in meaning. DESIGN.md §1.5 applies: this is UI only, except the copy changes listed below.
- Copy that uses safe, tracked, guaranteed, found or monitor, or suggests Rallvo watches or locates a
  child. The FAQ question "Does Rallvo track children?" stays as it is: it is the question people ask,
  and the answer is no.
- Any change to Privacy, Terms, `/demo` or the app screens, including their titles.
- Contrast below WCAG AA anywhere. The axe scan in e2e must stay at 0 violations.

## Copy changes

Everything not in this table stays word for word.

| Where          | Now                                                                                                                                                                                                             | New                                                                                                                                                                                                          |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Hero eyebrow   | "Stay close. Stay in the moment."                                                                                                                                                                               | removed                                                                                                                                                                                                      |
| Hero headline  | "Better experiences, together."                                                                                                                                                                                 | "Who has the kids, and since when"                                                                                                                                                                           |
| Hero paragraph | "Rallvo helps travelling families know who is with a child and what has been shared, without giving children another device. Built for families on a trip, and for the resorts and attractions that host them." | "Adults on your trip share who has each child, and when, without giving children another device." then, on its own line, "Built for families on a trip, and for the resorts and attractions that host them." |
| Hero card      | one card (Ellie with Aunt Maya)                                                                                                                                                                                 | the day sheet above                                                                                                                                                                                          |
| Headings       | trailing full stops                                                                                                                                                                                             | no full stop                                                                                                                                                                                                 |
| Button arrows  | "Explore the demo →", "Talk to us about a pilot →"                                                                                                                                                              | the same words, no arrow                                                                                                                                                                                     |
| Footer tagline | "Better experiences, together." (homepage only)                                                                                                                                                                 | removed on the homepage; Privacy and Terms keep it                                                                                                                                                           |

### Section labels (eyebrows)

| Section  | Now: eyebrow + heading                                                         | New                                                                                                      |
| -------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Families | "For families" + "Everyone on the trip knows who has the kids."                | heading "For families"; "Everyone on the trip knows who has the kids" as the lead line                   |
| Resorts  | "For resorts & attractions" + "A calmer day for families, and for your staff." | heading "For resorts & attractions"; "A calmer day for families, and for your staff" as the lead line    |
| How      | "How it works" + "“Wait, who has Mia?” Now you can just check."                | heading only: "“Wait, who has Mia?” Now you can just check". The nav link "How it works" and `#how` stay |
| Pricing  | "Pricing" + "Rallvo Group Pass"                                                | heading only: "Rallvo Group Pass". The nav link "Pricing" and `#pricing` stay                            |
| Contact  | "For resorts & attractions" + "Bring Rallvo to your guests."                   | heading only: "Bring Rallvo to your guests"                                                              |

### Homepage metadata

The root layout's metadata stays as it is, so Privacy and Terms keep their titles. `app/page.tsx`
exports its own:

- `title`: **"Rallvo: who has the kids, and since when"** (absolute, not using the layout template);
- `description`, Open Graph and Twitter description: **"Families on a trip share which adult has
  each child, and when. Built for travelling families and the resorts that host them."**;
- Open Graph and Twitter title: the same as `title`;
- `viewport.themeColor`: **`#17352F`** (ink), so the phone's browser bar matches the page.

## Approaches considered

- **A · Gallery** (Atelier theme): light cream, Sentient serif, a framed resort photo behind the
  outing card. It's calm, but needs a real resort photo to work and stays closer to the current look.
- **B · Day sheet** (Hedgerow theme): an ink-green page, a high-contrast serif, the product itself
  as the picture. Chosen by the founder: the most distinctive, and it needs no photography.
- Also compared, not chosen: an unslop polish of today's layout, a hairline version with line
  figures, an Astryx component version, and a mix of A and B.

## Decided

- **Sections and order are unchanged:** nav, hero, audience split, how it works, pricing, contact,
  questions, footer.
- **Ground:**
  - the whole homepage is `ink`;
  - the audience section sits on a darker `ink-2` band;
  - pricing is the one cream (`sand`) band.
- **Audience section:** two equal columns of ruled lists, no cards, no check icons.
- **How it works:** three ruled rows: the problem in Prata on the left, the answer on the right.
  No cards, no numbers.
- **Pricing:**
  - heading "Rallvo Group Pass";
  - a ruled row of figures: the price large in `coral-deep` with "+ applicable taxes" and
    "One time, per group" under it, then "Who pays: 1 adult", "Guests: No cost",
    "Outing: Up to 7 days";
  - then the existing sentence, unchanged: "One adult pays; everyone they invite joins at no cost.
    One outing of up to 7 days. No subscription.";
  - then "Available when sign-up opens." and the button "Explore the demo";
  - the price and the day count still come from `GROUP_PASS`.
- **Contact:** the existing form (fields, validation, honeypot, states, 429 message and API),
  restyled to square dark fields. Each state uses the pairs in the contrast table below.
- **Buttons:**
  - primary is coral with ink text, 4 px radius, 48 px tall;
  - the secondary is outlined in `sage` with cream text;
  - on the cream band the primary is ink-filled with cream text.
- **Header and footer:** `SiteNav` and `SiteFooter` get a `tone` prop, `"dark"` or `"default"`.
  - `"default"` renders exactly what renders today (cream header, dark footer with the tagline);
    Privacy and Terms use it and must not change by a pixel.
  - `"dark"` is the homepage's: ink header with a hairline under it, ink footer without the tagline.
- **Shared styles:** `.eyebrow` in `globals.css` stays for the screens that use it (sign-in, demo,
  outing form, legal pages). The homepage simply stops using it.
- **Fonts:**
  - loaded with `next/font/google` in `app/page.tsx`, with `display: 'swap'`, Latin subset,
    `adjustFontFallback` on, and fallbacks Georgia (Prata), system-ui (Manrope), ui-monospace (Plex
    Mono);
  - their CSS variables are set on the homepage's outermost wrapper element (not `<body>`), and
    exposed to Tailwind as `font-home-display`, `font-home-sans` and `font-home-mono`;
  - Prata has one weight: no `font-bold`, `font-semibold` or `<strong>` on Prata text;
  - Arial stays the default everywhere else.
- **Motion:** hover and focus change colour only (`transition-colors`, 150–220 ms). The primary
  button has a 0.98 press scale on `:active`. Under `prefers-reduced-motion` all transitions and the
  press scale are off. Nothing depends on hover to be understood.

### Contrast on the homepage

All pairs below are measured; every one passes WCAG AA (4.5:1 text, 3:1 control edges).

| Use                                     | Text / edge on ground                                                    | Ratio          |
| --------------------------------------- | ------------------------------------------------------------------------ | -------------- |
| Headings, strong text                   | `cream` on `ink`                                                         | 12.67:1        |
| Body text                               | `mint-ink` on `ink`                                                      | 9.95:1         |
| Secondary text, shared lines, labels    | `sage` on `ink`                                                          | 6.11:1         |
| Field text / placeholder                | `cream` / `sage` on `ink-2`                                              | 14.37 / 6.93:1 |
| Field border (control edge)             | `sage` on `ink-2`                                                        | 6.93:1         |
| Primary button                          | `ink` on `coral`                                                         | 4.67:1         |
| Link text on ink (underline in `coral`) | `cream` on `ink`                                                         | 12.67:1        |
| Focus ring                              | 2 px `coral-light` on `ink` / `ink-2`                                    | 5.89 / 6.68:1  |
| Out of date tag                         | `stale` dark `#F8E6BF` on `ink`                                          | 10.75:1        |
| Form error and "too many" message       | `coral-light` text on `ink-3`, 1 px `coral-light` border, `role="alert"` | 4.92:1         |
| Form sent message                       | `cream` on `ink-3`, `role="status"`                                      | 10.60:1        |
| Price on cream band                     | `coral-deep` on `sand`                                                   | 5.92:1         |
| Body on cream band                      | `ink` / `slate` on `sand`                                                | 10.87 / 6.83:1 |
| Ink button on cream band                | `cream` on `ink`                                                         | 12.67:1        |

Disabled controls use 50% opacity and are exempt (WCAG 1.4.3), and they still say why in text.

## Left to the builder

- Exact Tailwind class names, and adding the DESIGN.md §3.1 tokens to `tailwind.config.ts` as new
  names, never by changing existing tokens, so other screens don't move.
- How `tone` is threaded through `SiteNav` and `SiteFooter`.
- Spacing details matched to the 390 px and 1280 px mockup screenshots.

## Tests

- Update the existing component and e2e tests only where this spec changes copy. Every other
  assertion keeps passing unchanged; this is how "nothing removed" is proven.
- New regression tests:
  - the day sheet renders three list items with exactly the rows in the table, each with a
    "Shared by" line and an age, and the Ellie row has "Out of date · 40 min ago";
  - the day sheet is exposed to assistive technology (found by role and accessible name, not hidden);
  - on `/` only, no element has computed `text-transform: uppercase` with `letter-spacing` above 0;
  - headings on `/` don't end with a full stop;
  - `/` has the new title, description and theme colour; `/privacy` and `/terms` keep the root
    layout's title;
  - Privacy and Terms render the `"default"` header and footer, tagline included;
  - the contact form's error, "too many" and sent states render with their roles and pass axe on
    the dark surface;
  - Prata text never has a computed font-weight above 400.
- The e2e axe scan of `/` at 390 px and 1280 px stays at 0 violations.
- After-screenshots at 1280 px and 390 px go back to the founder next to the mockup.
