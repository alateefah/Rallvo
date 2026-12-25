# Phase 1: organizer sign-in, outing setup, test-mode payment

Status: **APPROVED by the founder 2026-12-22** (spec and mockups), after two review rounds by Codex and Claude (Gemini unavailable).
Date: 2026-12-22. Implements MVP requirements **FR-101, FR-102, FR-103** and the organizer slice of
ENG-002.

Builds on, and partly supersedes, `2026-12-21-group-pass-payments-design.md`. That spec's webhook
mechanics still apply unless changed here: signature check, de-duplication, the refund and dispute
handling, the `livemode` and environment guards, and the amount check. Its "sandbox without outings"
phase and its sandbox-token proxy are **dropped**, because real organizers and outings now exist.

**Goal:** a signed-in organizer creates a private outing and pays C$14.99 in Stripe **test mode**. The
outing is paid only after a verified Stripe event, with exactly one entitlement. No one else can see it
or change it.

**Where it runs:** local and staging only. In production, a flag (`ORGANIZER_APP_ENABLED`, off) hides
every organizer screen and makes the API's `/auth`, `/outings` and `/payments` routes return 404. The API
**refuses to start** with `APP_ENV=production` and `ORGANIZER_APP_ENABLED=true` until D7 changes, so the
flag cannot be switched on there by mistake.
rallvo.com keeps serving the marketing site and demo. Production gets these features in a later,
separately approved release with live payments.

**Not in this phase:**

- invitations, guests, children and the co-organizer (Phase 2);
- coordination (Phase 3);
- alerts and push notifications (Phase 4);
- closure, the report and data cleanup (Phase 5);
- cancellation of paid outings, refund requests and support pages (Phase 6).

## 1. Organizer sign-in (FR-101): passwordless email link

Built in the API with no third-party auth service, so no extra vendor holds organizer data.

1. **Request a link.** `POST /auth/sign-in` takes `{ email }` only.
   - It always returns 202 with the same body, whether or not the account exists.
   - The sign-in screen is therefore identical for new and returning organizers.
   - The request is rate limited per email and per IP.
2. **The link.**
   - The token is 32 random bytes, stored only as a SHA-256 hash, valid for 15 minutes, single use.
   - It is emailed as `<web>/sign-in/verify#token=…`. Because it is in the URL fragment, it never
     reaches server logs or `Referer` headers.
3. **Verify.** The verify page POSTs `{ token, name? }` to `POST /auth/verify`.
   - **Returning organizer:** the token is consumed atomically and a session is issued.
   - **New email, no `name` sent:** the API answers `{ nameRequired: true }` **without** consuming the
     token. The page asks for a name (1–60 characters) and posts again with it. The API then consumes
     the token, creates the organizer with the email marked verified, and issues a session.
     Only someone holding the emailed link learns that the account is new.
   - A used, expired or unknown token gets the same 400, "This link has expired. Request a new one."
4. **Session.**
   - A random token, stored as a hash in `Session`.
   - Sent as an `HttpOnly`, `SameSite=Lax` cookie scoped to the API host, `Secure` everywhere except
     local.
   - Lifetime 14 days, sliding (D5). Extending it is a server-side `expiresAt` update on authenticated
     requests, at most once an hour. That is the only write a GET may cause.
   - `POST /auth/sign-out` deletes the session. Cookies are only ever looked up by hash.
5. **CSRF.**
   - **Every** non-GET route requires an `Origin` header equal to `FRONTEND_URL`, on top of
     `SameSite=Lax`. That includes the unauthenticated `POST /auth/sign-in` and `POST /auth/verify`.
     Without that check, a hostile page could post the attacker's own valid link to `/auth/verify`,
     and the victim would be silently signed in as the attacker (login CSRF). It could also trigger
     sign-in emails from victims' browsers.
   - The Stripe webhook is the **only** exempt route. It carries no cookie and is authenticated by its
     signature instead.
   - CORS allows credentials for the single `FRONTEND_URL` origin only.
6. Emails are trimmed, lower-cased and validated. No password, phone or identity document.
7. **Email delivery** goes through an `EmailProvider` interface (`integrations/email`):
   - **Local:** Mailpit, a free container added to Docker Compose, with a web inbox on
     `localhost:8025`.
   - **Staging:** a provider must be approved first (D1). Until then, staging sign-in is unavailable.
   - Logs never contain the link or the token.

**Same-site:** web and API sit on one site per environment (`localhost:3000` / `:3001`, and
`staging.rallvo.com` / `api.staging.rallvo.com`), so the `Lax` cookie is sent. Vercel preview URLs are
on another site. Previews therefore have **no sign-in**: the API does not allow their origin, and the
organizer screens there link to staging instead.

## 2. Outing setup (FR-102)

| Field                         | Rule                                                                                                                                                                                                                                                               |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `name`                        | Required, 1–80 characters after trimming.                                                                                                                                                                                                                          |
| `timeZone`                    | Required IANA name, validated with `Intl.supportedValuesOf('timeZone')`. Pre-filled from the device, editable. All times are shown in this zone.                                                                                                                   |
| `startsAt`, `endsAt`          | Entered as local date and time in `timeZone`, stored as UTC instants. `endsAt > startsAt`; `endsAt − startsAt ≤ 168 h` (measured in real elapsed time).                                                                                                            |
| Daylight-saving gaps          | A local time that does not exist (spring forward) is **rejected** with "This time doesn't exist on that date (clocks change). Pick another time." A time that occurs twice (fall back) uses the **earlier** occurrence, and the confirmation shows its UTC offset. |
| `startsAt` in the future      | At creation, must be at least 5 minutes ahead. At checkout, the outing must not have ended (amended 2026-12-25, see `2026-12-25-checkout-until-end-design.md`).                                                                                                    |
| `destination`, `venueContact` | Optional free text, ≤ 200 characters each. No GPS and no venue lookup.                                                                                                                                                                                             |
| Group size                    | Not asked.                                                                                                                                                                                                                                                         |

**Who can see it.** Only the owning organizer. Any other organizer gets **404**, not 403, so outing ids
cannot be probed. A request with no session gets 401.

**Editing.**

- `draft`: every field is editable.
- `payment_pending` (a checkout is open, or a payment is under review): **nothing** is editable.
  "Cancel checkout" (§3) returns the outing to `draft`.
- Paid, and before the start: `name`, `destination` and `venueContact` stay editable, so setup can
  continue after purchase (FR-103). `startsAt`, `endsAt` and `timeZone` are **locked** (D3), because
  the pass covers those dates. Changing them goes through Phase 6's cancel-and-refund flow.
- Once started (`active`): only `destination` and `venueContact` are editable.

**Delete a draft.** `DELETE /outings/:id` works only for a `draft` with no open checkout. It is a
**soft delete**:

- the status becomes `canceled`, and the row and its payment history keep their `outingId`;
- a canceled outing disappears from "My outings", returns 404 to everyone, and is not counted in the
  limit below;
- Phase 5 cleanup removes it for good.

**Abuse safeguards.**

- At most 10 unpaid outings per organizer whose start is still in the future. Past unpaid drafts do not
  count, so nobody is locked out.
- A rate limit on outing creation.
- Both are configurable.

### Outing status (`domain/compute-outing-status.ts`, a pure function)

Phase 1 stores four statuses:

- `draft`: no checkout open;
- `payment_pending`: a checkout is open, or a paid payment is waiting for review;
- `scheduled`: entitled;
- `canceled`: reached only by deleting a draft (soft delete, above).

`completed` is written only by Phase 5. Two more are derived from the clock, never stored in this phase:

- `active` = `scheduled` and `startsAt ≤ now < endsAt`;
- `expired` = `scheduled` and `now ≥ endsAt`.

An unpaid outing can still be paid after its start, until it ends; once it has ended it shows "Ended"
(amended 2026-12-25, see `2026-12-25-checkout-until-end-design.md`). It can never become active unpaid.

| Transition                    | Trigger                                                                                                                                                                                                                                                                                                     |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `draft → payment_pending`     | The organizer starts checkout.                                                                                                                                                                                                                                                                              |
| `payment_pending → draft`     | Its session is confirmed **expired**, by a successful `sessions.expire` call (Cancel checkout) or the `checkout.session.expired` event, whichever comes first. In the same transaction the Payment becomes `expired`, so a retry is never blocked, and the later of the two signals is an idempotent no-op. |
| `payment_pending → draft`     | The flagged payment under review is **fully refunded** (a succeeded refund equal to `amountChargedMinor`). That clears the review hold.                                                                                                                                                                     |
| `payment_pending → scheduled` | A verified paid event is fulfilled (§3). The entitlement is created in the same transaction.                                                                                                                                                                                                                |

## 3. Payment and entitlement (FR-103)

**Card payments only** (`payment_method_types: ['card']`). Cards confirm at once, which removes the
delayed-payment paths (`failed → paid`, async success) for this product. Those transitions stay in the
state machine, but only as a defensive fallback (see "Late or competing payments" below).

**One open checkout per outing, ever.**

- `POST /outings/:id/checkout` (owner only) creates a Checkout Session only when the outing is `draft`,
  has no entitlement, has no paid payment under review, and has not ended (amended 2026-12-25, see `2026-12-25-checkout-until-end-design.md`).
- If the outing is `payment_pending` with an open session, that session's URL is returned instead.
- If a paid payment is under review, the request gets **409**: "We're checking a payment for this
  outing. Contact support."
- If the outing is already entitled, the request gets **409**: "Already paid."
- A partial unique index allows only one `pending` Payment per outing. The service checks the state
  first and answers 409 itself, so the index is a backstop and never a 500.
- The session is created with `expires_at = now + 24 h − 5 min` (Stripe's 24-hour maximum, less a margin
  for clock skew and latency) (amended 2026-12-25, see `2026-12-25-checkout-until-end-design.md`).
- **Schedule snapshot:** the Payment stores the outing's `startsAt` and `endsAt` as they were when checkout
  started. Fulfillment grants only if the outing still has exactly those dates. Otherwise the payment
  goes to review as `schedule_changed`, so a payment for one week can never grant another.
- `success_url` is `<web>/outings/<id>/checkout/success` and `cancel_url` is
  `<web>/outings/<id>/checkout/cancelled`. They carry the outing id, never a payment id.

**Cancel checkout.** `POST /outings/:id/checkout/cancel` is owner only; anyone else gets 404. It calls
`sessions.expire` on the open session.

- If that succeeds: in one transaction the Payment becomes `expired` and the outing returns to `draft`.
  The organizer can retry at once.
- If it fails because the payer has just paid, nothing changes and the webhook decides.

The cancelled page calls this endpoint.

**Fulfillment** happens in the webhook transaction that moves a Payment to `paid`.

1. Re-check:
   - the Payment belongs to this outing and purchaser;
   - the outing is not canceled and has **no** entitlement;
   - the outing's dates still equal the Payment's snapshot;
   - the amount and currency match;
   - `livemode` is `true` in production and `false` everywhere else;
   - the **payment was captured** before `endsAt`. The capture time is the charge's `created`
     timestamp, read from the PaymentIntent's latest charge; the session's creation time is not used.

   A capture after the start fulfills, and so does a webhook that arrives after the end, as long as
   the capture happened before the end (amended 2026-12-25, see `2026-12-25-checkout-until-end-design.md`).

2. If every check passes: create the entitlement (`{ outingId, source: 'purchase', sourceRef:
paymentId, productCode, startsAt, endsAt }`) and move the outing to `scheduled`.
3. If any check fails, set the Payment's `reviewReason` and return 200.
   - Reasons: `duplicate_payment`, `schedule_changed`, `outing_canceled`, `outing_ended`,
     `amount_mismatch` (`paid_after_start` is no longer produced since 2026-12-25).
   - A non-canceled outing without an entitlement goes to `payment_pending`, which is the review hold:
     nothing is editable and checkout gets the 409.
   - **Exit:** the founder refunds the payment in full from the Stripe Dashboard. When the succeeded
     refund event arrives, the hold clears (`reviewReason` kept as history, `reviewResolvedAt` set) and
     the outing returns to `draft`.
   - A partial refund does not clear the hold.
4. A unique-constraint violation inside the transaction, e.g. a concurrent second fulfillment, is caught
   and turned into case 3. It is never a 500, so Stripe does not retry for days.

**Late or competing payments.** These should not happen, because there is only one session at a time,
it expires before the start, and it is expired server-side before a new one can exist. Defensively:

- A `paid` event for a Payment whose outing already has an entitlement → case 3, `duplicate_payment`.
- A late `paid` event for an attempt that had already been marked expired or failed → fulfillment
  runs the normal checks, including the schedule snapshot and the capture time.
- **Whenever an entitlement is granted**, every other open Checkout Session for the outing is expired
  in the same handling path, whatever the outing's status. So a newer, still-open session can never be
  paid as a second charge. If expiring one fails because it was just paid, that payment goes to review
  as `duplicate_payment`.

**Other rules.**

- `livemode` must match the environment. Live keys are refused until `PAYMENTS_LIVE_ENABLED` is
  approved, and production does not run these routes in Phase 1 at all.
- Every attempt is its own Payment row. Failed, expired and retried attempts stay visible to the
  organizer.
- **Refunds and disputes in Phase 1:** both are recorded as in the payments spec, and neither changes
  an existing entitlement. Whether a refund or a lost dispute removes access is Phase 6's decision.
  - The one exception is a refund that clears a review hold, as above.
  - A dispute sets `reviewReason = dispute` for the founder's attention.
- **Success page:** "Confirming your payment…" while it polls `GET /outings/:id`. It is done when
  `isPaid` is true, whatever the derived status (`scheduled`, `active`). After 60 seconds it says "This
  is taking longer than usual — your payment is safe; refresh in a minute". It grants nothing itself.

## 4. Data model (first real migration)

- `Organizer`: id, email (unique), emailVerifiedAt, name, createdAt.
- `SignInToken`: id, tokenHash (unique), email, expiresAt, consumedAt.
- `Session`: id, tokenHash (unique), organizerId, expiresAt, lastSeenAt.
- `Outing`: id, organizerId, name, startsAt, endsAt, timeZone, destination?, venueContact?, status,
  createdAt, updatedAt.
- `Payment`, `Refund`, `ProcessedWebhookEvent`: as in the payments spec, plus `outingId`, `purchaserId`,
  `scheduleStartsAt` and `scheduleEndsAt` (the snapshot), `capturedAt` and `reviewResolvedAt`.
- `Entitlement`: unique `sourceRef`, and unique `outingId` (one per outing).

The seed creates **fictional** organizers and outings in every state. It refuses to run when
`APP_ENV=production`.

## 5. API layout (repo conventions)

- Modules `auth/`, `outings/`, `payments/` and `entitlements/`, each with:
  - `dto/`: class-validator request classes and response interfaces;
  - `domain/`: pure logic (outing status, schedule and daylight-saving rules, token hashing, the
    payment state machine);
  - specs.
- `integrations/stripe` and `integrations/email` sit behind interfaces, with fakes for tests.
- A Prisma module provides the database client.
- `@nestjs/throttler` adds rate limiting, with `trust proxy` documented for the load balancer.
- Time-zone conversion uses a maintained library (`date-fns-tz`, or `Temporal` if Node 26 ships it
  unflagged), chosen in the implementation plan.

## 6. Web screens (mockups first, per the founder's UI rule)

1. **Sign in:** email only.
2. **Check your email.**
3. **Verify:** loading; then a name step for new organizers; then success, or the expired-link message.
4. **My outings:** a list with status badges.
5. **Create/edit outing:** time-zone picker; inline 168-hour and daylight-saving messages; the locked
   fields explained.
6. **Outing page:**
   - schedule summary;
   - payment status and history;
   - a "Pay C$14.99" button;
   - "Cancel checkout" while a checkout is open.
7. **Checkout success** (polling) and **checkout cancelled**.

**shadcn/ui** (the remaining ENG-001 gap) is introduced for form controls, themed with the existing
Rallvo colour tokens. Existing pages are not restyled.

## 7. Acceptance tests (automated unless marked)

**Sign-in and sessions**

- The sign-in response and screen are identical for known and unknown emails.
- A new organizer is created only after verifying with a name. A `nameRequired` reply does not consume
  the token.
- A link works once. A reused, expired or unknown link gets the same refusal.
- Tokens are never stored or logged in plain text (asserted on the database and the logger).
- The rate limits trigger per email and per IP.
- Signed-out and expired sessions are rejected. A sliding refresh writes at most once an hour.
- **CSRF:** any non-GET request without a matching `Origin` is refused, including `/auth/sign-in` and
  `/auth/verify`, which closes login CSRF. The webhook is exempt.
- The API refuses to start with `APP_ENV=production` and `ORGANIZER_APP_ENABLED=true`.
- Cookie flags: `HttpOnly`, `SameSite=Lax`, and `Secure` outside local.
- With `ORGANIZER_APP_ENABLED` off, the routes return 404.

**Outings**

- Schedule edges:
  - exactly 168 h is accepted; 168 h plus 1 minute is refused;
  - an end equal to or before the start is refused;
  - an invalid time zone is refused;
  - a nonexistent daylight-saving time is refused; a repeated one uses the earlier occurrence;
  - a span of 168 h across a daylight-saving change is measured in real time.
- **Isolation:** organizer B gets **404** for read, edit, delete, checkout and cancel-checkout on
  organizer A's outing. With no session, 401.
- Edit rules by state: draft (all fields), pending (none), paid (schedule locked, other fields
  editable), active (destination and venue contact only).
- The 10-outing limit counts only future unpaid outings. Deleting a draft frees a slot.
- The derived status is correct at the `scheduled → active → expired` boundaries.

**Payments**

- **Paid once:** a signed `paid` event gives exactly one entitlement and `scheduled`. A duplicate
  event, sequential or concurrent, creates no second one and no 500.
- **Expired or cancelled:** the outing returns to `draft` only on a confirmed expiry. Cancel checkout
  then an immediate retry works; the later expiry event is a no-op.
- **Schedule changed:** a late `paid` for an attempt whose dates no longer match → `schedule_changed`,
  nothing granted.
- **Competing sessions:** granting an entitlement expires every other open session for the outing.
- **Review exit:** a full succeeded refund of a flagged payment clears the hold and returns the outing
  to `draft`. A partial refund does not.
- A captured-after-start payment is fulfilled; a captured-at-or-after-end payment → `outing_ended`, nothing granted (amended 2026-12-25, see `2026-12-25-checkout-until-end-design.md`).
- A soft-deleted outing returns 404, and a late payment for it → `outing_canceled`, 200.
- An open session is reused. Checkout gets 409 when already paid or under review, and 400
  `outing_ended` once the outing has ended (amended 2026-12-25, see `2026-12-25-checkout-until-end-design.md`).
- Payment before the end with a webhook arriving after it → fulfilled. A payment captured after the
  end → flagged, nothing granted.
- A second paid payment → `duplicate_payment` flag, 200, no constraint error.
- Invalid signature → 400, nothing changes. A `livemode` mismatch or a foreign event → no change.
- Amount mismatch → flagged, nothing granted, checkout blocked.
- Out-of-order events cannot downgrade `paid`.
- A price sent from the browser is ignored.
- The success page alone changes nothing, and it is done on `active` as well as `scheduled`.

**End to end and manual**

- **E2E** (Playwright, Mailpit inbox, Stripe test mode with a fake provider in CI): sign in → create
  outing → pay → `scheduled`. A declined card leaves the outing unpaid. Cancel checkout returns it to
  `draft`.
- **Manual, needs the founder's Stripe test keys:** the same flow against real Stripe test mode with
  `stripe listen`, including test cards 4242 4242 4242 4242 and 4000 0000 0000 0002.

## 8. Decisions (founder, 2026-12-22)

- **D1 Email provider:** Amazon SES for staging and production. The founder sets it up in AWS. Local
  development uses Mailpit. Staging sign-in stays off until SES is configured.
- **D2 Auth:** own minimal magic-link auth in the API.
- **D3 After payment:** dates and time zone locked; name, destination and venue contact editable.
- **D4 Tax (decided 2026-12-22):** C$14.99 is **not** tax-inclusive. Tax is added on top at checkout.
  - The site and the pay card say "C$14.99 + applicable taxes".
  - The Stripe Price uses `tax_behavior: exclusive`.
  - The amount check compares `amount_subtotal` (1499), never `amount_total`.
  - Stripe calculates tax with `automatic_tax` behind a config flag (`STRIPE_AUTOMATIC_TAX`, off by
    default). The flag stays off until the founder confirms GST/HST registration with an accountant;
    until then no tax is charged.
- **D5 Session:** 14 days, sliding.
- **D6 Mockups:** approved (https://claude.ai/artifact/9UtkNkQF471xNGUCVjVuup).
- **D7 Production:** not shipped in Phase 1. Local and staging only.
- **Test-mode banner:** dropped by founder decision on 2026-12-23. Stripe Checkout shows its own test
  badge. `GET /payments/mode` stays in the API, but the web app does not use it.
