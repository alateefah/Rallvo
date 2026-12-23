# Phase 1 — Organizer sign-in, outing setup, test-mode payment: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A signed-in organizer creates a private outing and pays C$14.99 in Stripe test mode. The
outing becomes paid only from a verified webhook, with exactly one entitlement. This runs on local and
staging only.

**Architecture:** The NestJS API gains five modules (`prisma`, `auth`, `outings`, `payments`,
`entitlements`) and two swappable integrations (`email`, `stripe`), each with interfaces and fakes.
All rules are pure functions in `domain/` folders, tested without Nest or a database. The Next.js web
app gains seven App Router pages, built with shadcn/ui on the existing tokens, that talk to the API
with `credentials: 'include'`.

**Tech stack:** Node 26 and pnpm 9.15.4; NestJS 10; Prisma 6 and PostgreSQL 17; Stripe Node SDK 23;
`@nestjs/throttler` 6; `cookie-parser`; `nodemailer` (Mailpit); `@aws-sdk/client-sesv2`;
`temporal-polyfill` (typed Temporal; Node 26 has it at runtime but TypeScript 5.9 has no types);
Next.js 15; shadcn/ui; Jest; Playwright.

**Spec:** `docs/superpowers/specs/2026-12-22-phase-1-organizer-outing-payment.md` (approved) plus
`docs/superpowers/specs/2026-12-21-group-pass-payments-design.md` (webhook mechanics). UI rules:
`docs/DESIGN.md`. Mockups: https://claude.ai/artifact/9UtkNkQF471xNGUCVjVuup.

**Branch:** `feature/phase-1-organizer-payment`, cut from `staging` on 2026-12-22 after PR #2 merged.

## Global constraints

- Follow the repo rules in `repos/CLAUDE.md`:
  - no types inside service or controller files;
  - request DTOs are `class-validator` classes in `dto/*.dto.ts`;
  - pure logic in `domain/`;
  - integrations live in `src/integrations/<name>/` with `dto/`;
  - large constants (email copy) go in their own file.
- **Price:** `GROUP_PASS` from `@rallvo/shared`: `amountMinor` 1499, `currency` `'CAD'`, code
  `GROUP_PASS_7D`. The browser never sends an amount, currency or Price ID.
- **Sign-in tokens:** 32 random bytes, base64url, stored only as SHA-256 hex. They last 15 minutes and
  work once. Sessions last 14 days, sliding; `expiresAt` is extended at most once per hour.
- **Cookie:** `rallvo_session`, `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` unless `APP_ENV=local`,
  scoped to the API host.
- **CSRF:** every non-GET request needs `Origin === FRONTEND_URL`. The only exempt route is
  `POST /payments/stripe/webhook`.
- **Outing rules:**
  - name 1–80 characters after trimming;
  - destination and venue contact ≤ 200 characters each;
  - organizer name 1–60 characters;
  - duration ≤ 168 hours of real elapsed time;
  - at creation the start is at least 5 minutes ahead; at checkout, at least 35 minutes ahead;
  - checkout sessions expire 30 minutes after creation;
  - at most 10 future unpaid outings per organizer.
- **Isolation:** another organizer's outing returns 404; no session returns 401.
- **Feature flag:** `ORGANIZER_APP_ENABLED` (default `false`). When it is off, `/auth`, `/outings` and
  `/payments` return 404. The API refuses to start with `APP_ENV=production` and the flag on.
- **Stripe mode** comes from the key prefix: `sk_test_` or `rk_test_` means test; `sk_live_` or
  `rk_live_` means live. Any other prefix refuses boot. A live key outside production refuses boot,
  and so does a live key without `PAYMENTS_LIVE_ENABLED=true`. Cards only.
- **Logs** never contain tokens, cookies, emails, sign-in links or webhook payloads. They contain only
  ids and event types.
- **Seed data** is fictional only, and the seed refuses to run when `APP_ENV=production`.
- **Integration tests** (`*.e2e-spec.ts`, run by `pnpm test:integration`) use the `rallvo_test` database only. The test setup aborts unless the test
  `DATABASE_URL`'s database name ends in `_test`, because Prisma would otherwise load `.env` and could
  hit the dev database.
- **Commits:** none without the founder's approval. Each task ends with a checkpoint that runs the
  checks and leaves the changes uncommitted.

## Review focus

1. **Back button or double-click on "Pay".** It must reuse the open session, never create a second
   charge. Tested in Task 8 (`reuses open session on repeated checkout`).
2. **Sign-in link opened in another browser or device.** It works, the session lands where the link
   was opened, and the original tab stays signed out. Tested in Task 4 (`verify sets cookie on the
verifying request only`).
3. **Organizer edits dates while a checkout is open in another tab.** The edit is refused with 409,
   and the payment still matches its snapshot. Tested in Task 6 (`refuses edits while
payment_pending`).
4. **Webhook arrives before the browser returns from Stripe.** The success page finds the outing
   already paid at once. Tested in Task 10 (success page shows confirmed on the first poll).
5. **Clock skew.** A client clock a few minutes off must not fail the 5-minute rule unfairly: the
   server's time is the only time used. Tested in Task 5 (`uses the injected server clock, not client
input`).

---

### Task 1: Database schema, Prisma module, test database

**Files:**

- Modify: `packages/database/prisma/schema.prisma`, `packages/database/src/index.ts`,
  `packages/database/package.json` (scripts `seed`, `test:reset`)
- Create: `packages/database/prisma/migrations/<timestamp>_phase_1/migration.sql` (generated),
  `packages/database/prisma/seed.ts`
- Create: `apps/api/src/prisma/prisma.module.ts`, `apps/api/src/prisma/prisma.service.ts`
- Create: `apps/api/test/setup-test-db.ts` and `apps/api/jest.integration.config.js`
  (`globalSetup` = the DB setup; `testMatch` = `test/**/*.e2e-spec.ts`). Modify `apps/api/jest.config.js`
  so `pnpm test` runs only unit specs (`src/**/*.spec.ts`), which need no database. Add `apps/api`
  script `test:integration`, and root script `test:integration` (`turbo test:integration`, plus a
  `turbo.json` task).
- Modify: `.github/workflows/ci.yml`:
  - the `quality` job gets a `postgres:17-alpine` service with a health check;
  - `TEST_DATABASE_URL=postgresql://rallvo:rallvo@localhost:5432/rallvo_test`;
  - a `pnpm test:integration` step after `pnpm test`.

  This is only the database service; the blocked audit-gate changes stay out. The existing integration
  spec `test/app.e2e-spec.ts` needs no DB, but it moves to this runner too.

- Modify: `docker-compose.yml` (init script creating `rallvo_test`), `apps/api/.env.example`
  (`TEST_DATABASE_URL`)

**Interfaces:**

- Produces:
  - Prisma models `Organizer`, `SignInToken`, `Session`, `Outing`, `Payment`, `Refund`,
    `ProcessedWebhookEvent`, `Entitlement`. Fields as in spec §4 and the payments spec, plus
    `Payment.scheduleStartsAt`, `scheduleEndsAt`, `capturedAt`, `amountChargedMinor`,
    `checkoutExpiresAt`, `checkoutClosedAt`, `reviewReason`, `reviewResolvedAt`, `disputeStatus`.
  - Enums:
    - `OutingStatus`: `draft`, `payment_pending`, `scheduled`, `canceled`, `completed`;
    - `PaymentStatus`: `pending`, `paid`, `failed`, `expired`, `partially_refunded`, `refunded`;
    - `DisputeStatus`: `none`, `open`, `won`, `lost`;
    - `EntitlementSource`: `purchase`, `partner`, `subscription`, `promo`, `complimentary`.
  - Indexes:
    - unique `Entitlement.outingId`;
    - unique `Entitlement(source, sourceRef)`;
    - unique `Payment.providerCheckoutSessionId` and `Payment.providerPaymentIntentId`;
    - **a partial unique index** on `Payment(outingId) WHERE status = 'pending'`. Prisma cannot
      express it, so it goes in hand-written SQL appended to the migration.
  - `PrismaService extends PrismaClient`, global `PrismaModule`.
  - `@rallvo/database` re-exports `PrismaClient` and the generated types.

- [ ] **Step 1:** Write `packages/database/prisma/schema.prisma` models and enums as above. Run
      `pnpm --filter @rallvo/database exec prisma validate` → "is valid".
- [ ] **Step 2:** Run `pnpm --filter @rallvo/database migrate:dev -- --name phase_1 --create-only`.
      Append the partial unique index SQL, with a header comment saying it is hand-written (Prisma cannot model partial indexes) and must be re-added if a migration drops it. Then run `migrate:dev` to apply → "in
      sync".
  - **Drift guard:** add `test/partial-index.e2e-spec.ts`. It queries `pg_indexes` for
    `payment_one_pending_per_outing` and asserts it exists. It runs in CI after every migration (Task
    1's CI step), so a later `migrate dev` that silently drops the index fails the build.
- [ ] **Step 3:** Write `seed.ts`:
  - fictional organizers `organizer.one@example.test` and `organizer.two@example.test`;
  - one outing per status;
  - it throws when `process.env.APP_ENV === 'production'`.

  Run `pnpm --filter @rallvo/database seed` twice → it succeeds both times (upserts, so it is idempotent).

- [ ] **Step 4:** Write `setup-test-db.ts`:
  - it requires `TEST_DATABASE_URL` with a database name matching `/_test$/`, and throws otherwise;
  - it sets `DATABASE_URL` to that value;
  - it runs `prisma migrate reset --force --skip-seed`.

  Point the Jest config's `globalSetup` at it.

- [ ] **Step 5:** Write the test `test/prisma.e2e-spec.ts`, `rejects a second pending payment for the
same outing`: inserting two `pending` Payments for one outing throws a unique violation (P2002).
      Then point `TEST_DATABASE_URL` at `.../rallvo` (no `_test`) and assert the global setup throws
      `/must end in _test/`.
- [ ] **Step 6:** Run `pnpm --filter @rallvo/api test` → PASS, with no database needed (stop Postgres to
      prove it). Then run `pnpm --filter @rallvo/api test:integration` → PASS.
- [ ] **Checkpoint:** run `pnpm lint && pnpm typecheck && pnpm test`. Leave the changes uncommitted.

### Task 2: Configuration, boot guards, feature flag

**Files:**

- Modify: `apps/api/src/config/env.validation.ts`, `env.validation.spec.ts`, `configuration.ts`,
  `apps/api/.env.example`
- Create: `apps/api/src/common/feature-flag.guard.ts` (+ spec), `apps/api/src/config/stripe-mode.ts`
  (+ spec)

**Interfaces:**

- Produces:
  - `getStripeMode(key: string | undefined): 'test' | 'live' | 'none'`. It throws on an unknown prefix.
  - Config keys `appEnv: 'local' | 'staging' | 'production'`, `organizerAppEnabled: boolean`,
    `stripe: { secretKey, webhookSecret, priceGroupPass, mode }`, `paymentsLiveEnabled: boolean`,
    `email: { provider: 'smtp' | 'ses' | 'fake', from, smtpUrl? }`, `webUrl`,
    `paymentsProvider: 'stripe' | 'fake'`, `trustProxy: number | false`, and
    `limits: { maxFutureUnpaidOutings (default 10), outingCreatesPerHour (default 20) }`. The limits
    come from env, so they are configurable as the spec requires.
  - `OrganizerAppEnabledGuard`: a `CanActivate` that throws `NotFoundException` when the flag is off.

- [ ] **Step 1: Failing tests in `env.validation.spec.ts`.** Each case uses its own env object:
  - `APP_ENV=production` with `ORGANIZER_APP_ENABLED=true` → throws `/not allowed in production/`;
  - `PAYMENTS_PROVIDER=fake` with `APP_ENV` `staging` or `production` → throws `/fake payments only
allowed locally/`. The fake provider and its test-only route must never exist outside local;
  - `EMAIL_PROVIDER=fake` outside local → throws;
  - a live key (`sk_live_x`, and `rk_live_x`) with `APP_ENV=staging` → throws `/live Stripe key/`;
  - a live key in production without `PAYMENTS_LIVE_ENABLED=true` → throws;
  - `PAYMENTS_LIVE_ENABLED=true` with a test key → throws;
  - a key prefix `pk_test_x` → throws `/unknown Stripe key/`;
  - `ORGANIZER_APP_ENABLED=true` without the Stripe and email settings → throws, naming each
    missing variable.
- [ ] **Step 2:** Run them → they FAIL.
- [ ] **Step 3:** Implement the rules in `validateEnv`, `getStripeMode` and `configuration.ts`. Then
      write the guard with its spec: flag off → 404; flag on → passes.
- [ ] **Step 4:** Run `pnpm --filter @rallvo/api test` → PASS.
- [ ] **Checkpoint:** checks pass; changes uncommitted.

### Task 3: Email integration (Mailpit locally, SES on staging)

**Files:**

- Create: `apps/api/src/integrations/email/`:
  - `email.module.ts`, `email-provider.ts` (the interface and its injection token);
  - `smtp-email.provider.ts`, `ses-email.provider.ts`, `fake-email.provider.ts`;
  - `dto/send-email.dto.ts`, `email-templates.ts`;
  - specs.
- Modify: `docker-compose.yml`, adding `mailpit` (`axllent/mailpit`; ports `127.0.0.1:1025` for SMTP
  and `127.0.0.1:8025` for the web inbox).

**Interfaces:**

- Produces:
  - `EMAIL_PROVIDER` token and `interface EmailProvider { send(msg: SendEmail): Promise<void> }`,
    where `SendEmail = { to: string; subject: string; text: string; html: string }`;
  - `FakeEmailProvider.sent: SendEmail[]` plus `lastLinkTo(email): string | undefined`;
  - `signInEmail(link: string): { subject; text; html }` in `email-templates.ts`. The subject is
    "Your Rallvo sign-in link". The body says it expires in 15 minutes and works once.

- [ ] **Step 1: Failing test.** `signInEmail` contains the link and the wording "15 minutes", and the
      HTML escapes the link.
- [ ] **Step 2:** Implement the templates and providers:
  - SMTP uses `nodemailer` with `smtpUrl`;
  - SES uses `SESv2Client` `SendEmailCommand` with the default AWS credential chain. No credentials
    are read in code. **Do not run it against AWS**: its unit test mocks the client;
  - the provider is picked from `email.provider`.
- [ ] **Step 3:** Test that no provider logs the message body: spy on `Logger` and assert the link
      never appears.
- [ ] **Step 4:** Run the tests → PASS. Run `pnpm db:up` → Mailpit is healthy at http://localhost:8025.
- [ ] **Checkpoint.**

### Task 4: Auth — sign-in, verify, sessions, CSRF, rate limits

**Files:**

- Create: `apps/api/src/auth/`:
  - `auth.module.ts`, `auth.controller.ts`, `auth.service.ts`, `session.guard.ts`,
    `current-organizer.decorator.ts`;
  - `dto/sign-in.dto.ts`, `dto/verify.dto.ts`, `dto/verify-response.dto.ts`, `dto/me-response.dto.ts`;
  - `domain/tokens.ts`, `domain/normalize-email.ts`;
  - specs, plus `apps/api/test/auth.e2e-spec.ts`.
- Create: `apps/api/src/common/origin-check.middleware.ts` (+ spec)
- Modify: `apps/api/src/app.setup.ts` (add `cookie-parser`, and CORS
  `{ origin: FRONTEND_URL, credentials: true }`), `app.module.ts` (add `ThrottlerModule`, the
  middleware and the modules). Set `trust proxy` from config **inside `configureApp`**, so `main.ts`
  and every test share it. `TRUST_PROXY` is set explicitly per environment: `1` on staging, which runs
  behind one load balancer. Without it, the per-IP limit would apply to the load balancer's IP and lock
  out everyone at once. Add it to `docs/deployment.md` in Task 11.

**Interfaces:**

- Consumes: `PrismaService` (Task 1), `EMAIL_PROVIDER` (Task 3), the config (Task 2).
- Produces:
  - `POST /auth/sign-in {email}` → 202 `{ status: 'sent' }`;
  - `POST /auth/verify {token, name?}` → 200 `{ nameRequired: true }`, or 200 `{ organizer: { id,
name, email } }` with the cookie set, or 400 `{ message: 'This link has expired. Request a new
one.' }`;
  - `POST /auth/sign-out` → 204;
  - `GET /auth/me` → 200 `MeResponse` or 401;
  - `SessionGuard` attaches `req.organizer: { id: string; email: string; name: string }`;
  - the `@CurrentOrganizer()` param decorator;
  - in `domain/tokens.ts`: `newToken(): { raw: string; hash: string }` and `hashToken(raw): string`.

- [ ] **Step 1: Failing domain tests.**
  - `newToken().raw` decodes to 32 bytes, and its `hash` equals `hashToken(raw)`;
  - `normalizeEmail('  A@B.Test ')` returns `'a@b.test'`;
  - an invalid email throws.
- [ ] **Step 2: Failing e2e tests** in `auth.e2e-spec.ts`, with `FakeEmailProvider` and a real test
      DB:
  - `sign-in response is identical for known and unknown emails`;
  - `new organizer: verify without name returns nameRequired and keeps the token usable`;
  - `verify with name creates the organizer, sets the cookie, and the link cannot be reused`;
  - `expired, used and unknown tokens all return the same 400`;
  - `token and session are stored only as hashes`: query the DB and assert no raw value appears;
  - `logs never contain the raw token or email`;
  - `sign-in is rate limited per email (5/15 min) and per IP (20/15 min)` → 429;
  - `sign-out invalidates the session server-side`, and an expired session → 401;
  - `sliding refresh writes at most once per hour`;
  - `cookie flags: HttpOnly, SameSite=Lax, Secure unless APP_ENV=local`;
  - `non-GET without matching Origin → 403`, including `/auth/sign-in` and `/auth/verify`;
  - (The webhook's exemption from the Origin check is tested in Task 8, once the route exists.)
  - `verify sets cookie on the verifying request only`.
- [ ] **Step 3:** Run them → they FAIL.
- [ ] **Step 4:** Implement the service, controller, guard and middleware:
  - consume the token atomically, with `updateMany` on `tokenHash` where `consumedAt` is null and
    `expiresAt > now`, then check that the count is 1;
  - the `nameRequired` branch never consumes the token;
  - the CSRF middleware runs before the guards.
- [ ] **Step 5:** Run the tests → PASS.
- [ ] **Checkpoint.**

### Task 5: Outing domain rules (pure)

**Files:**

- Create: `apps/api/src/outings/domain/`:
  - `parse-schedule.ts`: turns local date-time plus time zone into UTC instants, with the
    daylight-saving rules;
  - `compute-outing-status.ts`;
  - `edit-rules.ts`;
  - specs for each.
- Modify: `apps/api/package.json` (add `temporal-polyfill`)

**Interfaces:**

- Produces:
  - `parseSchedule(input: { startLocal: string; endLocal: string; timeZone: string }, now: Date):
{ startsAt: Date; endsAt: Date }`. Local values are `YYYY-MM-DDTHH:mm`. It throws
    `ScheduleError` with `code`:
    - `invalid_time_zone`;
    - `nonexistent_local_time` (field: `start` or `end`);
    - `end_not_after_start`;
    - `too_long`;
    - `start_too_soon`.
  - `computeOutingStatus(outing: { status; startsAt; endsAt }, now: Date)`: `'draft' |
'payment_pending' | 'scheduled' | 'active' | 'expired' | 'canceled' | 'completed'`.
  - `editableFields(derived, hasOpenCheckout): ReadonlySet<'name' | 'timeZone' | 'startsAt' |
'endsAt' | 'destination' | 'venueContact'>`.
  - `MAX_DURATION_HOURS = 168`, `MIN_LEAD_CREATE_MIN = 5`, `MIN_LEAD_CHECKOUT_MIN = 35`.

- [ ] **Step 1: Failing tests.**
  - Duration edges: exactly 168 h passes; 168 h plus 1 minute → `too_long`.
  - End equal to start → `end_not_after_start`.
  - Time zone `'Mars/Base'` → `invalid_time_zone`.
  - `America/Toronto 2027-03-14T02:30` → `nonexistent_local_time`.
  - `2027-11-07T01:30` → resolves to the earlier occurrence (offset −04:00).
  - A span of 168 h across a daylight-saving change, measured in elapsed time, passes; the same
    wall-clock span of 7 days plus 1 hour fails.
  - Start 4 minutes ahead → `start_too_soon`.
  - `uses the injected server clock, not client input`.
  - Status boundaries at `startsAt`, just before it, and at `endsAt`.
  - The edit matrix per spec §2: draft → all fields; payment pending → none; paid before start →
    name, destination and venue contact; active → destination and venue contact.
- [ ] **Step 2:** Run them → they FAIL.
- [ ] **Step 3:** Implement with `Temporal.PlainDateTime.from(...).toZonedDateTime(tz, {
disambiguation })`. Use `'reject'` to detect a nonexistent time, and `'earlier'` to choose
      between repeated times. Tell the two cases apart with `getPossibleInstantsFor`: zero instants
      means the time does not exist; two means it occurs twice.
- [ ] **Step 4:** Run them → PASS.
- [ ] **Checkpoint.**

### Task 6: Outings API

**Files:**

- Create: `apps/api/src/outings/`:
  - `outings.module.ts`, `outings.controller.ts`, `outings.service.ts`;
  - `dto/create-outing.dto.ts`, `dto/update-outing.dto.ts`, `dto/outing-response.dto.ts`;
  - `apps/api/test/outings.e2e-spec.ts`.

**Interfaces:**

- Consumes: `SessionGuard`, `@CurrentOrganizer()`, `parseSchedule`, `computeOutingStatus`,
  `editableFields`.
- Produces:
  - `GET /outings` (the caller's outings, not canceled) and `POST /outings`;
  - `GET /outings/:id`, `PATCH /outings/:id` and `DELETE /outings/:id` (soft delete to `canceled`);
  - `OutingResponse`:
    `{ id, name, timeZone, startsAt, endsAt, destination, venueContact, status (derived), isPaid,
hasOpenCheckout, underReview, payments: Array<{ id, status, createdAt, reviewReason }> }`;
  - `OutingsService.getOwned(organizerId, outingId)`, which throws `NotFoundException`. Task 8 uses it.

- [ ] **Step 1: Failing e2e tests.**
  - Create an outing → 201 with `status: 'draft'`.
  - Each `ScheduleError` code → 400 with that code in the body.
  - **Isolation:** organizer B gets **404** on GET, PATCH and DELETE of A's outing; no cookie → 401.
  - `refuses edits while payment_pending` → 409.
  - Paid outing: a PATCH to `startsAt` → 409 `dates_locked`; a PATCH to `name` → 200.
  - Active outing: only `destination` and `venueContact` change.
  - The 11th future unpaid outing → 429 `too_many_unpaid`. A past unpaid draft does not count, and
    deleting a draft frees a slot.
  - `concurrent creates cannot exceed the cap`: 5 parallel creates at 8 existing → exactly 2 succeed.
    Implement it by counting and inserting in one transaction that first takes
    `SELECT … FROM "Organizer" WHERE id = $1 FOR UPDATE`, which locks per organizer.
  - `outing creation is rate limited per organizer` (21st create in an hour → 429 `rate_limited`, even
    when drafts are deleted in between). Test with the limit lowered through config.
  - A deleted outing → 404 for its owner and is gone from `GET /outings`.
  - With the feature flag off → 404.
- [ ] **Step 2:** Run them → FAIL. **Step 3:** implement. **Step 4:** run them → PASS.
- [ ] **Checkpoint.**

### Task 7: Stripe integration

**Files:**

- Create: `apps/api/src/integrations/stripe/`:
  - `stripe.module.ts`, `payment-provider.ts` (the interface and its injection token);
  - `stripe-payment.provider.ts`, `fake-payment.provider.ts`;
  - `dto/create-checkout.dto.ts`, `dto/checkout-session.dto.ts`, `dto/provider-event.dto.ts`;
  - specs.

**Interfaces:**

- Produces `PAYMENT_PROVIDER` and:

  ```ts
  interface PaymentProvider {
    getPrice(priceId: string): Promise<{
      unitAmount: number;
      currency: string;
      type: 'one_time' | 'recurring';
      active: boolean;
      livemode: boolean;
    }>;
    createCheckout(input: {
      priceId: string;
      paymentId: string;
      outingId: string;
      appEnv: string;
      successUrl: string;
      cancelUrl: string;
      expiresAt: Date;
      idempotencyKey: string;
    }): Promise<{ sessionId: string; url: string }>;
    expireCheckout(sessionId: string): Promise<'expired' | 'already_complete'>;
    verifyWebhook(rawBody: Buffer, signature: string): ProviderEvent; // throws InvalidSignatureError
    findSessionByPaymentIntent(paymentIntentId: string): Promise<{
      sessionId: string;
      clientReferenceId: string | null;
      appEnv: string | null;
    } | null>;
    getChargeCapturedAt(paymentIntentId: string): Promise<Date | null>;
    retrieveCheckout(
      sessionId: string,
    ): Promise<{ status: 'open' | 'complete' | 'expired'; paymentIntentId: string | null }>;
  }
  ```

  `ProviderEvent` is a normalised union, so Task 8 never sees raw Stripe objects:
  `{ id; type; livemode; data: CheckoutCompleted | CheckoutExpired | AsyncResult | RefundUpdated |
DisputeCreated | DisputeClosed | Other }`. Each carries the fields the payments spec uses.

- `FakePaymentProvider` records its calls and lets a test emit signed events with
  `fake.event(type, data)`.

- [ ] **Step 1: Failing tests.**
  - `createCheckout` passes `mode: 'payment'`, `payment_method_types: ['card']`, quantity 1,
    `client_reference_id`, `metadata.appEnv` and `expires_at`. It also passes
    **`payment_intent_data.metadata: { appEnv, paymentId }`**, so refund, charge and dispute events
    (which carry the PaymentIntent, not the session) can be attributed. The idempotency key is
    exactly `checkout:<paymentId>`. Assert all of this on a mocked `stripe` client.
  - `ProviderEvent` for refund and dispute events exposes `paymentIntentId` and the PaymentIntent's
    `metadata.appEnv`, read from the PaymentIntent when the event object lacks it.
  - `verifyWebhook` rejects a payload signed with the wrong secret. Build a real signature with
    `stripe.webhooks.generateTestHeaderString`.
- [ ] **Step 2:** Implement against `stripe@23` with an explicit `apiVersion`, and put the provider
      behind the `PAYMENT_PROVIDER` token. Run → PASS.
- [ ] **Checkpoint.**

### Task 8: Payments — checkout, cancel, webhook, fulfillment, review hold

**Files:**

- Create: `apps/api/src/payments/`:
  - `payments.module.ts`, `payments.controller.ts` (checkout, cancel and mode routes),
    `stripe-webhook.controller.ts`;
  - `checkout.service.ts`, `webhook.service.ts`;
  - `domain/payment-state-machine.ts`, `domain/fulfillment-checks.ts`, `domain/refund-totals.ts`;
  - `dto/checkout-response.dto.ts`, `dto/payments-mode.dto.ts`;
  - specs, plus `apps/api/test/payments.e2e-spec.ts`.
- Create: `apps/api/src/entitlements/`: `entitlements.module.ts`, `entitlements.service.ts`.
- Modify: `apps/api/src/main.ts` and every e2e spec's app factory. Both create the app with
  `{ rawBody: true }` through one shared `createApp()` in `apps/api/src/app.setup.ts`, so the webhook
  signature tests verify the real raw body.

**Interfaces:**

- Consumes: `PAYMENT_PROVIDER`, `OutingsService.getOwned`, `PrismaService`, the config.
- Produces:
  - `POST /outings/:id/checkout` → 200 `{ url }`, 409 `{ code: 'already_paid' | 'under_review' }`
    or 400 `{ code: 'start_too_soon' }`;
  - `POST /outings/:id/checkout/cancel` → 204;
  - `POST /payments/stripe/webhook` → 200 or 400, or 500 only when an event cannot be matched yet;
  - `GET /payments/mode` → `{ mode: 'test' | 'live' }`, public and behind the feature flag;
  - `canTransition(from: PaymentStatus, to: PaymentStatus): boolean`, per the table in the payments
    spec;
  - `classifyEvent(event, resolved, appEnv): 'ours' | 'ignored_foreign' | 'unmatched'`. It runs
    **after** the Payment is resolved, from the session (checkout events) or from the PaymentIntent's
    metadata and `findSessionByPaymentIntent` (refund and dispute events).
    - livemode mismatch, a foreign `appEnv`, or no Rallvo metadata anywhere → `ignored_foreign`;
    - Rallvo metadata for this environment but no Payment yet → `unmatched` → 500, so Stripe retries;
    - It always runs before any fulfillment logic;
  - **Review-hold exit rule:** a full succeeded refund of a flagged payment always sets
    `reviewResolvedAt`. It returns the outing to `draft` **only if the outing has no entitlement**.
  - `fulfillmentProblem(ctx): ReviewReason | null`, which is only called for `ours` events.
    **`null` means "grant" and nothing else.** It checks, in order:
    - the Payment belongs to this outing and purchaser (`wrong_owner`);
    - then the spec §3 list.

    `ReviewReason` = `wrong_owner | duplicate_payment | schedule_changed | outing_canceled |
paid_after_start | outing_ended | amount_mismatch | dispute`;

  - `EntitlementsService.grant(tx, { outingId, paymentId, startsAt, endsAt })` and
    `hasActiveEntitlement(outingId, now)`.

- [ ] **Step 1: Failing domain tests.**
  - Every row of the state table, plus a sample of the transitions it rejects.
  - `fulfillmentProblem` returns, for each failing check:
    - another payment already gave an entitlement → `duplicate_payment`;
    - the dates no longer match the snapshot → `schedule_changed`;
    - the outing is deleted → `outing_canceled`;
    - captured at or after `startsAt` → `paid_after_start`;
    - the outing has ended → `outing_ended`;
    - wrong amount or currency → `amount_mismatch`;
    - the payment belongs to another purchaser → `wrong_owner`.
  - `classifyEvent`: livemode mismatch, foreign `appEnv` and fixture events → `ignored_foreign`.
    These are never passed to `fulfillmentProblem`.
  - `refundTotals` counts only `succeeded` refunds.
- [ ] **Step 2: Failing e2e tests** (fake provider, real test DB). Each assertion is in the test name:
  - `paid event schedules the outing with exactly one entitlement`;
  - `duplicate and concurrent deliveries of the same event create no second entitlement and no 500`:
    two concurrent `Promise.all` posts both get 200, there is exactly one entitlement, and exactly one
    `ProcessedWebhookEvent`;
  - `two different paid events for the same outing delivered concurrently` → one entitlement, the
    other payment flagged `duplicate_payment` (written in its own transaction), both 200;
  - `reuses open session on repeated checkout`;
  - `checkout under 35 minutes before start → 400 start_too_soon`;
  - `checkout refuses when the Stripe Price is not 1499 CAD one_time active in this mode` (each
    property separately) → 503 `payments_unavailable`, with no session created;
  - `double-click: two concurrent checkouts → exactly one Stripe createCheckout call`. Both get the
    same URL, or the loser gets 409 `checkout_in_progress`. `CheckoutService` catches P2002 on the
    pending index outside its transaction and re-reads; a pending row without a URL yet means
    `checkout_in_progress`. The web retries once after 1 s;
  - `definite Stripe error (4xx) on session creation → Payment failed, outing stays draft`;
  - `ambiguous error (timeout or 5xx) keeps the Payment pending`, with no session id. **No new attempt
    is allowed while it exists.** The sweep reconciles it: `CheckoutService.reconcile(now)`
    re-calls `createCheckout` with the **same** idempotency key `checkout:<paymentId>`. Stripe returns
    the session if it was created, and otherwise creates it. The sweep then calls `expireCheckout` and
    marks the Payment `expired` (or leaves it to the webhook if `already_complete`). That way no
    session is ever left payable without a Payment row that tracks it;
  - `overdue sessions are confirmed, not assumed`: for a pending Payment whose `checkoutExpiresAt` has
    passed, `reconcile` calls `retrieveCheckout`.
    - `expired` → in one transaction the Payment becomes `expired` and the outing returns to `draft`;
    - `complete` → it is processed as if `checkout.session.completed` had arrived;
    - `open` → wait.

    A lost `expired` webhook can therefore never leave an outing stuck.

  - `reuse only a live session`: an open checkout is reused only when `checkoutExpiresAt > now + 1
min`; otherwise `reconcile` runs first.
  - `reconcile` runs before every checkout of that outing, and on a timer every 5 minutes (one instance
    at a time, through a Postgres advisory lock);
  - `already paid → 409 already_paid`, and `payment under review → 409 under_review`;
  - `cancel then immediate retry succeeds; the later expired event is a no-op`;
  - `cancel when expireCheckout returns already_complete changes nothing; the webhook decides`;
  - `isolation: organizer B → 404 on checkout and cancel of A's outing`;
  - `late paid for an attempt whose schedule changed → schedule_changed, nothing granted`;
  - `granting expires every other open session for the outing`;
  - `a failed expiry of a competing session is retried until it closes`. Each competing session is
    recorded as a `pending expiry` (`Payment.checkoutClosedAt` null with status `pending` after grant).
    The 5-minute timer retries `expireCheckout` for those. A payment that lands meanwhile is flagged
    `duplicate_payment`;
  - `dispute created sets reviewReason dispute and leaves the entitlement unchanged`;
  - `captured before start, webhook after start → fulfilled`, and `captured after start →
paid_after_start`;
  - `second paid payment → duplicate_payment, 200`;
  - `full succeeded refund of a flagged payment clears the hold and returns the outing to draft;
partial does not` (outing **without** an entitlement);
  - `refunding a duplicate_payment on an outing that IS entitled sets reviewResolvedAt only: outing
stays scheduled, dates stay locked, entitlement unchanged`;
  - `refunding a disputed granted payment records the refund and sets reviewResolvedAt; outing and
entitlement unchanged` (removing access is a Phase 6 decision);
  - `the webhook path is exempt from the Origin check` (a signed webhook with no Origin → 200);
  - `refund or dispute does not change an existing entitlement` (Phase 1 rule);
  - `invalid signature → 400, nothing written`;
  - `livemode mismatch, foreign appEnv and fixture events → 200, outcome ignored_foreign`;
  - `refund before completed is matched through findSessionByPaymentIntent; unmatched → 500
unrecorded`;
  - `out-of-order completed after refunded is a no-op`;
  - `amount mismatch → flagged, checkout then blocked`;
  - `request body price fields are rejected` (`forbidNonWhitelisted` → 400);
  - `logs contain only event ids and types`.
- [ ] **Step 3:** Run them → FAIL.
- [ ] **Step 4:** Implement `WebhookService.handle(event)`.
  1. **Before any transaction** (network calls never run inside one):
     - resolve the Payment, through `findSessionByPaymentIntent` if needed;
     - then classify the event (`ignored_foreign` → record the event and return 200; `unmatched` →
       500, unrecorded);
     - read the capture time with `getChargeCapturedAt`.
  2. **One `prisma.$transaction` (Serializable):**
     - insert the `ProcessedWebhookEvent`;
     - apply the change through `canTransition`;
     - for a paid event, run `fulfillmentProblem` and grant on `null`.
  3. **Errors.** PostgreSQL aborts the whole transaction on a constraint error, so they are caught
     **outside** it, where the transaction has already rolled back:
     - P2002 on `ProcessedWebhookEvent.providerEventId` → a duplicate delivery → 200;
     - P2002 on `Entitlement.outingId` → another payment won. In a **new** transaction, insert the
       `ProcessedWebhookEvent` (outcome `applied`) **and** set this Payment `paid` with
       `reviewReason = duplicate_payment` → 200. The event is then de-duplicated and audited like any
       other;
     - P2034 (serialization failure) → retry the whole step 2 up to 3 times with jitter. If it still
       fails → 500, and Stripe retries.
  4. **After commit:** expire the outing's other open sessions as in the competing-session test.

- [ ] **Step 5:** Run them → PASS.
- [ ] **Checkpoint.**

### Task 9: Web foundation — shadcn/ui, API client, auth screens

**Files:**

- Modify: `apps/web/package.json`; create `apps/web/components.json`, `apps/web/components/ui/*`
  (shadcn `button`, `input`, `label`, `select`, `badge`, `card`, `alert`), and
  `apps/web/lib/utils.ts`. The theme maps onto the Tailwind tokens in `tailwind.config.ts`; there
  are no new colours.
- Create: `apps/web/lib/api.ts`, `apps/web/lib/organizer-app.ts` (reads
  `NEXT_PUBLIC_ORGANIZER_APP_ENABLED` and `NEXT_PUBLIC_API_URL`)
- Create: `apps/web/app/(organizer)/layout.tsx` (header, plus the test-mode banner when
  `GET /payments/mode` says test), `app/(organizer)/sign-in/page.tsx`,
  `app/(organizer)/sign-in/check-email/page.tsx`, `app/(organizer)/sign-in/verify/page.tsx`
- Create: `apps/web/components/organizer/test-mode-banner.tsx` (+ test)
- Modify: `apps/web/.env.example`.
- **Flag on the web side:**
  - `app/(organizer)/layout.tsx` is a **server component**. It reads the server-only env
    `ORGANIZER_APP_ENABLED` at **request time**, not a `NEXT_PUBLIC_` variable inlined at build, and
    calls `notFound()` when the flag is off. Marked `export const dynamic = 'force-dynamic'`.
  - On a Vercel preview (`VERCEL_ENV=preview`) it renders a short page with a link to
    https://staging.rallvo.com instead, as the spec requires, because the sign-in cookie can't work on
    preview hosts.

**Interfaces:**

- Produces:
  - `apiFetch<T>(path: string, init?: RequestInit): Promise<T>`, which throws
    `ApiError { status; code?; message }`;
  - `useMe()` (a client hook returning `{ organizer | null, loading }`);
  - `<TestModeBanner />`.

- [ ] **Step 1: Failing component tests.**
  - `organizer layout: flag off → notFound()`; `VERCEL_ENV=preview → link to staging, no sign-in form`;
    flag on → children render.
  - The banner renders when the mode is `test` and renders nothing when it is `live`.
  - The verify page reads the token from `location.hash` (never the query string), posts it, shows
    the name step on `nameRequired`, and shows "This link has expired. Request a new one." on 400.
  - The sign-in page shows the same next screen whatever the API answers.
- [ ] **Step 2:** Implement the screens exactly as the approved mockups 1–3, following
      `docs/DESIGN.md`: 48 px primary buttons in `coral-ink`, visible labels, `role="alert"` errors.
      Run → PASS.
- [ ] **Checkpoint.**

### Task 10: Web — outings, outing page, checkout result

**Files:**

- Create: `apps/web/app/(organizer)/outings/page.tsx`, `outings/new/page.tsx`,
  `outings/[id]/page.tsx`, `outings/[id]/edit/page.tsx`, `outings/[id]/checkout/success/page.tsx`,
  `outings/[id]/checkout/cancelled/page.tsx`
- Create: `apps/web/components/organizer/outing-form.tsx`, `outing-status-badge.tsx`,
  `pay-card.tsx` (+ tests)

**Interfaces:**

- Consumes: `apiFetch`, `OutingResponse` (the shape from Task 6, re-declared in
  `packages/shared/src/organizer.ts` so web and API share it).

- [ ] **Step 1: Failing component tests.**
  - `OutingStatusBadge` shows the labels from DESIGN.md §5.
  - The form pre-fills the time zone from `Intl.DateTimeFormat().resolvedOptions().timeZone` and
    shows the API's `too_long` and `nonexistent_local_time` messages inline.
  - Locked fields are disabled, with "Locked because the pass covers these dates".
  - `PayCard` shows `formatCad(GROUP_PASS.amountMinor)`.
  - The success page shows confirmed on the first poll if `isPaid` is already true, keeps polling
    every 2 s otherwise, and shows the "taking longer than usual" copy after 60 s (fake timers).
  - The cancelled page calls the cancel endpoint once.
- [ ] **Step 2:** Implement exactly as mockups 4–7. Run → PASS.
- [ ] **Checkpoint.**

### Task 10b: Tax-exclusive price (decided 2026-12-22)

**Files:**

- Modify:
  - `packages/shared/src/index.ts`: `GROUP_PASS.taxInclusive = false`, plus
    `PRICE_TAX_NOTE = '+ applicable taxes'`;
  - `apps/web/components/pricing-section.tsx` and its test;
  - `apps/web/components/organizer/pay-card.tsx`;
  - `apps/api/src/config/*`: `STRIPE_AUTOMATIC_TAX` (boolean, default `false`);
  - `apps/api/src/integrations/stripe/stripe-payment.provider.ts`;
  - `apps/api/src/payments/checkout.service.ts`.

**Interfaces:**

- Consumes: `getPrice` (Task 7) and the checkout flow (Task 8).
- Produces:
  - Price validation also requires `taxBehavior === 'exclusive'`; `getPrice` returns `taxBehavior`;
  - `createCheckout` sends `automatic_tax: { enabled: true }` only when `STRIPE_AUTOMATIC_TAX=true`;
  - `amountChargedMinor` stores `amount_total` (tax included). The amount check still compares
    `amount_subtotal` to 1499.

- [ ] **Step 1: Failing tests:**
  - `pricing section shows C$14.99 + applicable taxes`;
  - `pay card shows the tax note`;
  - `checkout refuses a Price that is not tax_behavior exclusive` → 503 `payments_unavailable`;
  - `automatic_tax is sent only when STRIPE_AUTOMATIC_TAX=true`;
  - `a paid event with amount_total 1694 and amount_subtotal 1499 is fulfilled` (tax on top is fine);
  - `full refund is measured against amount_total`.
- [ ] **Step 2:** Implement. Run → PASS. The homepage copy change was decided by the founder
      2026-12-22.
- [ ] **Checkpoint.**

### Task 11: End to end, docs, final verification

**Files:**

- Create: `apps/web/e2e/organizer-payment.spec.ts`, `apps/api/src/payments/fake-checkout.controller.ts`.
  The controller:
  - is registered **only** when `APP_ENV=local` and `PAYMENTS_PROVIDER=fake`. Boot refuses `fake`
    anywhere else (Task 2);
  - serves `GET /test-only/fake-checkout/:sessionId`, a page with three buttons, plus
    `POST /test-only/fake-checkout/:sessionId {outcome: paid|declined|cancel}`;
  - requires the session cookie of the Payment's own purchaser, and the Origin check;
  - drives the webhook service through `FakePaymentProvider`, then redirects to the success or cancel
    URL.

  Its test: `fake checkout route is absent unless APP_ENV=local and PAYMENTS_PROVIDER=fake`, and
  `another organizer cannot complete someone else's fake checkout` → 404.

- Modify: `apps/web/playwright.config.ts` (start the API too, with the fake provider and Mailpit),
  `README.md` (sign-in with Mailpit, the feature flag, payments env), `.env.example` files,
  `docs/deployment.md` (env tables: `APP_ENV`, `ORGANIZER_APP_ENABLED`, Stripe and SES variables per
  environment), `repos/backlog/rallvo/mvp-requirements-map.md` (FR-101–103 → Existing, staging
  pending)

- [ ] **Step 1: E2E tests.** Read the magic link from Mailpit's API at
      `http://localhost:8025/api/v1/messages`.
  - Sign in as a new organizer → name step → create an outing → pay (`outcome=paid`) → the outing
    page shows "Paid".
  - `outcome=declined` → "Not paid" with "Card declined" in the history.
  - Cancel → back to draft, and paying again works.
  - A second organizer opening the first organizer's outing URL → "Not found".
- [ ] **Step 2:** Run `PLAYWRIGHT_PORT=3100 pnpm --filter @rallvo/web test:e2e` → all pass on mobile
      and desktop.
- [ ] **Step 3:** Run the full checks:
      `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm test:integration && pnpm build` → all pass.
      Run the bundle scan for `STRIPE_SECRET_KEY`, `sk_test_`, `whsec_` and `DATABASE_URL` in
      `apps/web/.next` → 0 matches.
- [ ] **Step 4: Manual, founder's Stripe test keys required.** **Pause here** until the founder puts
      keys in `apps/api/.env`. Then:
  1. run `stripe listen --forward-to localhost:3001/payments/stripe/webhook`;
  2. pay with 4242 4242 4242 4242 → paid;
  3. pay with 4000 0000 0000 0002 → declined;
  4. refund in the Dashboard → recorded, access unchanged.

  Record the results in the PR.

- [ ] **Step 5:** Run `/code-review high` and `multi-llm-review` (code) on the whole branch diff, and
      fix what holds up. Then present the diff and a proposed commit message for approval.

## Not in this plan (deliberately)

- **Feature-usage measurement** (the founder's "measure every feature" rule). Rallvo has no
  analytics or dashboard yet. Proposed: count "outings created", "checkouts started" and "outings
  paid" from the database in the first admin or reporting task. **Founder's call.**
- **CI E2E job** (Playwright with Mailpit and the fake Stripe provider). It is blocked, with the other
  CI expansion, on the earlier audit-gate decision. Until then E2E runs locally; unit and integration
  tests do run in CI (Task 1).
- **SES set-up in AWS.** The founder does it. Claude does not touch AWS.
