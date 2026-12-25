# Phase 2b: notification readiness Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Approved adults and the organizer can set up Rallvo notifications on their device, send
themselves a test and confirm it arrived; managers see Ready / Not confirmed / Unavailable per adult.

**Architecture:** A `push` integration module (`webpush` via the `web-push` package, or `fake`)
behind a provider token, a `notifications` domain module in the API with guest and organizer
controllers sharing one service, and a web service worker, manifests and a "Notifications" card
driven by a pure state function.

**Tech Stack:** NestJS 11, Prisma 6 / Postgres 17, `web-push` 4.x, Next.js 15 / React 19, Jest,
Supertest, Playwright + axe.

**Spec:** `docs/superpowers/specs/2026-12-25-phase-2b-notification-readiness-design.md` (read it;
all copy, codes and limits come from it verbatim).

## Global Constraints

- Node 26, pnpm 9 (never npm or yarn). Never run `pnpm build` in the main folder.
- NestJS layout: no types in service/controller files; request DTOs are `class-validator` classes
  in `dto/`; pure logic in `domain/`; integrations in `src/integrations/<name>` with `dto/`.
- Copy never uses "safe", "tracked", "guaranteed", "found", "monitor", or promises delivery.
- Notification text: title `Rallvo`, body `Test notification. Open Rallvo to confirm it arrived.`
  Nothing else in the payload but `{ kind: 'test', url }`.
- Endpoint allowlist: `https:` only, no explicit port, host equal to or ending in
  `fcm.googleapis.com`, `.push.services.mozilla.com`, `.notify.windows.com`,
  `web.push.apple.com`, `.push.apple.com` (bare names match exactly; dotted ones match as suffix).
  Endpoint ≤ 1,024 chars; `p256dh` exactly 87 and `auth` exactly 22 base64url chars.
- Error codes: `invalid_subscription` 400, `no_subscription` 409, `test_not_sent` 409,
  `subscription_gone` 409, `push_failed` 502, `too_many_tests` 429, plus the 2a `group_closed` 409 (reuse `groupClosed()` unchanged)
  and 2a guest-session errors.
- Limits: 5 tests per person (`outingId` + `memberId` or `organizer`) per 15 min, counted only
  when a subscription exists (after the `no_subscription` check); 30 requests per 15 min per IP on
  all notification routes via a `NOTIFY_THROTTLE` constant that overrides **both** registered
  throttlers (`THROTTLER_IP` and `THROTTLER_EMAIL`), like 2a's `JOIN_THROTTLE`.
- Send: TTL 300 s, urgency `high`, `aes128gcm`, 10 s timeout; no network call inside a DB
  transaction.
- Logs never contain endpoint, keys or payload.
- Every DB write locks the outing row `FOR UPDATE` and re-reads under the lock (2a pattern via
  `GroupService.lockOuting`).
- Readiness is open only when the 2a setup state has `closedReason === null`.
- Plain guests never receive anyone's `notifyStatus`: `toGroupResponse` adds it only when the
  actor is a manager, and the guest read maps adults to explicit `{ id, displayName, role,
approvedAt }` objects.
- Module wiring: `GroupModule` imports `PushModule` (for `publicKey()`); `NotificationsModule`
  imports `GroupModule` and `PushModule`. `toNotificationsSelf(row, publicKey)` is a pure domain
  function in `group/domain/`, so GroupModule never depends on NotificationsModule.
- Never read or print `apps/api/.env`, `packages/database/.env`, `apps/web/.env.local`.

## Review Focus

1. A co-organizer's guest cookie on `/outings/:id/notifications/*` without an organizer session →
   401, never acting as the organizer.
2. Re-saving the same endpoint (browser re-subscribe) keeps `ready`.
3. Look-alike push hosts (`fcm.googleapis.com.evil.test`, `evilfcm.googleapis.com`, IPs, ports) are
   rejected.
4. A test racing a remove/leave: the post-send write must not resurrect a deleted subscription.
5. A plain guest's `GuestOutingResponse` contains no `notifyStatus` anywhere.

---

### Task 1: Schema, shared types and config

**Files:**

- Modify: `packages/database/prisma/schema.prisma`
- Create: `packages/database/prisma/migrations/20261225180000_phase_2b_notify/migration.sql`
- Modify: `packages/shared/src/index.ts`
- Modify: `apps/api/src/config/configuration.ts`, `env.validation.ts` and their specs,
  `apps/api/.env.example`
- Test: `apps/api/test/partial-index.e2e-spec.ts`

**Interfaces — Produces:**

- Prisma: `enum NotifyStatus { not_confirmed ready unavailable }`; `Member.notifyStatus`
  (default `not_confirmed`), `Member.notifyConfirmedAt DateTime?`; `Outing.organizerNotifyStatus`,
  `Outing.organizerNotifyConfirmedAt`; `model PushSubscription { id String @id @default(uuid());
outingId; memberId String?; endpoint String; p256dh String; auth String; createdAt
@default(now()); testSentAt DateTime? }` with relations to Outing and Member (`onDelete:
Cascade` on member) and `@@index([outingId])`.
- Migration adds partial unique indexes `push_subscription_one_per_member` on
  `("outingId","memberId") WHERE "memberId" IS NOT NULL` and `push_subscription_one_organizer` on
  `("outingId") WHERE "memberId" IS NULL`.
- Shared: `NOTIFY_STATUSES = ['not_confirmed','ready','unavailable'] as const`,
  `type NotifyStatusValue`; `interface NotificationsSelf { status: NotifyStatusValue;
confirmedAt: string | null; endpoint: string | null; testSent: boolean; publicKey: string }`;
  `interface ManagedAdult extends GroupAdult { notifyStatus: NotifyStatusValue }`;
  `GroupResponse.adults: ManagedAdult[]`, `GroupResponse.organizerNotifyStatus: NotifyStatusValue`,
  `GroupResponse.self: NotificationsSelf | null`; `GuestOutingResponse.notifications:
NotificationsSelf | null` (its `adults` stays `GroupAdult[]`).
- Config key `push: { provider: 'webpush' | 'fake'; vapidPublicKey?: string; vapidPrivateKey?:
string; vapidSubject?: string }`. Env: `PUSH_PROVIDER` (default `fake` when `APP_ENV` is
  `local`, else `webpush`), `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.
- Validation problems (exact strings): `PUSH_PROVIDER must be webpush or fake`;
  `PUSH_PROVIDER=fake is only allowed when APP_ENV=local`;
  `VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT are required when PUSH_PROVIDER=webpush`;
  `VAPID_SUBJECT must start with mailto: or https://`.

- [ ] Write failing tests: env validation (each message above; default provider per `APP_ENV`);
      configuration maps the four vars; partial-index test inserts two organizer rows / two rows for
      one member and expects unique violations, while two different members succeed.
- [ ] Run them, see RED.
- [ ] Implement schema, a hand-written migration SQL (never `prisma migrate dev`; check it with
      `prisma migrate diff` against the schema), shared types, config.
- [ ] Add the 3 VAPID vars and `PUSH_PROVIDER` to `.env.example` with empty values and a comment.
- [ ] Fix compile errors the new required `GroupResponse`/`GuestOutingResponse` fields cause with
      placeholders: `notifyStatus: 'not_confirmed'` on managed adults only, `organizerNotifyStatus:
'not_confirmed'`, `self: null`, `notifications: null`; guest read maps adults to the four
      explicit fields. Task 3 fills them properly.
- [ ] `pnpm --filter @rallvo/api test`, `test:integration`, `typecheck` all GREEN. Do not commit.

### Task 2: Push integration module and domain checks

**Files:**

- Create: `apps/api/src/integrations/push/` — `push-provider.ts` (token `PUSH_PROVIDER` + interface),
  `push.module.ts`, `webpush.provider.ts`, `fake-push.provider.ts`, `dto/push-target.dto.ts`,
  `dto/push-result.dto.ts`, `dto/push-config.dto.ts`, `push.constants.ts` (TTL, timeout, dummy
  public key), specs.
- Create: `apps/api/src/notifications/domain/endpoint.ts` (+ spec)
- Modify: `apps/api/package.json` (add `web-push` ^4.0.0 and its types if not bundled)

**Interfaces — Produces:**

- `interface PushTarget { endpoint: string; p256dh: string; auth: string }`.
- `type PushResult = { kind: 'sent' } | { kind: 'gone' } | { kind: 'failed'; statusCode: number | null }`.
- `interface PushProvider { send(target: PushTarget, payload: string): Promise<PushResult>;
publicKey(): string }`.
- `FakePushProvider` keeps `sent: { target: PushTarget; payload: string }[]`, returns `sent`, has
  `nextResult(r: PushResult)` for tests; `publicKey()` returns `FAKE_VAPID_PUBLIC_KEY` (a valid
  65-byte uncompressed P-256 point, base64url, generated once and pasted as a constant).
- `WebPushProvider` calls `webpush.sendNotification` with `{ vapidDetails, TTL: 300, urgency:
'high', contentEncoding: 'aes128gcm', timeout: 10000 }`; 201/200/202 → `sent`, 404/410 → `gone`,
  anything else (including thrown network errors) → `failed` with the status code or null. It
  never logs the endpoint.
- `validateSubscription(input: { endpoint: unknown; p256dh: unknown; auth: unknown }): PushTarget | null`
  in `notifications/domain/endpoint.ts`, applying the Global Constraints allowlist and lengths.

- [ ] Failing tests: allowlist accepts `https://fcm.googleapis.com/fcm/send/x`,
      `https://updates.push.services.mozilla.com/wpush/v2/x`, `https://wns2-par02p.notify.windows.com/w/?token=x`,
      `https://web.push.apple.com/x`, `https://api.push.apple.com/x`; rejects `http://fcm.googleapis.com/x`,
      `https://fcm.googleapis.com:8443/x`, `https://fcm.googleapis.com.evil.test/x`,
      `https://evilfcm.googleapis.com/x`, `https://1.2.3.4/x`, `https://[::1]/x`, a 1,025-char URL,
      wrong key lengths, non-base64url keys, non-strings. Provider mapping tests mock `web-push`.
- [ ] RED, implement, GREEN (`pnpm --filter @rallvo/api test`, `typecheck`, `lint`). Do not commit.

### Task 3: Notifications API

**Files:**

- Create: `apps/api/src/notifications/` — `notifications.module.ts`, `notifications.service.ts`,
  `guest-notifications.controller.ts`, `organizer-notifications.controller.ts`,
  `notifications-exceptions.ts`, `notifications.constants.ts` (`NOTIFY_THROTTLE`), `test-limiter.ts`
  (+ spec), `dto/save-subscription.dto.ts`, `dto/notify-owner.dto.ts`
- Modify: `apps/api/src/app.module.ts`; `apps/api/src/group/group.module.ts` (import
  `PushModule`); `apps/api/src/group/group.service.ts` (`endMembership` **and** `removeMember`
  delete the member's PushSubscription in the same tx; `loadGroup` includes the organizer's
  subscription and members' statuses and builds `self` with `toNotificationsSelf` and the
  provider's `publicKey()` when the actor is the organizer); `group/domain/to-notifications-self.ts`
  (+ spec, pure); `group/domain/to-group-response.ts`
  (`ManagedAdult`, `organizerNotifyStatus`, `self`); `group/guest-access.service.ts`
  (`notifications` for approved, open groups; plain `adults` without status).
- Test: `apps/api/test/notifications.e2e-spec.ts`

**Interfaces:**

- Consumes: `GroupService.lockOuting`, 2a setup-state and guest-session resolution
  (`GuestSessionsService.resolve`), `AuthService.authenticate`/the existing organizer session guard,
  `PUSH_PROVIDER`, `validateSubscription`.
- Produces: `type NotifyOwner = { kind: 'organizer'; outingId: string } | { kind: 'member';
outingId: string; memberId: string }`; `NotificationsService.save(owner, dto)`,
  `.test(owner)`, `.confirm(owner)`, `.unavailable(owner)`, `.self(tx, owner): NotificationsSelf`.
- Routes (guest): `PUT /v1/guest/outings/:id/notifications/subscription`, `POST .../test`,
  `POST .../confirm`, `POST .../unavailable` — all 204. Owner resolved from the guest cookie:
  approved member, live session, else the 2a guest errors.
- Routes (organizer): same four under `/v1/outings/:id/notifications/...`, organizer session only
  (401 no session, 404 not owner); never the co-organizer path of `GroupActorGuard`.
- Both behind `OrganizerAppEnabledGuard`, the Origin check, and `@Throttle` 30 / 15 min per IP.

Behaviour (from the spec): open only when `closedReason === null` else `group_closed`; save same
endpoint → keys updated, status/testSentAt kept; different endpoint → replace, `not_confirmed`,
`testSentAt` null, `notifyConfirmedAt` null; test: read subscription under lock (409 `no_subscription`)
→ limiter check (429) → commit → `provider.send` with payload
`{"kind":"test","url":"/g/<id>"}` (guest) or `"/outings/<id>"` (organizer) → second tx: lock,
re-read the subscription by id **and** endpoint; if still there, `sent` sets `testSentAt`, `gone`
deletes it and sets `not_confirmed` then 409 `subscription_gone`; `failed` → 502 `push_failed`;
confirm needs `testSentAt` (409 `test_not_sent`) → `ready` + `confirmedAt`; unavailable deletes the
subscription, sets `unavailable`, clears `confirmedAt`. Logs per spec.

- [ ] Failing integration tests: each route for organizer and guest happy path; co-organizer
      cookie without organizer session on organizer routes → 401 and the organizer's status unchanged;
      other outing's organizer → 404; pending/declined/removed/left/expired guest → 2a errors; unpaid
      and ended outings → `group_closed`; invalid subscription → 400; same endpoint keeps `ready`;
      new endpoint resets; confirm before test → 409; fake `gone` → 409 and row deleted; fake `failed`
      → 502; 6th test in 15 min → 429 and replacing the subscription doesn't reset it; five
      `no_subscription` calls don't use the allowance; the 6th notification call from one IP is not
      429 (both throttlers overridden); remove and leave
      delete the subscription; a plain guest's GET response has no `notifyStatus` key anywhere;
      co-organizer `manage.adults` and organizer `GroupResponse.adults` carry it; `self` is set for the
      organizer and null in a co-organizer's `manage`.
- [ ] RED, implement, GREEN (`test`, `test:integration`, `typecheck`, `lint`). Do not commit.

### Task 4: Service worker, manifests and icons

**Files:**

- Create: `apps/web/public/sw.js`; `apps/web/public/icons/icon-192.png`, `icon-512.png`,
  `apple-touch-icon.png` (180) rendered from `app/icon.svg` (render with Playwright's Chromium in a
  scratch script; commit only the PNGs); `apps/web/app/manifest.webmanifest/route.ts` (organizer);
  `apps/web/app/(guest)/g/[outingId]/manifest.webmanifest/route.ts`; `apps/web/lib/manifest.ts`
  (pure builder + test); `apps/web/lib/push-client.ts` (register SW, subscribe, getSubscription
  endpoint, support detection; + test).
- Modify: `apps/web/next.config.*` headers for `/sw.js` (`Cache-Control: no-cache`,
  `Service-Worker-Allowed: /`); guest `g/[outingId]` page metadata `manifest` link and organizer
  layout `manifest`; `icons.apple` metadata.

**Interfaces — Produces:**

- `buildManifest({ startUrl, scope }): object` — `name`/`short_name` `Rallvo`,
  `display: 'standalone'`, colours from Gallery tokens (`cream` background, `ink` theme), icons
  192/512 `image/png`.
- `detectPushSupport(nav, win): 'ios_needs_home_screen' | 'unsupported' | 'supported'` and
  `permission(): 'default'|'granted'|'denied'`; `subscribe(publicKey): Promise<{ endpoint, p256dh,
auth }>`; `currentEndpoint(): Promise<string | null>`. SW registered lazily on first call.
- `sw.js`: `push` → shows the spec's title/body with `tag: 'rallvo-test'` and `data.url` only when
  `kind === 'test'`; `notificationclick` → close, focus a client whose path equals `url` or
  `openWindow(url)`, only for same-origin paths starting `/g/` or `/outings`.

- [ ] Failing tests: manifest builder output; guest manifest route rejects a non-UUID (404) and
      sets `start_url`/`scope` `/g/<id>`; organizer manifest `/outings`; support detection for iOS
      Safari (non-standalone, no PushManager), iOS standalone with PushManager, desktop Chrome,
      a browser without serviceWorker; sw.js logic tested by loading it into a fake `self` in Jest.
- [ ] RED, implement, GREEN (`pnpm --filter @rallvo/web test`, `typecheck`, `lint`). Do not commit.

### Task 5: The Notifications card and manager badges

**Files:**

- Create: `apps/web/components/notifications/notifications-card.tsx` (+ test),
  `apps/web/lib/notify-card-state.ts` (+ test), `apps/web/lib/notifications-api.ts`.
- Modify: `components/guest/guest-status.tsx` (passes its `load` refetch down) and
  `components/guest/guest-group.tsx` (card below the outing card, `onChanged` = that refetch),
  `components/organizer/group/group-section.tsx` (card above Adults, organizer only, from
  `group.self`), `components/organizer/group/adults-list.tsx` (badges + count line + note),
  `lib/outing-errors.ts` (messages for the new codes), `testing/group.ts` fixtures.

**Interfaces:**

- `notifyCardState({ support, permission, self, localEndpoint, awaitingAnswer, saidNo }):
'ios_home_screen' | 'unsupported' | 'blocked' | 'not_set_up' | 'other_device' | 'send_test' |
'awaiting_answer' | 'didnt_arrive' | 'ready' | 'ready_other_device' | 'unavailable'` (the spec's
  states 1–8; state 9 is dropped because `publicKey` is always set).
- `NotificationsCard({ who: 'guest' | 'organizer', outingId, self, onChanged })` — calls the Task 3
  routes, then `onChanged()` to refetch. Saves a subscription only on button taps.
- Badge copy: `Ready` (teal tint), `Not confirmed`, `Unavailable` (neutral). Count line:
  `Notifications: {r} ready, {n} not confirmed, {u} unavailable.` Note: `Ready means a test arrived
on that person's device. It doesn't mean every notification will.` The organizer row counts.
- All card copy verbatim from the spec. 429 copy: `Too many tests. Wait a few minutes and try again.`

- [ ] Failing tests: every state from its inputs; each button calls the right route; "It didn't
      arrive" shows the tips and Send another test; organizer iPhone copy adds "Sign in here in Safari
      first."; badges and count from a fixture; a guest view renders no badges.
- [ ] RED, implement, GREEN (web `test`, `typecheck`, `lint`). Do not commit.

### Task 6: e2e, staging infra and docs

**Files:**

- Create: `apps/web/e2e/notification-readiness.spec.ts`
- Modify: `infra/envs/staging/secrets.tf` (add `VAPID_PRIVATE_KEY`), `main.tf` (secret into the
  app container; `PUSH_PROVIDER=webpush`, `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT` from new variables),
  `variables.tf`, `terraform.tfvars` (public key placeholder empty is not allowed — add the
  variable with no default and a comment that the founder fills it), `tests/staging.tftest.hcl`
  (secret counts/names), `docs/DESIGN.md` §9 row.

**Steps:**

- [ ] Budgets: the existing specs hand-budget the per-IP sign-in (20 / 15 min) and join throttles
      (see `group-onboarding.spec.ts`). Reuse that spec's organizer sign-in where possible, keep the
      new spec Chromium-only, and write the totals across all Playwright projects in a comment.
- [ ] e2e (Chromium, API with `PUSH_PROVIDER=fake`): `addInitScript` grants notification
      permission and stubs `PushManager.prototype.subscribe`/`getSubscription` to return a fixed
      endpoint `https://fcm.googleapis.com/fcm/send/e2e-<n>` with valid-length keys. Flow: organizer
      creates and pays an outing, makes a link; guest joins, is approved; guest card → Turn on → Send
      a test → It arrived → organizer sees `Ready` and the count; a second guest taps "I can't get
      Rallvo notifications" → organizer sees `Unavailable`; axe on each card state reached.
- [ ] Merge gate, written into `docs/DESIGN.md` §9 and the PR body: before this merges to
      `staging`, the founder generates the VAPID pair, fills `rallvo/staging/VAPID_PRIVATE_KEY`, sets
      the public key and subject variables and applies Terraform; otherwise the staging API fails at
      start-up.
- [ ] `terraform fmt -check` and `terraform test` in `infra/envs/staging` (local only, no backend,
      no plan/apply).
- [ ] Full CI mirror in the Rallvo-landing worktree (`sync-e2e.sh`): audit, db:generate,
      format:check, lint, typecheck, test, test:integration, build, Playwright. Do not commit.
