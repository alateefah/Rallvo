# Phase 4: urgent alerts and connectivity — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development
> (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use
> checkbox (`- [ ]`) syntax for tracking.

**Goal:** Urgent alerts (FR-206) and connectivity (FR-207/208) on the Phase 3 "Right now"
dashboard, behind `URGENT_ALERTS_ENABLED`.

**Architecture:** A new `AlertsService` in the existing `apps/api/src/coordination` module reuses
`CoordinationService`'s lock-recheck-write transaction (made public, with a limiter parameter) and
its read; pure rules live in `coordination/domain/alert-*.ts`. Push goes through the existing
`CoordinationPushService`, extended for alert kinds, delivery rows and a membership re-check. A
public receipt route records the service worker's "shown" report. On the web, the dashboard gains
alert components, faster polling during an alert, online/offline handling and a persisted waiting
list (`useOutbox`) for ordinary taps.

**Tech stack:** NestJS 11, Prisma 6 / Postgres 17, Next.js 15 / React 19, Jest + Testing Library,
Supertest, Playwright + axe. pnpm only.

**Spec:** `docs/superpowers/specs/2026-12-26-phase-4-alerts-connectivity-design.md` (binding; read
it before each task). Phase 3 spec: `docs/superpowers/specs/2026-12-25-phase-3-coordination-design.md`.

## Global Constraints

- NestJS layout: no types, DTOs or interfaces declared inside `*.service.ts` / `*.controller.ts`;
  request DTOs are `class-validator` classes in `dto/`; pure logic in `domain/` with no Nest or
  Prisma imports; large constants in their own file.
- Optional DTO fields use `@ValidateIf((_, v) => v !== undefined)` (as Phase 3), never
  `@IsOptional` (JSON `null` must be a 400, not a 500).
- Copy never contains: safe, tracked, guaranteed, found, monitor (web `BANNED_COPY` tests apply to
  every new string). No copy says a person saw/read/received a notification, or that Rallvo
  contacts anyone.
- Push payloads and logs contain no child names, outing names, notes, places or tokens. Logs are
  `{ event, outingId, kind? }` plus counts.
- Exact values: alert note ≤ 140 (`QUESTION_TEXT_MAX`), place ≤ 60 (`PLACE_MAX`), staff note ≤ 60,
  3 alerts per person per 15 min, 20 alert writes per minute per participant, closed alerts visible
  60 min, pending delivery counts as failed after 2 min, polling 2000 ms with an open alert else
  5000 ms, waiting-list items dropped after 30 min, receipt route capped at 600 per minute per API instance (in-memory, not per IP: receipts arrive through the website's server).
- Order on raise: replay (200) → existing open alert for the child (200, consumes no limiter) →
  20/min alert limiter (429 `too_many_actions`) → 3-per-15-min limit (429 `too_many_alerts`) →
  create. `writeTx` gains an optional `preCheck(tx, now, me)` that runs after the replay check and
  before the limiter and may return early with 200.
- Limiter choice: `writeTx`'s limiter argument is `pickLimiter?: (tx, me) => Promise<Limiter>`
  (default: the Phase 3 `ActionLimiter`). Alert routes use the `AlertLimiter`; Phase 3 report and
  reply routes use the `AlertLimiter` when the child has an open alert (urgent path), else the
  Phase 3 one.
- `ParticipantMap` in this plan means `Map<string, ParticipantInfo>` from `participantMap()` in
  `domain/statement-rows.ts`.
- pnpm only (`pnpm exec`, never npx). Tests first (TDD). Never run `pnpm build` in the main
  folder while the 3100 dev server runs. Never run host `terraform` or anything touching AWS.
- Do not touch `infra/bootstrap/versions.tf`. Do not commit; the controller snapshots the tree.
- Test DB: `TEST_DATABASE_URL=postgresql://rallvo:rallvo@localhost:5433/rallvo_test`.

## Review Focus

1. A `with_me` from before the alert, or by someone else, must not let a viewer confirm the
   reunion (Task 2 tests).
2. A queued tap must never be sent looking fresher than it is after a phone sleep or a reload
   (Task 6 tests with a stopped `performance.now()` and a restored item).
3. Two open alerts: closing one must not touch the other's notification (Task 4 `sw.test.ts`).
4. Folding never hides a pending join request or a not-yet-working notification set-up (Task 7 tests).
5. An adult removed after the alert is raised must not be pushed (Task 3 integration test).
6. Ordinary resends hitting a limit must not block an urgent action (Task 3: alert limiter is
   separate; Task 6: 429 keeps the item).

---

### Task 1: Shared types, schema, migration and the feature switch

**Files:**

- Modify: `packages/shared/src/index.ts`
- Modify: `packages/database/prisma/schema.prisma`
- Create: `packages/database/prisma/migrations/20261226100000_phase_4_alerts/migration.sql`
- Modify: `apps/api/src/config/env.validation.ts`, `apps/api/src/config/configuration.ts`,
  `apps/api/src/config/env.validation.spec.ts`
- Modify: `apps/api/src/common/feature-flag.guard.ts` (+ its spec, create if missing)
- Modify: `apps/api/test/partial-index.e2e-spec.ts`

**Interfaces — Produces (exact names):**

- Shared constants: `ALERT_LIMIT = 3`, `ALERT_WINDOW_MINUTES = 15`, `STAFF_NOTE_MAX = 60`,
  `PENDING_DELIVERY_MINUTES = 2`, `CLOSED_ALERT_VISIBLE_MINUTES = 60`.
- `ALERT_RESPONSE_KINDS = ['acknowledge','checking','can_see','saw_earlier','with_child','staff_contacted'] as const`, `AlertResponseKindValue`.
- `ALERT_OUTCOMES = ['reunited','mistaken','unresolved'] as const`, `AlertOutcomeValue`,
  `AlertStatusValue = 'open' | AlertOutcomeValue`.
- `NotificationState = 'device' | 'sent' | 'pending' | 'failed' | 'not_set_up'`.
- `AlertResponseView { id, by: ParticipantRef, kind: AlertResponseKindValue, place, observedAt, note, at, receivedAt, late }`.
- `AlertPerson { by: ParticipantRef; latest: AlertResponseView | null; notification: { state: NotificationState; at: string | null } | null }`.
- `AlertTimelineEntry = {kind:'raised'; at; by; note} | {kind:'response'; at; by; response: AlertResponseView} | {kind:'closed'; at; by; outcome: AlertOutcomeValue; reunitedWith: string | null}`.
- `AlertLastSeen { kind: 'with_me'|'can_see'|'saw_earlier'; place: string|null; at: string; by: ParticipantRef }`.
- `AlertView { id, childId, childName, raisedBy: ParticipantRef, note, questionId, status: AlertStatusValue, at, receivedAt, late, closedAt, closedBy: ParticipantRef | null, reunitedWith, lastSeen: AlertLastSeen | null, people: AlertPerson[], respondedCount, askedCount, viewerCanClose, canConfirmReunion, timeline: AlertTimelineEntry[] }`.
- `CoordinationResponse` gains `alertsEnabled: boolean; alerts: AlertView[]`; `ChildStatus` gains
  `openAlertId: string | null`.
- Bodies: `AlertBody { childId; note?; questionId?; elapsedMs; clientRef }`,
  `AlertResponseBody { kind; place?; observedMinutesAgo?; note?; elapsedMs; clientRef }`,
  `AlertCloseBody { outcome: AlertOutcomeValue; clientRef }`, `PushReceiptBody { token: string }`.
- Prisma (spec "Data model"): enums `AlertStatus`, `AlertResponseKind`, `AlertDeliveryState`;
  models `UrgentAlert`, `AlertResponse`, `AlertRecipient`, `AlertDelivery`; `ChildReport.alertId`
  (SetNull, indexed). `AlertResponse.seq` defaults to `nextval('coordination_statement_seq')`
  exactly like `QuestionReply.seq`. `AlertDelivery.receiptHash` is `@unique`.
- Migration adds the partial unique index `urgent_alert_one_open_per_child ON "UrgentAlert"("childId") WHERE status = 'open'` by hand.
- Config key `urgentAlertsEnabled: boolean`; `UrgentAlertsEnabledGuard` (404 when off) next to `OrganizerAppEnabledGuard`.
- So everything still compiles after this task: `loadWithin` returns `alertsEnabled: false,
alerts: []` and `childStatus()` returns `openAlertId: null` (real values in Task 3). Update every
  file that builds these shapes: `apps/web/testing/coordination.ts` defaults and the literal
  `ChildStatus` in `apps/web/app/(organizer)/outings/[id]/page.test.tsx` (grep for others).

- [ ] **Step 1: Failing tests.** `env.validation.spec.ts`: unset → `true` for `APP_ENV=local` and
      `staging`, `false` for `production`; `URGENT_ALERTS_ENABLED=true` with `APP_ENV=production` →
      problem `'URGENT_ALERTS_ENABLED=true is not allowed in production'`; `false` honoured on
      staging. Guard spec: off → `NotFoundException`, on → `true`. `partial-index.e2e-spec.ts`: a
      second open alert for the same child violates the index; a closed one plus a new open one is
      fine.
- [ ] **Step 2: Run** `pnpm --filter @rallvo/api test -- env.validation feature-flag` → FAIL.
- [ ] **Step 3: Implement** the shared types, schema, migration (write it by hand so it matches
      `prisma migrate diff`; add the partial index and the seq default), config and guard.
- [ ] **Step 4: Run** `pnpm db:generate`, apply the migration to the test DB
      (`DATABASE_URL=$TEST_DATABASE_URL pnpm --filter @rallvo/database exec prisma migrate deploy`),
      then the unit tests and `pnpm --filter @rallvo/api test:integration -- partial-index` → PASS.
      `pnpm typecheck` passes for every package.

### Task 2: Pure alert rules (`domain/`)

**Files:**

- Create: `apps/api/src/coordination/domain/alert-view.ts` (+ `alert-view.spec.ts`)
- Create: `apps/api/src/coordination/domain/alert-delivery.ts` (+ spec)

**Interfaces — Consumes:** `StatementRow`/`statementRows`, `participantRef`, `ParticipantMap`
from Phase 3 domain; shared types from Task 1.
**Produces:**

- `notificationSummary(rows: {state: 'pending'|'sent'|'failed'; sentAt: Date|null; deviceAt: Date|null; createdAt: Date}[], now: Date): {state: NotificationState; at: string | null}` — empty → `not_set_up`; best of device (at = deviceAt) > sent (sentAt) > pending under 2 min (null) > failed (pending ≥ 2 min counts failed).
- `canConfirmReunion(rows: StatementRow[], viewerId: string, alertReceivedAt: Date, now: Date, participants: Map<string, ParticipantInfo>): boolean` — the viewer's own current statement about the child is a fresh `with_me` with `receivedAt > alertReceivedAt`; false for a left participant.
- `lastSeen(rows: StatementRow[], participants): AlertLastSeen | null` — newest by (receivedAt, seq) among with_me/can_see/saw_earlier reports (any participant, left included); `at` = observedAt for saw_earlier when set, else tappedAt.
- `alertView(input: AlertViewInput, now: Date): AlertView` with `AlertViewInput` declared in `domain/alert-view.ts` (alert row, responses, recipients, deliveries, statement rows for the child, participants, viewer id, viewer is manager). Asked = current participants minus the raiser, plus left participants who responded shown with `left: true` but not counted. `notification` only when viewer is manager, and `null` for people without an `AlertRecipient` row. `viewerCanClose` = open && (viewer raised it || manager). Timeline oldest first.
- `alertOrder(a, b)` — open first (newest first by receivedAt), then closed by closedAt newest first.

- [ ] **Step 1: Failing tests** in the two specs covering: summary order and the 2-minute rule;
      multiple subscriptions (one sent, one failed → sent); reunion gate true for own fresh with_me
      after the alert, false for one before it, false for someone else's, false when stale, false
      after the viewer's later "Not with me"; lastSeen uses observedAt for saw_earlier; asked/count
      with a leaver; notification null for a guest viewer; `viewerCanClose` for raiser, organizer,
      co-organizer, other guest; timeline order.
- [ ] **Step 2: Run** `pnpm --filter @rallvo/api test -- alert-` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS.

### Task 3: Alert API — routes, service, push, read

**Files:**

- Create: `apps/api/src/coordination/alerts.service.ts`, `alerts.controller.ts`,
  `alert-limiter.ts` (+ spec), `dto/create-alert.dto.ts`, `dto/create-alert-response.dto.ts`,
  `dto/close-alert.dto.ts`, `dto/alert-push-kind.dto.ts`
- Modify: `coordination.service.ts` (make `writeTx` public as `writeTx(p, clientRef, fn, limiter = this.limiter)`; `loadWithin` adds `alertsEnabled`, `alerts`, `openAlertId`), `coordination.module.ts`, `coordination-exceptions.ts`, `coordination.constants.ts`, `coordination-push.service.ts` (+ spec), `dto/write-result.dto.ts`
- Test: `apps/api/test/alerts.e2e-spec.ts` (new); extend `coordination.e2e-spec.ts` only where Phase 3 behaviour changes (membership re-check before push)

**Interfaces — Produces:**

- Routes (spec "API"): `POST /v1/outings/:id/coordination/alerts`, `.../alerts/:alertId/responses`, `.../alerts/:alertId/close`, guards `OrganizerAppEnabledGuard, UrgentAlertsEnabledGuard, ParticipantGuard`; `ParseUUIDPipe` on ids.
- `AlertsService.raise(p, dto)`, `.respond(p, alertId, dto)`, `.close(p, alertId, dto)` → `WriteResult`. `dto/write-result.dto.ts` gains `push?: { kind: 'alert' | 'alert_closed'; alertId: string; deliveries?: { id: string; subscriptionId: string; token: string }[] }`, set **only** when an alert was actually created (with `deliveries`) or actually closed (no deliveries); a replay, an existing alert or a same-outcome close sets no push fields.
- Exceptions: `tooManyAlerts()` 429 `too_many_alerts`, `alertClosed()` 409 `alert_closed`, `notReunitedYet()` 409 `not_reunited_yet`; reuse `cannotClose`, `notFound`, `questionClosed`.
- `AlertLimiter` (same shape as `ActionLimiter`, 20 per 60 s).
- `CoordinationPushService.dispatchAlert(outingId, push, recipients)` beside the existing `dispatch`; the tokens travel in `push.deliveries`. For `alert`: per delivery row created in the raise transaction (state `pending`, `receiptHash` = SHA-256 hex of a 32-byte random base64url token generated in the transaction, the token kept in memory only ), send `{kind:'alert', url, alertId, receipt: token}` and set `state`/`sentAt`. For `alert_closed`: `{kind:'alert_closed', url, alertId}`, no rows. Before each send, for every kind, re-read the member (`status === 'approved'`, same outing) and skip if not current (counted `skipped`; an alert row is set `failed`). Log `alert.push` / `coordination.push` with counts.

- [ ] **Step 1: Failing integration tests** (`alerts.e2e-spec.ts`, real Postgres, Phase 3 helpers):
  - authorization matrix for the 3 routes (organizer, other organizer, co-organizer, guest,
    pending, removed, left, expired session, no cookie) as Phase 3;
  - `URGENT_ALERTS_ENABLED=false` → 404 on all three and `alertsEnabled: false, alerts: []` on read;
  - closed group 409 `group_closed`; cross-outing child/alert 404; `questionId` of another child →
    404, of a closed question → 409 `question_closed`;
  - replay returns 200 and creates nothing; second raise for the same child → 200, same alert, not
    counted toward the limit; 4th distinct raise in 15 min → 429 `too_many_alerts`; concurrent
    raises → one alert;
  - alert writes still succeed when the Phase 3 limiter is exhausted (30 reports first), and so
    does a report about the alerted child (urgent path uses the alert limiter);
  - a second raise for a child with an open alert returns 200 even when the alert limiter is
    exhausted (preCheck runs first);
  - a repeated close with the same outcome sends no second `alert_closed` push;
  - responses: kinds and field rules (place only with can_see/saw_earlier/with_child;
    observedMinutesAgo only with saw_earlier; note only with staff_contacted; JSON null → 400);
    can_see/saw_earlier/with_child create a linked report and change the card; acknowledge does
    not; response on a closed alert → 409 `alert_closed`;
  - close: `reunited` 409 `not_reunited_yet` with only a pre-alert with_me; 200 after the viewer's
    own `with_child`; another guest cannot close `mistaken` (403 `cannot_close`); raiser can; same
    outcome twice 200; different outcome 409 `alert_closed`;
  - read: `openAlertId`, ordering, closed alert visible at 59 min and gone at 61 min (fake clock),
    `notification` null for guests and present for organizer/co-organizer;
  - push (fake provider): payload keys exactly `kind,url,alertId,receipt` / `kind,url,alertId`,
    no names; raiser not pushed; delivery rows pending → sent; a member removed between raise and
    dispatch is skipped (also for a Phase 3 question push); `gone` resets readiness.
- [ ] **Step 2: Run** `pnpm --filter @rallvo/api test:integration -- alerts` → FAIL.
- [ ] **Step 3: Implement** (alert writes use `writeTx(..., this.alertLimiter)`; raise order as in
      Global Constraints; `with_child`/`can_see`/`saw_earlier` create `ChildReport` with `alertId` and
      link `AlertResponse.reportId`; reunion check uses `canConfirmReunion` inside the lock; close
      records `reunitedWith` = the confirmer's display name; controller dispatches after the commit as
      Phase 3 does).
- [ ] **Step 4: Run** unit + integration suites → PASS; `pnpm --filter @rallvo/api lint` clean.

### Task 4: Receipts — API route, web forwarder, service worker

**Files:**

- Create: `apps/api/src/coordination/push-receipts.controller.ts`, `push-receipts.service.ts`,
  `receipt-limiter.ts`, `domain/receipt-token.ts` (token format check + SHA-256 hex)
- Create: `apps/web/app/push-receipt/route.ts` (+ `route.test.ts`)
- Modify: `apps/web/public/sw.js`, `apps/web/lib/sw.test.ts`
- Test: add receipt cases to `apps/api/test/alerts.e2e-spec.ts`

**Interfaces:** `POST /v1/push/receipts` `{ token }` → always 204 (valid, unknown, already used, malformed or
extra fields). The controller takes the body as `@Body() body: unknown` (no DTO class, so the
global `ValidationPipe` does not reject it) and the service checks `token` against
`/^[A-Za-z0-9_-]{43}$/`. Guards: `OrganizerAppEnabledGuard, UrgentAlertsEnabledGuard`. Rate cap:
an in-memory `ReceiptLimiter`, 600 per minute per API instance (over it: 204, nothing written).
`OriginCheckMiddleware` (`apps/api/src/common/origin-check.middleware.ts`) exempts
`/v1/push/receipts` (it reads no cookie, so the CSRF check does not apply), like the Stripe
webhook.
Sets `deviceAt` only when null; logs `{ event: 'alert.receipt', outingId }`.
Web `POST /push-receipt`: body `{ token }` matching the same regex → `fetch(`${NEXT_PUBLIC_API_URL}/v1/push/receipts`, POST JSON)`; always 204, never throws, ignores the API's answer; other methods 405.
`sw.js`: `alert` → options per spec (tag `rallvo-alert-${alertId}` only when `alertId` matches the UUID regex, else no notification), then `fetch('/push-receipt', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ token: payload.receipt }), keepalive: true }).catch(() => {})` inside `event.waitUntil` after `showNotification` resolves (only if `receipt` matches the token regex). `alert_closed` → its body, same tag.

- [ ] **Step 1: Failing tests:** API — a request with **no `Origin` header** is accepted (204, `deviceAt` set) while other POSTs without Origin are still refused; receipt sets `deviceAt` once (second call keeps the first
      time), unknown token 204 and no change, malformed 204, only the hash is stored (no token column),
      alerts off → 404. Web route — forwards a valid token, 204 on API failure, rejects a bad token
      without calling fetch. `sw.test.ts` — alert body/tag/requireInteraction/vibrate, receipt posted
      after show, bad alertId → no notification, two alerts get two tags, `alert_closed` reuses only
      its own alert's tag, no receipt fetch for other kinds.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.

### Task 5: Web data layer — API client, labels, polling, online/offline

**Files:**

- Modify: `apps/web/lib/coordination-api.ts` (+ test), `apps/web/lib/coordination.ts` (+ test),
  `apps/web/lib/use-coordination.ts` (+ test), `apps/web/testing/coordination.ts`

**Interfaces — Produces:**

- `postAlert(call, outingId, body: Omit<AlertBody,'elapsedMs'|'clientRef'>, tap)`,
  `postAlertResponse(call, outingId, alertId, body, tap)`, `postAlertClose(call, outingId, alertId, outcome, tap)`.
- `Tap` gains `wall: number` (`Date.now()` at tap); `newTap()` sets it; `tapAgeMs(tap: Tap, nowPerf = performance.now(), nowWall = Date.now()): number` = `max(0, nowPerf - tap.at, nowWall - tap.wall)` and every post uses it for `elapsedMs` (a restored tap has `at: NaN`, which `max` ignores via `Number.isFinite` guard).
- `lib/coordination.ts`: `ALERT_RESPONSE_LABELS` ("Acknowledge", "I'm checking", "I can see them now", "I saw them earlier", "I'm with them", "I told venue staff"), `alertOutcomeLine(view)` ("Reunited: with Sam" / "Closed: raised by mistake" / "Closed without resolving"), `alertPersonLine(person, viewerId, now)`, `notificationLabel(state, at)` (spec wording), `lastSeenLine(lastSeen, now)` (with "Out of date"), `URGENT_HELP` (the guidance text, exact), `alertCountsLine(view)` ("2 of 5 responded").
- `useCoordination` returns also `offline: boolean`; polls `ALERT_POLL_MS = 2000` while `data.alerts.some(a => a.status === 'open')`, else `POLL_MS = 5000`; on `offline` event sets `offline` true and `connected` false; on `online` sets `offline` false and reads at once; initial `offline = !navigator.onLine`.

- [ ] **Step 1: Failing tests:** each post's path/body; `tapAgeMs` takes the larger gap (stopped
      perf clock + advanced wall clock → wall gap; wall clock moved back → perf gap; restored tap →
      wall gap); labels and copy against `BANNED_COPY`; hook: 2 s cadence with an open alert, 5 s
      without, offline/online events, immediate read on online.
- [ ] **Step 2–4:** FAIL → implement → PASS (`pnpm --filter @rallvo/web test`).

### Task 6: Waiting list (`useOutbox`)

**Files:**

- Create: `apps/web/lib/outbox.ts` (pure: item type, age, storage encode/decode, next action) +
  `outbox.test.ts`; `apps/web/lib/use-outbox.ts` + `use-outbox.test.tsx`

**Interfaces — Produces:**

- `OutboxItem { id: string; kind: 'report' | 'reply'; childId: string; questionId: string | null; body: Omit<ReportBody,'elapsedMs'|'clientRef'> | Omit<ReplyBody,'elapsedMs'|'clientRef'>; tap: Tap; label: string }`.
- Storage key `rallvo:outbox:<outingId>`, JSON array, `tap.at` not stored (restored as `NaN`);
  invalid/corrupt storage is ignored and cleared.
- `useOutbox(call, outingId, { apply, isUrgentChild: (childId) => boolean }): { items: OutboxItem[]; notices: OutboxNotice[]; enqueue(item): void; cancel(id): void; flush(): void; dismissNotice(id): void }`.
- `OutboxNotice { id; label; reason: 'too_old' | 'answered' | 'urgent'; message: string }` — messages: too old → "Couldn't confirm this was sent, and it's now more than 30 minutes old. Tap again if it's still true." (items are queued only after an unknown result, so the server may have saved them); answered → "Not sent: " + plain reason (question closed / group closed / you weren't with them / other: "Rallvo couldn't accept it."); urgent → "Couldn't confirm this was sent. There's an urgent alert for this child: tap again." plus the guidance shown by the dashboard.
- Flush rules exactly as spec "Ordinary updates: waiting to send": oldest first, one in flight, and **only after a successful read** (the `online` event triggers a read, not a flush; no flush while `connected === false`), so the open-alert check always uses fresh data (`useCoordination` exposes an `onRead` callback, wired in Task 7); > 30 min → drop with notice;
  429 → keep, wait `retryAfterSeconds` or next tick; other answered 4xx → drop with notice;
  network/timeout/408/5xx → keep; before each send, `isUrgentChild(childId)` → drop with the
  urgent notice; success → `apply(response)` and remove from storage. `beforeunload` warning only
  when storage is unavailable and items exist.

- [ ] **Step 1: Failing tests** (fake timers, mocked `call`, mocked `localStorage`): no flush on the `online` event itself, only after the next successful read; an alert in the first read after reconnect turns the item into an urgent notice instead of sending it; enqueue persists; restore after "reload" (new hook instance) uses wall-clock age; resend reuses
      `clientRef`; sleep simulation (perf stopped, wall +25 min) sends `elapsedMs ≥ 25 min`; 31 min →
      dropped with notice and removed from storage; 429 kept; 409 `question_closed` dropped with
      notice; urgent child dropped; order; one in flight; cancel removes from storage; storage
      throwing → in-memory + `beforeunload` registered.
- [ ] **Step 2–4:** FAIL → implement → PASS.

### Task 7: Calmer outing page layout (founder-approved option B)

**Files:**

- Create: `apps/web/components/ui/fold.tsx` (a disclosure row: `<button aria-expanded aria-controls>`
  with a summary on the right, content below), `apps/web/components/coordination/child-pills.tsx`,
  `child-panel.tsx` (replaces `child-card.tsx`; delete it and its test), `action-rows.tsx` (a list of
  rows that open in place; one open at a time) — each with a `.test.tsx`
- Modify: `coordination-dashboard.tsx`, `question-card.tsx`, `report-sheet.tsx` (becomes the content
  of an open row: place field, roughly-when choices, Send / Cancel), `action-button.tsx` (if needed),
  `apps/web/components/guest/guest-group.tsx`, `apps/web/app/(organizer)/outings/[id]/page.tsx`,
  `apps/web/components/organizer/group/group-section.tsx` (requests stay outside the Group fold),
  `apps/web/components/notifications/notifications-card.tsx` (a folded summary when the viewer's
  status is `ready`), and every affected test; update locators in the existing e2e specs
  (`coordination.spec.ts`, `group-onboarding.spec.ts`, `notification-readiness.spec.ts`,
  `organizer-checks.spec.ts`) to open the folds / pick a pill first — the controller runs them.

**Behaviour:** exactly the spec section "Outing page layout (approved by the founder,
2026-12-26)" — read it and the "Your pick" section of the mockup
(`/private/tmp/claude-501/s/962852334959/scratchpad/redesign/index.html`, functions `optBx`,
`panelBx`, `qB`, `EXP`) for the look. Phase 3 behaviour (writes, retries, ages, announcements) is
unchanged; only where it appears changes. This task does not add alert UI (Task 8) and does not
wire the waiting list (Task 8); the "Urgent alert" row is hidden here (alerts UI comes in Task 8).

- [ ] **Step 1: Failing tests:** pills (status texts, selected state with `aria-pressed`, selection
      kept across a data update, falls back to the first child when the selected one disappears);
      panel rows (which rows show, "No longer with me" only when `viewerCanEndClaim`); a row opens
      in place with `aria-expanded`, a second row closes the first, Cancel closes; "I saw them
      earlier" shows the roughly-when choices; "Recent reports" lists up to 10; question card
      Reply/Open opens its rows, one-tap replies show "Sent: Checking · just now"; folds: the
      notifications fold only for `ready` (the "can be delayed" line stays visible), the Group fold
      open by default with no children or no other adults, join requests outside the fold,
      organizer "Outing details" fold holds times/paid panel/payment history; unpaid and ended
      pages render as before; copy vs `BANNED_COPY`; rows ≥ 44 px (48 px class).
- [ ] **Step 2–4:** FAIL → implement → PASS; `pnpm --filter @rallvo/web test lint typecheck` clean.

### Task 8: Alert UI and waiting-list wiring (in the Task 7 layout)

**Files:**

- Create: `apps/web/components/coordination/alert-card.tsx`, `urgent-help.tsx`, `outbox-list.tsx`,
  `connection-banner.tsx` (each + `.test.tsx`)
- Modify: `coordination-dashboard.tsx`, `child-pills.tsx`, `child-panel.tsx`, `action-rows.tsx`,
  `question-card.tsx`, `report-sheet.tsx`, `action-button.tsx` (each test file too)

**Interfaces — Consumes:** Tasks 5–7. Everything below uses Task 7's rows that open in place (spec "Outing page layout"): the alert card's responses and close actions are rows; the raise form is the open content of the panel's "Urgent alert" row and of the question's "Make this urgent" row (no separate sheet component). **Behaviour (spec "Display", "Urgent actions"):**

- Dashboard order inside "Right now": connection banner → waiting list + notices → open alerts →
  open questions → children → closed alerts and questions. Title prefix "Urgent alert · " while an
  open alert exists (restored on unmount/close). A newly seen open alert id is announced once in a
  `role="alert"` region.
- `AlertCard`: heading "Urgent alert: {child}", raised-by line with time and "Sent late" when
  marked, note, last-seen line, `UrgentHelp`, counts, people list (response or "No response yet";
  managers also see the notification label), response rows (48 px), place field for the
  sighting / with-them responses and roughly-when choices for "I saw them earlier" (reuse
  `ReportSheet` pieces), staff note field, close buttons by permission (reunion button disabled
  with "Tap I'm with them when the child is with you." when `!canConfirmReunion`), timeline toggle.
  Closed: collapsed with the outcome line.
- Raise form (open content of the "Urgent alert" / "Make this urgent" row): `UrgentHelp` first;
  offline → "You're offline. This alert can't be sent now." above it; optional note (≤ 140); coral
  "Send urgent alert"; Cancel; the line "Everyone else gets an urgent notification and the alert
  shows at the top for the whole group." The row shows only when `alertsEnabled` and the child has no
  open alert; with an open alert the pill shows "Urgent alert" and the row reads "Go to the urgent
  alert" (scrolls to `#alert-<id>`). "Make this urgent" passes `questionId`.
- Urgent failures (raise, respond, close, and reports/replies about a child with an open alert):
  `ActionButton` gains `urgent?: boolean`; when urgent, a kept tap shows "Not sent. Your alert
  didn't reach Rallvo." (raise) or "Not sent." (others) followed by `UrgentHelp` and "Try again";
  429 `too_many_alerts` shows the guidance too.
- Ordinary report/reply failures without an answer go to `outbox.enqueue` (sheet closes) instead of
  "Not sent. Try again."; questions, reminders and closes unchanged.
- `ConnectionBanner`: offline → "You're offline. Last updated 10:02."; disconnected → the Phase 3
  text.
- `OutboxList` (`role="status"`): "Waiting to send (2)", each item label with "tapped 10:02" and
  Cancel; notices with Dismiss.

- [ ] **Step 1: Failing tests** for each component (states, roles, labels, permissions, copy vs
      `BANNED_COPY`, 48 px rows), dashboard order, title prefix, single
      announcement, urgent vs queued failure paths.
- [ ] **Step 2–4:** FAIL → implement → PASS; `pnpm --filter @rallvo/web lint typecheck` clean.

### Task 9: End-to-end, docs

**Files:**

- Create: `apps/web/e2e/alerts.spec.ts`
- Modify: `docs/DESIGN.md` (§9: the Phase 4 row and the approved outing-page layout, option B, with the mockup link), `apps/api/.env.example` if it lists
  feature flags (add `URGENT_ALERTS_ENABLED=` commented with the default rule), README if it lists
  env vars.

- [ ] **Step 1:** Playwright (mobile project only, mind the per-IP sign-in budget comments in
      `coordination.spec.ts`: reuse one organizer sign-in): organizer + guest on a paid outing; guest
      raises an alert on Mia with a note; organizer sees "Urgent alert: Mia", the guidance and a
      notification label; organizer responds "I'm checking"; reunion button disabled for the
      organizer; guest taps "I'm with them"; guest confirms the reunion; both see "Reunited: with
      Sam". Then `guestContext.setOffline(true)`, guest taps "I can see them" on Leo → "Waiting to
      send (1)"; `setOffline(false)` → the item clears and the organizer sees the report. axe on the
      alert card at 390 px (scoped like `coordination.spec.ts`).
- [ ] **Step 1b:** The new layout in Playwright: pick a pill, open a row, send; open the Group fold to approve/add children (existing specs updated in Task 7 must pass).
- [ ] **Step 2:** Run the full Playwright suite with `PLAYWRIGHT_PORT=3300 PLAYWRIGHT_API_PORT=3301`
      (the controller stops the dev servers first) → PASS.
- [ ] **Step 3:** Docs updated.
