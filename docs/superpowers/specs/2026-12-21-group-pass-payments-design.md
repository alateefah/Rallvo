# Group Pass pricing and payments — spec

Status: **reviewed draft**: two review rounds by Codex and Claude (Gemini unavailable), awaiting founder approval. Date: 2026-12-21.

## Goal

Let a group buy a **Rallvo Group Pass** (C$14.99, one time) through Stripe-hosted Checkout, in a way that:

- never trusts the browser for price or for granting access;
- keeps payment records separate from the access they pay for (entitlements);
- lets later products (extended passes, subscriptions, resort-sponsored passes, bulk purchases,
  promotions, business plans) fit without rework, **without building any of them now**;
- cannot take a live payment anywhere except production, and only after the founder approves.

## The product

| Field        | Value                                                              |
| ------------ | ------------------------------------------------------------------ |
| Code         | `GROUP_PASS_7D`                                                    |
| Display name | Rallvo Group Pass                                                  |
| Price        | C$14.99                                                            |
| Currency     | CAD                                                                |
| Minor units  | 1499                                                               |
| Billing      | One-time payment, no automatic renewal                             |
| Duration     | Up to 7 days (see open question Q2)                                |
| Coverage     | One payment covers the whole group; invited participants never pay |

## What exists today, and what this depends on

The app has **no** accounts, sign-in, outings, groups or database models. A real Group Pass purchase
needs to know **who is buying** and **for which group**. So production fulfillment (granting access
after payment) has prerequisites that are separate features:

| #   | Prerequisite                                    | Why payments need it                                           |
| --- | ----------------------------------------------- | -------------------------------------------------------------- |
| P1  | Adult accounts and sign-in                      | Only a signed-in adult can start a purchase                    |
| P2  | Outing (group) lifecycle: create, start, expire | The pass is granted to an outing                               |
| P3  | Ownership and authorization                     | Only the outing's organiser may buy for it                     |
| P4  | Entitlement enforcement in outing features      | Paying must actually unlock something, and expiry must lock it |
| P5  | Terms of service, refund policy, privacy policy | Required before taking real money                              |
| P6  | Error reporting and alerting                    | Payment failures must be visible                               |

This spec therefore has two phases.

- **Phase 1 (buildable now): sandbox only.** Catalog, Stripe integration, environment guards, sandbox
  checkout, verified webhooks and payment records. No access is granted to anything.
- **Phase 2 (after P1–P4): production fulfillment.** Entitlements, purchaser authorization, refund handling
  that revokes access. Live mode only after P5–P6 and explicit approval.

## Architecture

```
          web (Vercel)                      API (AWS)                          Stripe
  ┌───────────────────────┐     ┌──────────────────────────────────┐   ┌──────────────┐
  │ Pricing section       │     │ catalog (domain, no Stripe)      │   │              │
  │ shows C$14.99 from    │     │ payments module                  │──▶│ Checkout     │
  │ @rallvo/shared catalog│     │   POST checkout (server prices)  │   │ Session      │
  │                       │────▶│   POST stripe webhook (signed)   │◀──│ webhooks     │
  │ success page = info   │     │ entitlements module (Phase 2)    │   └──────────────┘
  │ only, grants nothing  │     │   hasActiveEntitlement(outingId) │
  └───────────────────────┘     │ integrations/stripe (swappable)  │
                                └──────────────────────────────────┘
```

- **Catalog** lives in `packages/shared` as plain data: code, name, amount in minor units, currency,
  billing model and duration. The web app displays from it, so the price is shown consistently. The API
  uses it as the source of truth and **cross-checks the Stripe Price** against it before creating
  any session. The frontend never sends an amount, currency or Price ID, only a product code.
- **`integrations/stripe`** is the only code that imports the Stripe SDK. It sits behind a
  `PaymentProvider` interface (`createCheckout`, `verifyWebhook`, `retrieveCheckout`). The
  payments module depends on the interface, and tests use a fake.
- **Payments module** owns Checkout creation, webhook handling and the payment and refund records.
- **Entitlements module (Phase 2)** owns access. Outing features ask
  `hasActiveEntitlement(outingId, now)` and never look at payments or Stripe. An entitlement records its
  **source**: `purchase`, `partner`, `subscription`, `promo` or `complimentary`. Only `purchase` exists
  in Phase 2; the others are enum values reserved for later.

### Data model

Phase 1 adds the first real Prisma models. Phase 2 adds `Entitlement` once `Outing` exists.

- **Payment**:
  - `id`, `provider` (`stripe`), `productCode`, `livemode`, and `sandbox` (true in Phase 1).
  - `providerCheckoutSessionId` and `providerPaymentIntentId`, both nullable and unique.
  - `amountMinor`, the catalog price (1499), and `currency`.
  - `amountChargedMinor`, the amount actually charged, tax included (from `amount_total`). Refunds are
    compared against this.
  - `status`: one of `pending`, `paid`, `failed`, `expired`, `partially_refunded`, `refunded`.
  - `checkoutExpiresAt`, and `checkoutClosedAt` (set when the cancel page expires the session, so it is
    never handed out again).
  - `disputeStatus`: `none`, `open`, `won` or `lost`. It is kept apart from `status` so a dispute never
    fights with the payment state machine.
  - `reviewReason`: null, or why a person must look at it (amount mismatch, fulfillment refused). It is
    a flag, not a status: the payment keeps moving through its normal states while flagged.
  - `purchaserUserId` and `outingId` (both null in Phase 1), `createdAt`, `updatedAt`.
  - It stores no card details and no customer name, email or address. Stripe keeps those.
- **Refund**: `id`, `paymentId`, `providerRefundId` (unique), `amountMinor`, `status` (Stripe's), `createdAt`.
- **ProcessedWebhookEvent**: `providerEventId` (unique), `type`, `outcome` (`applied` | `ignored_foreign` |
  `ignored_out_of_order`), `processedAt`. Used for de-duplication and audit.
- **Entitlement (Phase 2)**: `id`, `outingId`, `productCode`, `source`, `sourceRef` (e.g. payment id;
  unique per source), `startsAt`, `endsAt`, `suspendedAt`, `revokedAt`, `revokedReason`.

### Checkout flow

1. **Who can start one.**
   - Phase 2: a signed-in organiser of the outing, through `POST /payments/checkout`
     `{ productCode, outingId }`.
   - Phase 1 (sandbox): the browser never calls the API directly. A Next.js **server** route handler
     (`/api/sandbox/checkout`, local and staging builds only) forwards the request with
     `PAYMENTS_SANDBOX_TOKEN`. That token is a server-only variable, never `NEXT_PUBLIC_*`, and is set
     only in the local and staging environments.
2. The API looks up the product in the catalog and reads the Price ID for **this environment** from
   config. It retrieves the Price from Stripe and checks that `unit_amount === 1499`,
   `currency === "cad"`, `type === "one_time"`, `active` is true, and that `livemode` matches the
   environment. It refuses the request if any check fails.
3. **No double purchase (Phase 2).** Refuse if the outing has an active entitlement, **or** any Payment
   for it is `pending`. That covers both an open session and a completed session still waiting for a
   delayed payment. If the pending Payment's session is still open (`checkoutExpiresAt` in the future
   and `checkoutClosedAt` null), return that session's URL instead. This is enforced by a partial unique
   index on `outingId` where `status = 'pending'`. Phase 1 has no outing, so there is no reuse rule; the
   rate limit applies instead.
4. **Order of writes:**
   1. Insert the Payment as `pending`, with a null session id.
   2. Create the Checkout Session with `mode: payment`, one line item, quantity 1, the Price ID,
      `client_reference_id = paymentId`, metadata `{ paymentId, productCode, appEnv }`, and
      `expires_at = now + 30 min`.
      - `success_url` is `<web>/checkout/success?payment=<paymentId>`.
      - `cancel_url` is `<web>/checkout/cancelled?payment=<paymentId>`.
      - The idempotency key is `checkout:<paymentId>`.
   3. Save the session id and `checkoutExpiresAt`.

   If step 2 fails, set the Payment to `failed` straight away. A sweep also fails any `pending` Payment
   with no session id that is older than 5 minutes, so nothing blocks an outing for ever. If step 3
   fails, the webhook still finds the Payment through `client_reference_id`.

5. **Success page:** it only says "Payment received — we're confirming it". **It grants nothing.**
6. **Cancel page:** returning to `cancel_url` does **not** end the session, which Stripe keeps payable
   until `expires_at`.
   - The page calls `POST /payments/checkout/:paymentId/cancel`. This is gated like checkout: the sandbox
     token through the server route in Phase 1, the signed-in purchaser of that Payment in Phase 2.
   - It acts only on a `pending` Payment whose session is open. It calls `sessions.expire` and sets
     `checkoutClosedAt`.
   - If the payer had in fact paid in another tab, `expire` fails and the webhook decides. The Payment
     becomes `expired` only when the `checkout.session.expired` event arrives.

### Webhook flow

`POST /payments/stripe/webhook` takes the raw body (Nest `rawBody: true`), and its signature is
checked with the environment's webhook secret.

- Invalid or missing signature → 400, nothing recorded.
- Already-processed event id → 200, no action.
- In one database transaction, insert `ProcessedWebhookEvent` and apply the change. The unique key
  makes a duplicate delivery processed at the same moment fail cleanly and return 200.
- **Finding the Payment:**
  - Checkout events use `client_reference_id`.
  - Refund, charge and dispute events use `payment_intent` on the stored Payment. If no Payment has that
    payment intent yet (the event arrived before `checkout.session.completed`), the API asks Stripe
    for the Checkout Session of that payment intent (`checkout.sessions.list({ payment_intent })`) and
    uses its `client_reference_id`.
- **Foreign events.** Only an event that is **positively** not ours is acknowledged and ignored
  (`ignored_foreign`, 200): `event.livemode` does not match the environment, or the resolved session's
  `metadata.appEnv` is another environment, or it has no Rallvo metadata (e.g. a `stripe trigger`
  fixture). An event that should be ours but cannot be matched yet returns **500, unrecorded**, so
  Stripe retries it (for up to 3 days); repeated failures are logged as errors. Recommended: one Stripe
  Sandbox for local and a separate one for staging, so foreign events are rare.
- **Payment state machine.** Stripe does not guarantee event order, so the status only moves forward:

  | From                 | Allowed to                                        |
  | -------------------- | ------------------------------------------------- |
  | `pending`            | `paid`, `failed`, `expired`                       |
  | `failed`             | `paid` (a delayed payment that succeeds on retry) |
  | `expired`            | `paid` (paid in another tab just before expiry)   |
  | `paid`               | `partially_refunded`, `refunded`                  |
  | `partially_refunded` | `refunded`                                        |
  | `refunded`           | none (terminal)                                   |

  Anything else is a no-op, recorded as `ignored_out_of_order`. A late `completed` never overrides
  `refunded`, and a late `expired` never overrides `paid`. Refunds and disputes are always recorded,
  whatever the status; only the status change is subject to the table.

- Events handled:
  - `checkout.session.completed`: store `payment_intent` and `amountChargedMinor`. If
    `payment_status === "paid"` → `paid`. If it is `"unpaid"` (a delayed method), it stays `pending`.
  - `checkout.session.async_payment_succeeded` → `paid`; `checkout.session.async_payment_failed` → `failed`.
  - `checkout.session.expired` → `expired`.
  - `refund.created` / `refund.updated` (and `charge.refunded` as a backstop): upsert the Refund with
    its own status. The status is then recomputed from the **sum of `succeeded` refunds** against
    `amountChargedMinor`: equal → `refunded`, more than 0 → `partially_refunded`. Pending, failed and
    cancelled refunds count for nothing.
  - `charge.dispute.created` → `disputeStatus = open` (Phase 2: suspend the entitlement).
    `charge.dispute.closed` → `won` (Phase 2: lift the suspension) or `lost` (Phase 2: revoke).
- **Amount check (checkout events only):** compare `amount_subtotal` with `amountMinor` and `currency`
  with `cad`. Use `amount_subtotal`, not `amount_total`, because tax may be added (Q1). On a mismatch,
  set `reviewReason`, log an error, return 200, and **grant nothing** (Phase 2), whatever the status. A
  person resolves it, usually with a refund, which the state machine accepts as normal.
- **Phase 2 fulfillment:** when a Payment becomes `paid`, re-check that:
  - the outing still exists and is not expired;
  - the purchaser still organises it;
  - there is no `reviewReason`;
  - in production, both `event.livemode` and `Payment.livemode` are true.

  If all pass, create the Entitlement once (unique `sourceRef`). If not, set `reviewReason` and grant
  nothing; a person refunds (Q3). A full refund revokes the entitlement (Q3).

- Logs record event ids, types and Payment ids only. Never payloads, emails or names.

### Environment safety

| Setting                    | Local / staging                                           | Production                               |
| -------------------------- | --------------------------------------------------------- | ---------------------------------------- |
| `APP_ENV`                  | `local` / `staging`                                       | `production`                             |
| `STRIPE_SECRET_KEY`        | `sk_test_…` or `rk_test_…`                                | `sk_live_…` / `rk_live_…` after approval |
| `STRIPE_WEBHOOK_SECRET`    | from that environment's endpoint                          | from the production endpoint             |
| `STRIPE_PRICE_GROUP_PASS`  | test-mode Price ID                                        | live-mode Price ID                       |
| `PAYMENTS_LIVE_ENABLED`    | must be unset or `false`                                  | `true` only after founder approval       |
| `PAYMENTS_SANDBOX_ENABLED` | `true` to enable the sandbox flow                         | must be unset or `false`                 |
| `PAYMENTS_SANDBOX_TOKEN`   | API, and the web server route only (never `NEXT_PUBLIC_`) | unset                                    |

The API **refuses to start** when (from config and key prefixes only; no network call at boot):

- it has a live key (`sk_live_` or `rk_live_`) and `APP_ENV` is not `production`;
- it has a live key and `PAYMENTS_LIVE_ENABLED` is not `true`;
- `PAYMENTS_LIVE_ENABLED` is `true` but the key is a test key or `APP_ENV` is not `production`;
- `APP_ENV` is `production` and `PAYMENTS_SANDBOX_ENABLED` is `true`;
- the key has an unknown prefix.

**Price check.** The Price's `livemode` and amount are checked on each checkout, not at boot. If
Stripe is down or the Price is wrong, **payments** report as unavailable (a 503 from checkout and a
`payments` entry in the health output). The rest of the API keeps running.

**Sandbox access.** Phase 1 has no users, so the sandbox endpoints (checkout and cancel) are protected
on the API side as well as by Vercel's login on staging:

- they require the `PAYMENTS_SANDBOX_TOKEN` header, which only the Next.js server route attaches (see
  Checkout flow, step 1);
- they are rate limited (5 per minute per IP);
- they do not exist at all when `PAYMENTS_SANDBOX_ENABLED` is not `true`.

**Production with a test key.** Production may start with a test key only while
`PAYMENTS_LIVE_ENABLED` is not `true` (before launch). Sandbox endpoints are disabled there, and
fulfillment requires `livemode`, so a test payment can never grant production access.

Secrets exist only in API config: never in the web app, never as `NEXT_PUBLIC_*`, never logged. Startup
logs may say "Stripe: test mode", never the key. Test and live IDs are separate variables in separate
environments. No credential is copied from any other project.

## Phase 1 scope (what would be built after approval)

1. Catalog in `packages/shared` with the Group Pass. A test fails if the displayed and charged values ever differ.
2. Config validation and the environment guards above, with tests for every refusal case.
3. `integrations/stripe` provider plus a fake provider for tests.
4. Payments module: checkout endpoint (sandbox only, behind `PAYMENTS_SANDBOX_ENABLED`, unavailable in
   production), webhook endpoint, Payment / Refund / ProcessedWebhookEvent models and the first migration.
5. Tests (Jest, Stripe-signed test payloads generated locally, local Postgres):
   - successful payment;
   - declined payment (stays `pending` until the session expires; then `expired`);
   - session creation fails → Payment `failed`; stale session-less `pending` rows are swept;
   - cancel page calls `sessions.expire`; status changes only when the `expired` event arrives;
   - a payment completed after the cancel page was visited still ends `paid`;
   - invalid signature;
   - repeated delivery, sequential and concurrent;
   - delayed confirmation (unpaid → async succeeded / failed);
   - full and partial refunds against the charged amount (tax included); pending or failed refunds do not count;
   - refund or dispute arriving before `completed` is matched through Stripe; if unmatched → 500 (retried), not dropped;
   - events out of order (late `completed` after `refunded`, late `expired` after `paid`) are no-ops;
   - foreign-environment, livemode-mismatched and fixture events return 200 and change nothing;
   - dispute created → `open`; closed → `won` / `lost`;
   - amount mismatch sets `reviewReason`, and a later refund still moves the status;
   - every boot refusal combination, including `rk_live_` and live-enabled with a test key;
   - sandbox endpoints without a token → 401; with sandbox disabled → 404; the token never appears in the web bundle;
   - a frontend-supplied price is ignored;
   - Price `livemode` mismatch refused;
   - the success page grants nothing.
6. A manual test-mode run with the Stripe CLI (`stripe listen` / `stripe trigger`). **This needs the
   founder's test credentials, and work pauses there.**
7. A website pricing section with an honest early-access call to action. It needs a mockup first, approved
   before it is built, and takes no payment on the public site.

**Out of scope:** entitlements and purchaser authorization (Phase 2), every product other than
`GROUP_PASS_7D`, coupons, Stripe Tax set-up (pending Q1), customer portal, invoices and receipts beyond
Stripe's own.

## Open questions (founder's call)

- **Q1 Tax:** is C$14.99 tax-inclusive or is GST/HST added at checkout? This decides the Stripe Price
  settings and whether the site says "C$14.99" or "C$14.99 + tax".
- **Q2 Seven days from when:** from purchase, from the outing's start date, or from first use? Can an unused
  pass be refunded?
- **Q3 Refunds:** does a full refund end the group's access straight away? What about partial refunds?
- **Q4 Sandbox checkout on staging:** should the sandbox flow be reachable on `staging.rallvo.com`
  behind Vercel authentication, or only locally?

## Appendix: Stripe set-up (founder performs; no credentials are shared with Claude)

1. Create a **new, separate Stripe account for Rallvo** at https://dashboard.stripe.com/register
   (or _Account menu → New account_ if you already have a Stripe login). Use Rallvo's business details
   and country **Canada** so CAD settles without conversion. Do not reuse another project's account or keys.
2. Stay in **Test mode** (toggle top right), or create a **Sandbox** under _Sandboxes_.
3. _Product catalog → Add product_: name "Rallvo Group Pass", one-time price **14.99 CAD**, tax behaviour
   as decided in Q1. Copy the **Price ID** (`price_…`).
4. _Developers → API keys_: create a **restricted key** with write access to Checkout Sessions, read access
   to Prices, and read access to Charges, Refunds and Events. Keep it in a password manager.
5. **Local webhooks:** install the Stripe CLI, then run `stripe login`, then
   `stripe listen --forward-to localhost:3001/payments/stripe/webhook`. It prints a `whsec_…` secret
   for local use only. Recommended: create **two Sandboxes**, "Rallvo local" and "Rallvo staging", so
   local experiments never reach the staging webhook.
6. **Staging webhook:** _Developers → Webhooks → Add endpoint_
   `https://api.staging.rallvo.com/payments/stripe/webhook` with the events listed above. Copy its
   signing secret into the staging secret store, not into GitHub or Vercel.
7. Put the values into `apps/api/.env` locally (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`,
   `STRIPE_PRICE_GROUP_PASS`, plus `APP_ENV=local` and `PAYMENTS_SANDBOX_ENABLED=true`). The repository will only ever contain an `.env.example` with placeholders.
8. **Live mode** comes later and separately: activate the account, create the live product and price, a
   live restricted key and a production webhook endpoint. All of it is stored only in production secrets,
   after explicit approval.
