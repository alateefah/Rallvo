# Rallvo design system

The rules every Rallvo screen follows. **Read this before any UI change.** If a change needs something
this file doesn't cover, make a mockup and get the founder's approval first. Never deviate silently.

Tokens live in `apps/web/tailwind.config.ts`. This file explains how to use them.

## 1. The pipeline for any UI change

1. **Mockup first.** One row per screen: the real "before" screenshot first (if the screen exists),
   with the "after" options beside it.
2. **Founder approves the UI.** Nothing is built from an unapproved mockup.
3. **Spec, then implementation plan**, each through `multi-llm-review`.
4. **Build**, following this file. After-screenshots go back to the founder for review.
5. **UI-only changes change how things look, never what a screen does or shows.** No information,
   field, button or behaviour is removed in a restyle.
6. Each approved screen is added to §9 with a link to its mockup.

## 2. Product principles that shape the UI

- Rallvo is **coordination, not monitoring or emergency response.** No screen claims a child is safe,
  supervised, tracked or found.
- Everything about a child is **participant-reported.** Always show who reported it and when.
- **Never present old information as current.** Every report shows its age, and anything older than
  the stale threshold (15 minutes in the demo) is marked "Out of date".
- **Never show a non-answer as a "no".** "Awaiting response" is its own state.
- Mobile-first web/PWA. Every screen is designed at **390 px wide** first. On desktop it is the same
  content, centred, with a maximum width of about 640 px for app screens.

## 3. Colour

Every text/background pair must pass **WCAG AA, 4.5:1** (3:1 only for text 24 px or larger, or 18.66 px
bold). New pairs are checked before they ship. The browser contrast scan in the review must find 0
failures.

| Token                              | Hex                               | Use                                                                                            |
| ---------------------------------- | --------------------------------- | ---------------------------------------------------------------------------------------------- |
| `ink`                              | `#17352F`                         | Body text, dark surfaces, primary dark buttons                                                 |
| `cream`                            | `#FBFAF6`                         | Page background                                                                                |
| `sand`                             | `#F1E8D5`                         | Soft panels, avatar circles                                                                    |
| `slate`                            | `#3F524D`                         | Secondary text on light backgrounds                                                            |
| `coral`                            | `#EF7658`                         | **Decoration only**: dots, fills behind ink text. Never white or coral text on it at body size |
| `coral-ink`                        | `#C33613`                         | Primary action buttons (white text), eyebrow labels on light backgrounds                       |
| `coral-deep`                       | `#A12E10`                         | Text on sand and coral tints; errors                                                           |
| `coral-light`                      | `#F3947D`                         | Coral text on ink                                                                              |
| `coral-tint`                       | `#FBE7E1`                         | "Last reported sighting" badge, error backgrounds                                              |
| `teal` / `teal-deep` / `teal-tint` | `#2D7869` / `#1F5A4E` / `#E3F0EC` | Confirmed / success states                                                                     |
| `stale` (+ `border`, `tint`, `bg`) | `#6B4700` …                       | **Out-of-date reports only** (see §5)                                                          |
| `mist`                             | `#E6E8E6`                         | Neutral badges ("Whereabouts unknown", "Not paid")                                             |
| `line`                             | `#857F70`                         | Borders of inputs, selects and other controls. 3.99:1 on white, 3.82:1 on cream (WCAG 1.4.11)  |
| `line-soft`                        | `#E4E1D8`                         | Decorative only: dividers, card and header borders. Never the only edge of a control           |

Ink opacity on light backgrounds is **at least `ink/75`**. White on ink is **at least `white/70`**.
Lower values fail contrast.

### 3.1 Day sheet surfaces (homepage)

The homepage uses the **Day sheet** direction (approved 2026-12-24, see §9): an ink page with cream
text, and one cream band for pricing. App screens stay light.

| Token         | Hex       | Use                                                        | Contrast                           |
| ------------- | --------- | ---------------------------------------------------------- | ---------------------------------- |
| `ink`         | `#17352F` | Page ground                                                |                                    |
| `ink-2`       | `#122B26` | A darker band (the audience section), form fields          |                                    |
| `ink-3`       | `#1E423B` | Hover step on quiet buttons; form message boxes            |                                    |
| `ink-rule`    | `#2C4D46` | Hairlines between rows. Decorative only                    |                                    |
| `cream`       | `#FBFAF6` | Headings and strong text on ink                            | 12.67:1 on `ink`                   |
| `mint-ink`    | `#D6E2DD` | Body text on ink                                           | 9.95:1 on `ink`                    |
| `sage`        | `#9FB5AE` | Secondary text and control borders on ink                  | 6.11:1 on `ink`                    |
| `coral`       | `#EF7658` | Primary button fill (ink text), links' underline, one rule | 4.67:1 with `ink`                  |
| `coral-light` | `#F3947D` | Focus ring and error text on ink                           | 5.89:1 on `ink`, 4.92:1 on `ink-3` |
| `stale` dark  | `#F8E6BF` | "Out of date" text on ink, dashed border `#C9A04A`         | 10.75:1 on `ink`                   |

On the cream band (`sand` ground): text is `ink`, the price is `coral-deep` (5.92:1), and the
button is ink-filled with cream text. Coral stays decoration-only on light grounds (§3 above).

## 4. Type, spacing, shape

- **Fonts** (homepage now; other screens move over as their mockups are approved, and keep Arial
  until then):
  - **Prata 400** for headings, children's names and large figures. It has one weight: hierarchy
    comes from size and colour, never from bold.
  - **Manrope** for everything else: 400 body, 500 labels and emphasis, 700 on buttons only.
  - **IBM Plex Mono 400** only for report ages and times ("2 min ago", "Out of date"). This is the
    product's signature detail: every report age uses it.
  - Loaded with `next/font/google`, self-hosted at build time.
- **Sizes:**
  - page title 26–30 px (48–92 px fluid for the homepage headline);
  - section title 32–56 px fluid on the homepage, 16–22 px in the app;
  - body 16–17 px, line height 1.6;
  - small text 13–14 px, never below 12 px.
- **Labels:** sentence case, untracked, a step smaller than body, in `sage` on ink or `slate` on
  light. **No eyebrows** (small uppercase labels above headings) and no letter-spaced capitals.
- **Headings** end without a full stop.
- **Touch targets:** at least 44 px tall. Primary buttons are 48 px with a **4 px radius**.
- **Radius:** buttons and badges-with-text 4 px, inputs 0–4 px, cards and panels 0–4 px. Only status
  dots and avatars are fully round. Sections are separated by 1 px rules, not floating cards.
- **Shadows:** none on ink surfaces. Depth comes from the ink steps above.
- **Spacing:** a 4 px base. Screen padding is 20–24 px on phones.
- **Forms:** every input has a visible `<label>`. Errors are shown inline in `coral-deep` on
  `coral-tint`, with `role="alert"`, and say what to do next. On ink (homepage) errors are
  `coral-light` text on `ink-3` with a 1 px `coral-light` border; fields are `ink-2` with a `sage`
  border; the focus ring is 2 px `coral-light`.
- **Scope:** the font, label and radius rules above apply to the homepage now. Other screens keep
  their current look (Arial, the `.eyebrow` class) until their own mockups are approved.

## 5. Status language and badges

Each state has one label and one colour, everywhere. Colours that must be told apart also differ in
lightness, and the stale state adds an icon and a dashed border, so nothing relies on colour alone.

| State                     | Label                                   | Style                                              |
| ------------------------- | --------------------------------------- | -------------------------------------------------- |
| With an adult (recent)    | "With <adult>" / "With you and <adult>" | `teal-tint` / `teal-deep`                          |
| Current sighting          | "<adult> can see her/him"               | `coral-tint` / `coral-deep`                        |
| Out of date (≥ threshold) | "Out of date · <age>" + clock icon      | `stale-tint` / `stale`, dashed `stale-border` card |
| No report                 | "No update yet"                         | `mist` / `slate`                                   |
| Hasn't answered a request | "No reply yet" (never shown as a no)    | `mist` / `slate`, italic                           |
| Outing not paid           | "Not paid"                              | `mist` / `slate`                                   |
| Outing paid               | "Paid · starts in …"                    | `teal-tint` / `teal-deep`                          |
| Checkout open             | "Checkout open"                         | `coral-tint` / `coral-deep`                        |
| Outing paid, under way    | "Paid · under way"                      | `teal-tint` / `teal-deep`                          |
| Outing paid, ended        | "Paid · ended"                          | `teal-tint` / `teal-deep`                          |
| Payment held for checking | "Payment under review"                  | `coral-tint` / `coral-deep`                        |
| Payment attempt failed    | "Payment didn't go through"             | `coral-deep` text in the payment history           |

Unpaid draft outings can be deleted with a quiet "Delete draft" action on the outing page (after an inline
confirm step). Paid outings, and ones with an open checkout or a payment under review, cannot.

These labels use the FR-202 wording ("With me now", "I can see them", "Saw them earlier", "No longer
with me"), adopted by the `/demo` scenarios on 2026-12-23. Only a recent "With me now" makes a card
"With …"; "I can see them" is a sighting, and an earlier sighting never makes an out-of-date card current.

## 6. Copy

- Plain, calm, short. Address the reader as "you".
- No safety promises: never "safe", "tracked", "guaranteed" or "found".
- Say what happened and what to do next ("You weren't charged. You can pay whenever you're ready.").
- Money is always shown as `C$14.99`, from the shared catalog (`GROUP_PASS`), never typed by hand.
- Disclaimers stay where they are: the demo banner and the FAQ.

## 7. Environment indicators

- **No in-app test-mode banner** (founder decision 2026-12-23). Stripe Checkout shows its own test-mode
  badge and test cards; Rallvo's screens look the same in test and live.
- **Non-production sites** are never indexed (see `docs/deployment.md`). The protection is the
  noindex headers, not anything on screen.

## 8. Accessibility

- Real `<button>`, `<a href>`, `<input>` + `<label>`. No clickable `div`s.
- A visible focus ring on everything focusable. Keyboard order follows the visual order.
- Icon-only controls have an `aria-label`. Decorative SVGs are `aria-hidden`.
- Status messages use `role="status"`; errors use `role="alert"`.
- Animations stop under `prefers-reduced-motion`.

## 9. Approved screens

| Screen                                                                                              | Status                     | Mockup                                            |
| --------------------------------------------------------------------------------------------------- | -------------------------- | ------------------------------------------------- |
| Demo status cards (Option B: time + "Out of date")                                                  | Approved 2026-12-21, built | https://claude.ai/artifact/T2Cwwi5jj6hnDcoN3zLaoc |
| Colour contrast (coral ink)                                                                         | Approved 2026-12-21, built | same                                              |
| Homepage pricing section                                                                            | Approved 2026-12-21, built | same                                              |
| Phase 1: sign in, check email, verify, my outings, create/edit outing, outing page, checkout result | Approved 2026-12-22        | https://claude.ai/artifact/9UtkNkQF471xNGUCVjVuup |
| Landing page cleanup: homepage, contact form, Privacy and Terms                                     | Approved 2026-12-23, built | https://claude.ai/artifact/RVNKJqi8XU8j5mh3EJkfDe |
| Homepage redesign: Day sheet direction (Hallmark), type, labels and radius rules                    | Approved 2026-12-24        | https://claude.ai/artifact/KQkJhDhesBGn88hQF1ccct |
