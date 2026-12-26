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
  the stale threshold (15 minutes in the demo) is shown in the past tense with its time, in a neutral
  tone and with no label ("Sam was with them · 40 min ago").
- **Never show a non-answer as a "no".** "Awaiting response" is its own state.
- Mobile-first web/PWA. Every screen is designed at **390 px wide** first. On desktop it is the same
  content, centred, with a maximum width of about 640 px for app screens. `/demo` is a two-column
  marketing page, so the 640 px width does not apply to it.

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
| `stale` (+ `border`, `tint`, `bg`) | `#6B4700` …                       | Not used for report ages any more (the past state is neutral, see §5)                          |
| `mist`                             | `#E6E8E6`                         | Neutral badges ("Whereabouts unknown", "Not paid")                                             |
| `line`                             | `#857F70`                         | Borders of inputs, selects and other controls. 3.99:1 on white, 3.82:1 on cream (WCAG 1.4.11)  |
| `line-soft`                        | `#E4E1D8`                         | Decorative only: dividers, card and header borders. Never the only edge of a control           |

Ink opacity on light backgrounds is **at least `ink/75`**. White on ink is **at least `white/70`**.
Lower values fail contrast.

### 3.1 Gallery surfaces (homepage, `/demo` and organizer screens)

The homepage and `/demo` use the **Gallery** direction (approved 2026-12-24, see §9): a light cream page with
hairline rules, the outing card on a matted resort photograph, one `sand` panel and one ink band
(contact). On `/demo` the one shadowed card is the Children/People card and the one ink band is
the Activity panel. Organizer screens use Gallery too, with one shadowed card per screen (the matted card, see §9).
The shared header is sticky (it stays at the top while scrolling, and in-page links land below it), and the
footer on `/sign-in` and `/demo` carries no photograph credit.

| Token         | Hex       | Use                                                      | Contrast                                           |
| ------------- | --------- | -------------------------------------------------------- | -------------------------------------------------- |
| `cream`       | `#FBFAF6` | Page ground                                              |                                                    |
| `card`        | `#FFFEFB` | The photo mat, the outing card, the contact form card    |                                                    |
| `rule`        | `#DCD5C5` | Hairlines between rows and sections. Decorative only     |                                                    |
| `ink`         | `#17352F` | Headings, strong text, primary button fill, the ink band | 12.67:1 on `cream`                                 |
| `ink-soft`    | `#2F4943` | Body text                                                | 9.33:1 on `cream`, 8.00:1 on `sand`                |
| `muted`       | `#5B6B66` | Labels, captions, secondary text                         | 5.38:1 on `cream`, 4.61:1 on `sand`                |
| `on-ink`      | `#DCE5E1` | Body text on the ink band                                | 10.30:1 on `ink`                                   |
| `on-ink-soft` | `#B9C8C2` | Secondary text on the ink band (`/demo` Activity panel)  | 7.63:1 on `ink`                                    |
| `coral-ink`   | `#C33613` | Link underlines and the focus ring on light grounds      | 5.21:1 on `cream`; not for text on `sand` (4.47:1) |
| `coral-light` | `#F3947D` | Link underline and focus ring on the ink band            | 5.89:1 on `ink`                                    |

Age tags use `teal-deep` on `teal-tint` (6.82:1), never `teal` (4.48:1). The past-tense row uses the
neutral style (`mist` / `slate`), with no warning colour. One soft card shadow is allowed on
the photo mat, the outing card, the contact form card, on `/demo` the Children/People card and, on each
organizer screen, its one matted card (§9), nowhere else.

## 4. Type, spacing, shape

- **Fonts** (every current screen uses Gallery: homepage, `/demo` and the organizer screens):
  - **Sentient Light (300)** for headings, children's names, the price and figures; Regular (400)
    only where a size needs it. Never bold: hierarchy comes from size and colour.
  - **Hanken Grotesk** for everything else: 400 body, 500 labels, emphasis and buttons. No 700.
  - **IBM Plex Mono 400** only for report ages and times ("2 min ago", "40 min ago"). This is the
    product's signature detail: every report age uses it. On `/demo` it also sets the story clock
    and the step counter ("Step 4 of 12"), which are times and positions in the story.
  - Hanken Grotesk and Plex Mono load with `next/font/google`. Sentient (Fontshare, ITF Free Font
    License) is downloaded at build time (an uncached step, checksums pinned) into a git-ignored
    folder and loaded with a CSS `@font-face`; its files are never committed (the licence forbids
    publishing them) and never modified. A failed download fails production builds; elsewhere the
    build continues and headings fall back to Georgia.
- **Sizes:**
  - page title 26–30 px (48–92 px fluid for the homepage headline, 32–48 px fluid on `/demo`);
  - section title 32–56 px fluid on the homepage, 16–22 px in the app;
  - body 16–17 px, line height 1.6;
  - small text 13–14 px, never below 12 px.
- **Labels:** sentence case, untracked, a step smaller than body, in `muted` on the homepage or
  `slate` in the app. **No eyebrows** (small uppercase labels above headings) and no letter-spaced capitals.
- **Headings** end without a full stop.
- **Touch targets:** at least 44 px tall. Primary buttons are 48 px with a **4 px radius**.
- **Radius:** buttons and badges-with-text 4 px, inputs 0–4 px, cards and panels 0–4 px. Only status
  dots and avatars are fully round. Sections are separated by 1 px rules, not floating cards.
- **Shadows:** on the homepage only the one soft card shadow, on `/demo` only the Children/People card, and on
  each organizer screen one matted card (§3.1); no other shadows.
- **Spacing:** a 4 px base. Screen padding is 20–24 px on phones.
- **Forms:** every input has a visible `<label>`. Errors are shown inline in `coral-deep` on
  `coral-tint`, with `role="alert"`, and say what to do next. On the homepage the form sits in a
  white card on the ink band: underline-only fields (1 px `line` bottom border), the same light
  error styles (sent: `teal-deep` on `teal-tint`), 4 px radius, and a 2 px `coral-ink` focus ring.
- **Scope:** the font, label and radius rules above apply to every current screen (homepage, `/demo` and the
  organizer screens). The homepage, `/demo` and organizer screens keep neither Arial nor the `.eyebrow` class (Privacy and Terms still use `.eyebrow` through `legal-page.tsx`).

## 5. Status language and badges

Each state has one label and one colour, everywhere. Colours that must be told apart also differ in
lightness, so nothing relies on colour alone. The past state is deliberately quiet: an old update is
simply old, and it never reads as a warning.

| State                     | Label                                   | Style                                     |
| ------------------------- | --------------------------------------- | ----------------------------------------- |
| With an adult (recent)    | "With <adult>" / "With you and <adult>" | `teal-tint` / `teal-deep`                 |
| Current sighting          | "<adult> can see her/him"               | `coral-tint` / `coral-deep`               |
| Past (≥ threshold)        | "Sam was with them · <age> ago"         | neutral tone, no label, no warning colour |
| No report                 | "No update yet"                         | `mist` / `slate`                          |
| Hasn't answered a request | "No reply yet" (never shown as a no)    | `mist` / `slate`, italic                  |
| Outing not paid           | "Not paid"                              | `mist` / `slate`                          |
| Outing paid               | "Paid · starts in …"                    | `teal-tint` / `teal-deep`                 |
| Checkout open             | "Checkout open"                         | `coral-tint` / `coral-deep`               |
| Outing paid, under way    | "Paid · under way"                      | `teal-tint` / `teal-deep`                 |
| Outing paid, ended        | "Paid · ended"                          | `teal-tint` / `teal-deep`                 |
| Payment held for checking | "Payment under review"                  | `coral-tint` / `coral-deep`               |
| Payment attempt failed    | "Payment didn't go through"             | `coral-deep` text in the payment history  |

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

| Screen                                                                                                                 | Status                                   | Mockup                                                               |
| ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | -------------------------------------------------------------------- |
| Demo status cards (Option B: time, now in the past tense)                                                              | Approved 2026-12-21, built               | https://claude.ai/artifact/T2Cwwi5jj6hnDcoN3zLaoc                    |
| Colour contrast (coral ink)                                                                                            | Approved 2026-12-21, built               | same                                                                 |
| Homepage pricing section                                                                                               | Approved 2026-12-21, built               | same                                                                 |
| Phase 1: sign in, check email, verify, my outings, create/edit outing, outing page, checkout result                    | Approved 2026-12-22                      | https://claude.ai/artifact/9UtkNkQF471xNGUCVjVuup                    |
| Landing page cleanup: homepage, contact form, Privacy and Terms                                                        | Approved 2026-12-23, built               | https://claude.ai/artifact/RVNKJqi8XU8j5mh3EJkfDe                    |
| Homepage redesign: Gallery direction (Hallmark, option A), type, labels and radius rules                               | Approved 2026-12-24                      | https://claude.ai/artifact/KQkJhDhesBGn88hQF1ccct                    |
| Demo page: Ink log (Hallmark, option B)                                                                                | Approved 2026-12-24                      | https://claude.ai/artifact/XvPTDWnz1qhU7qjp4MhA8D                    |
| Organizer screens: Matted card (Hallmark, option B) and the When field                                                 | Approved 2026-12-24                      | https://claude.ai/artifact/DgZj2FqE6bS3QicMpFwtAC                    |
| Phase 2a: Group section, invite, requests, adults, children, guest join and group pages                                | Built 2026-12-25, founder review pending | after-screenshots in the PR                                          |
| Phase 2b: Notifications card (set up, test, Ready / Not confirmed / Unavailable) and organizer readiness counts        | Built 2026-12-25, founder review pending | after-screenshots in the PR                                          |
| Phase 3: Right now dashboard, reports, questions                                                                       | Built 2026-12-25, founder review pending | after-screenshots in the PR                                          |
| Phase 4: urgent alerts and the waiting list                                                                            | Built 2026-12-26, founder review pending | after-screenshots in the PR                                          |
| Phase 5: outing closure, report and cleanup (End outing now, report page, calmer past-tense status wording)            | Built 2026-12-26, founder review pending | after-screenshots in the PR                                          |
| Outing page layout (option B): child pills, rows that open in place, folds for Notifications, Group and Outing details | Approved 2026-12-26                      | https://claude.ai/artifact/HcEdq6mPvuLeTCWz6582JT (private artifact) |
| Group updates and activity: Now / Activity tabs, update card, people cards (Option B)                                  | Approved 2026-12-26                      | https://claude.ai/artifact/T5a7xpLwFwCFptfD874C7y                    |

Merge gate for Phase 2b: before it merges to `staging`, the founder generates the VAPID key pair, fills the `rallvo/staging/VAPID_PRIVATE_KEY` secret, sets `vapid_public_key` and `vapid_subject` in `private.auto.tfvars` and applies Terraform. Otherwise the staging API fails at start-up.
