# Landing page cleanup: spec

**Status:** revised after multi-llm-review (Claude + Codex; Gemini unavailable), founder chose "fix
all" on 2026-12-23. **Mockup (approved by the founder 2026-12-23, version 3):**
https://claude.ai/artifact/RVNKJqi8XU8j5mh3EJkfDe. Section 9 holds the approved copy verbatim; it
is the source of truth for text.

## 1. Why

The homepage has no broken links, but every call to action is an email link. On a computer with no
mail app, clicking one does nothing. The page is also long and generic, and it does not tell a
family or a resort what Rallvo does for them. Families are not "early access": the organizer app is
weeks away. Only resorts and attractions are being recruited, as pilot partners.

## 2. Goals, non-goals, anti-goals

**Goals**

- Families and resorts each see straight away what is in it for them, side by side.
- Every call to action leads somewhere that works: the demo, the resort form, or a page.
- One contact form, for resorts and attractions, handled by Rallvo's own API. Visitors' details stay
  in Rallvo's database and inbox; no third-party form service.
- Privacy and Terms pages exist before any visitor's details are collected.
- Fewer sections: the four removed sections in §3 are gone.

**Non-goals**

- New colours, fonts or visual style (parked; see the roadmap). Tokens stay as in `docs/DESIGN.md`.
- A family sign-up flow. Family buttons go to `/demo` until the organizer app opens.
- An admin screen for enquiries.

**Anti-goals**

- No promise about children's safety, supervision or response times. DESIGN.md §6 copy rules apply.
- No dead ends: no link to a page, form or address that does not work where it runs.
- No personal data in logs, Sentry, analytics or URLs.
- Nothing on the Privacy page that is not true on the day it is published.

## 3. Release and branch

- **Release gate (founder, 2026-12-23):** the new landing page goes to production **only when the
  API is live in production**, so the resort form works from day one. Until then production keeps
  today's page.
- **Branch:** `feature/landing-cleanup`, created from `feature/phase-1-organizer-payment` after
  Phase 1's API work it depends on is committed (Task 4: Origin check, throttling, `normalizeEmail`;
  Task 3: email provider). Its PR targets `staging` after the Phase 1 PR merges. The legal-values
  test (§6) lives only on this branch, so it never blocks Phase 1.
- Removed sections: "The coordination gap", the "See the group view in action" demo panel, the coral
  early-access band, and the dark partner card in Pricing. `/demo` is unchanged.

## 4. Page structure (`apps/web/app/page.tsx`)

In order; copy per §9.

1. **Nav:** brand → `/`; anchors `#how`, `#families`, `#partners`, `#pricing`; button "Try the demo"
   → `/demo`.
2. **Hero:** existing eyebrow, headline and lead plus the added sentence; buttons "Explore the demo"
   → `/demo` and "Resorts: talk to us" → `#contact`. The demo-outing card stays.
3. **Audience split:** `#families` (sand) left, `#partners` (ink) right; stacked on phones, families
   first. Each card: eyebrow, heading, ✓ points, one button. The price line in the families card is
   built from `formatCad(GROUP_PASS.amountMinor)` and `GROUP_PASS.maxDurationDays`.
4. **How it works** (`#how`): eyebrow, heading, three moment cards: a pain line (large, bold), a
   rule, a teal lead-in, one sentence.
5. **Pricing** (`#pricing`): one compact card: `GROUP_PASS` name and price, "one time · per group",
   the sentence, the availability line, and the button "Explore the demo" → `/demo`. No "Early
   access" badge.
6. **Contact** (`#contact`, ink band): eyebrow, heading, sentence, the families line with
   `hello@rallvo.com` as visible text and a `mailto:` link, and the form (§5).
7. **Questions:** three items.
8. **Footer:** brand, tagline, "Privacy" → `/privacy`, "Terms" → `/terms`, `hello@rallvo.com`
   (text + `mailto:`), copyright.

## 5. Contact form

### 5.1 Web (`components/contact-form.tsx`, client component)

- Fields, each with a visible `<label>`: name (required, ≤ 80), work email (required,
  `type=email`, ≤ 254), resort or attraction (required, ≤ 120), message (optional, ≤ 2000).
- Honeypot field `website`: visually hidden (off-screen, not `display:none`), `tabIndex={-1}`,
  `autoComplete="off"`, `aria-hidden="true"`, no label text a screen reader reads.
- States:
  - **Invalid (client check):** inline error under each field, `coral-deep` on `coral-tint`,
    `role="alert"`; focus moves to the first invalid field. Copy §9.
  - **Sending:** button "Sending…", `disabled`; a second submit is impossible.
  - **Sent (2xx):** the form is replaced by a `role="status"` panel (§9). The name and email shown
    are the values the visitor typed, rendered as text.
  - **Field errors from the server (400 with field messages):** shown inline as above.
  - **Any other non-2xx or network error** (403, 429, 5xx, timeout after 15 s): `role="alert"`
    Failed message (§9); the fields keep their values.
- **Where the form renders:** only when `NEXT_PUBLIC_API_URL` is set at build time. When it is empty
  the section shows the no-API line (§9) with the address as text and a `mailto:` link. Vercel
  **preview** builds keep `NEXT_PUBLIC_API_URL` empty, so previews never show a form that the API
  would refuse.
- Request: `POST {NEXT_PUBLIC_API_URL}/v1/contact`, `Content-Type: application/json`, no
  credentials, a 15-second timeout.

### 5.2 Allowed origins and CORS

- The API allows exactly one web origin, `FRONTEND_URL` (production: the canonical site URL; staging:
  the staging URL). The existing CORS setup (`origin: FRONTEND_URL`) already answers the browser's
  preflight for `POST` with `Content-Type: application/json`; the contact route needs no extra CORS
  config. A test asserts the preflight from `FRONTEND_URL` succeeds and from any other origin it
  carries no `Access-Control-Allow-Origin`.
- The web's non-canonical host (for example `www.` when the canonical URL is the bare domain)
  redirects to the canonical one at the hosting level, so visitors always post from `FRONTEND_URL`.
  Checked in the release checklist (§8).

### 5.3 API (`apps/api/src/contact/`)

- Layout per `repos/CLAUDE.md`: `contact.module.ts`, `contact.controller.ts`, `contact.service.ts`,
  `dto/create-contact-request.dto.ts`, `dto/contact-response.dto.ts`, specs, and
  `apps/api/test/contact.e2e-spec.ts`. Email copy in `contact-emails.ts`.
- `POST /v1/contact {name, email, organisation, message?, website?}` → `202 {status:'received'}`.
  - Public: **not** behind `ORGANIZER_APP_ENABLED`.
  - Covered by the global Origin check (non-GET must have `Origin === FRONTEND_URL`) → 403
    otherwise.
  - **Honeypot first:** a non-empty `website` returns `202 {status:'received'}` before any other
    validation, stores nothing, sends nothing, and logs `{event:'contact_honeypot'}`. (Implemented
    as a guard or controller check that runs before the `ValidationPipe` rejects the body.)
  - Validation (`class-validator`, trimmed): limits as §5.1; email checked with the existing
    `normalizeEmail` and stored normalised. Invalid → 400 with per-field messages.
  - **Rate limits:** one root throttler configuration for the whole API. The existing
    `ThrottlerModule.forRoot` moves out of `AuthModule` into a shared module (e.g.
    `src/common/rate-limit/`), keeping the throttler names `ip` and `email` and the sign-in values as
    defaults. The contact route overrides them with `@Throttle({ ip: { limit: 5, ttl: 1 h },
email: { limit: 3, ttl: 24 h } })` → 429. A test proves the sign-in limits (5/email and 20/IP
    per 15 minutes) are unchanged.
- **Storage:** new Prisma model `ContactRequest { id, name, email, organisation, message?, createdAt,
notifiedAt? }` and its migration. No other table changes.
- **Notification:** one **plain-text** email (no HTML part) via `EMAIL_PROVIDER` to
  `CONTACT_NOTIFY_TO` (new env var; required when `NODE_ENV=production`; value set in deploy
  config, never in code). Subject "New pilot enquiry". Body: name, organisation, email, message,
  enquiry id, each on its own labelled line; CR/LF in single-line fields is replaced with spaces.
  `Reply-To` is the submitter's normalised email. On success, set `notifiedAt`.
- **If the notification fails:** the enquiry stays stored and the response is still 202. The API
  then:
  - logs `{event:'contact_notify_failed', contactRequestId}` at `error` (the provider's error is
    never logged or rethrown);
  - reports a Sentry issue "Contact notification failed" whose only extra datum is the enquiry id,
    so the founder is alerted and can read the row;
  - The founder's lookup query selects by id and is handed over in the release checklist.
- Logs: ids and event names only. Never name, email, organisation or message.
- **Adoption measure:** the count of `ContactRequest` rows (query selects ids and dates only).

## 6. Privacy and Terms pages

- `app/privacy/page.tsx` and `app/terms/page.tsx`: the mockup's privacy layout (max width ~680 px,
  "Back to home", "Last updated", section links). In the sitemap; indexable on production only, like
  the rest of the site.
- **Only what is live when published.** At this release that is: the resort contact form (fields,
  purpose, retention), hosting, email delivery, Sentry error reports with IP storage off, and the
  demo (no personal data). Sections about organizer accounts, outing details, names entered and
  Stripe payments are **added in the release that opens the organizer app**, not now.
- Each factual claim is checked against the real setting before release (§8 checklist): Sentry "Prevent
  storing of IP addresses" (confirmed on, 2026-12-23), hosting provider and region, the email
  provider.
- Terms sections at this release: what Rallvo is and isn't (coordination, not supervision or
  emergency response); the demo; using the contact form; liability; governing law; contact. Group
  Pass and refund terms are added with the organizer app.
- Founder-only facts live in `apps/web/lib/legal.ts`: business legal name, province, hosting
  provider and region, contact-enquiry retention, last-updated date. A unit test on
  `feature/landing-cleanup` fails while any value is empty, so the branch cannot merge with blanks.
- Plain-language drafts; the founder arranges a lawyer's review before release.

## 7. Tests

- **Web unit (jest + Testing Library):** every CTA's `href` is one of `/demo`, `#contact`, `#how`,
  `#families`, `#partners`, `#pricing`, `/privacy`, `/terms`, `/`, `mailto:hello@rallvo.com`; no
  `mailto` links with a `subject`; form states (client invalid, sending/disabled, sent, server field
  errors, failed for 403/429/500/network, no-API fallback); honeypot not focusable; pricing has the
  availability line and no "Early access" badge; copy matches §9 (spot-checked headings and buttons).
- **Web e2e (Playwright), two builds:**
  - with `NEXT_PUBLIC_API_URL` set and `/v1/contact` stubbed: the form submits and shows Sent; a
    stubbed 500 shows Failed;
  - with it empty: the no-API line shows and no form renders.
  - Both: every in-page anchor targets an existing id; `/privacy` and `/terms` return 200; at 390 px
    there is no horizontal scroll; the contrast scan finds 0 failures.
- **API unit + e2e (real `rallvo_test` DB):** 202 with one stored row and one plain-text
  notification (fake provider); markup in name and message arrives as literal text; CR/LF stripped
  from single-line fields; validation 400s; honeypot (also with otherwise-invalid fields) → 202 and
  nothing stored; rate limits → 429; sign-in limits unchanged; wrong/missing Origin → 403; CORS
  preflight allowed only for `FRONTEND_URL`; notification failure → 202, `notifiedAt` null, a Sentry
  capture with the id only, and no name/email in logs; works with `ORGANIZER_APP_ENABLED=false`;
  `CONTACT_NOTIFY_TO` required in production.

## 8. Release checklist (when the API is live in production)

- Production API has `CONTACT_NOTIFY_TO`, and the web production build has `NEXT_PUBLIC_API_URL`.
- The non-canonical host redirects to the canonical one; a form post from production succeeds.
- Privacy claims re-checked against Sentry, hosting and email settings; `lib/legal.ts` complete;
  lawyer's review done.
- A test enquiry arrives in the inbox with the right Reply-To; the founder has the lookup query.
- DESIGN.md §9 gains the row for this screen.

## 9. Approved copy (verbatim)

**Nav:** How it works · Families · Resorts & attractions · Pricing · [Try the demo]

**Hero:** eyebrow "Stay close. Stay in the moment." · headline "Better experiences, together." ·
lead "Rallvo helps travelling families know who is with a child and what has been shared, without
giving children another device." followed by, in bold, "Built for families on a trip, and for the
resorts and attractions that host them." · buttons "Explore the demo →", "Resorts: talk to us".

**Families card:** eyebrow "For families" · heading "Everyone on the trip knows who has the kids." ·
points:

- Start an outing for your trip and invite the adults you're travelling with.
- Ask “Can someone watch Mia?” and see who said yes, and when.
- Every update says who shared it and how long ago. Old ones are marked out of date.
- Children don't need a phone or an account.
- One payment of {C$14.99} covers the whole group for up to {7} days.

Button "Explore the demo →".

**Resorts card:** eyebrow "For resorts & attractions" · heading "A calmer day for families, and for
your staff." · points:

- Families who split up between pools, dining and activities stay coordinated in one place.
- Works alongside your kids' club, lifeguards and staff procedures, never instead of them.
- Nothing to install or hand out: guests use their own phones.
- We're choosing a few pilot partners. Start with one property.

Button "Talk to us about a pilot →".

**How it works:** eyebrow "How it works" · heading "“Wait, who has Mia?” Now you can just check." ·
cards (pain / lead-in / sentence):

1. "Five adults, three kids, one water park, and the updates are spread across four group chats." /
   "One outing for the whole group." / "Invite the adults you're with, and every update lands in
   one place."
2. "You need two minutes for the bathroom with Theo, but someone has to stay with Mia." / "Ask the
   group." / "See who said yes, and know nobody has answered yet when they haven't."
3. "“I saw her by the slides.” That was forty minutes ago." / "Every update shows who and when." /
   "Old ones are marked out of date, so nobody mistakes them for now."

**Pricing:** eyebrow "Pricing" · "{Rallvo Group Pass}" · "{C$14.99}" "one time · per group" ·
"One adult pays; everyone they invite joins at no cost. One outing of up to {7} days. No
subscription." · availability line "Available when sign-up opens." · button "Explore the demo →".

**Contact:** eyebrow "For resorts & attractions" · heading "Bring Rallvo to your guests." · "Tell us
about your property and we'll set up a short call about a pilot." · "Families with a question?
Email hello@rallvo.com."

- Labels: "Your name", "Work email", "Resort or attraction", "Message (optional)"; button "Send" /
  "Sending…"; note "We use your details only to reply to you. See our Privacy policy."
- Client errors: "Enter your name." · "Enter your email so we can reply." · "Enter a valid email
  address." · "Enter your resort or attraction."
- Sent: "Thanks, {name}. Your message is with us." / "We'll reply by email to {email}."
- Failed: "That didn't go through. Try again, or email hello@rallvo.com."
- No API configured: "Tell us about your property at hello@rallvo.com and we'll set up a short call
  about a pilot."

**Questions:**

- "Does Rallvo track children?" — "No. Adults share updates by choice. Rallvo doesn't collect device
  locations, and children don't need accounts or phones."
- "Does Rallvo replace an adult or venue staff?" — "No. Rallvo helps adults communicate. It doesn't
  replace supervision, emergency response or venue safety procedures."
- "Who can use it?" — "Families travelling together, and the trusted adults with them: parents,
  grandparents, relatives and friends."

**Footer:** "Better experiences, together." · Privacy · Terms · hello@rallvo.com · "© {year} Rallvo.
All rights reserved."

Values in `{braces}` come from `@rallvo/shared` (`GROUP_PASS`, `formatCad`) or the request, never
typed by hand.

## 10. Approaches considered

- **A. Email links, done properly.** No new systems; unstructured replies.
- **B. Own form on Rallvo's API** (chosen by the founder 2026-12-23). Data stays in Rallvo's
  systems; a list of interested partners; needs the Privacy page and one endpoint.
- **C. Hosted form tool.** Fast, but visitors' details go to a third party.

## 11. Left to the builder

Component split inside `apps/web/components/`, Tailwind classes within DESIGN.md tokens, test file
layout, the honeypot's off-screen technique, and the shared rate-limit module's file names.
