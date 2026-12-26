# Phase 3: coordination Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every participant of a paid outing sees a shared dashboard of the children's reported
whereabouts, can report With me now / I can see them / I saw them earlier / No longer with me, and
can ask, answer, remind and close structured "Where is …?" questions.

**Architecture:** A new `coordination` domain module in the API (one `ParticipantGuard` for the
organizer session or an approved guest cookie, one service for the read and the five writes, a
push fan-out service, pure rules in `domain/`), five new Prisma tables plus a `ClientTap`
idempotency table, shared response types, and a web "Right now" section built from a pure wording
module, polled every 5 seconds.

**Tech Stack:** NestJS 11, Prisma 6 / Postgres 17, `web-push` (via the 2b push provider), Next.js 15
/ React 19 / Tailwind, Jest, Supertest, Playwright + axe.

**Spec:** `docs/superpowers/specs/2026-12-25-phase-3-coordination-design.md` (read it; all copy,
codes, limits and badge rules come from it verbatim).

## Global Constraints

- Node 26, pnpm 9 (never npm or yarn; `pnpm exec prettier`, never `npx prettier`). Never run
  `pnpm build` in the main folder (it breaks the dev server on 3100). Never touch port 3000.
- Never run host `terraform` commands; this plan changes no infra.
- NestJS layout: no types in service/controller files; request DTOs are `class-validator` classes
  in `dto/`; pure logic in `domain/` with no Nest/Prisma imports; constants in
  `coordination.constants.ts`; exceptions in `coordination-exceptions.ts`.
- Copy never uses safe, tracked, tracking, guaranteed, found, monitor, or claims supervision or
  delivery. Web copy is checked against `BANNED_COPY` (`apps/web/lib/demo/copy-rules.ts`).
- Fresh = age under **15 minutes**. One constant `FRESH_MINUTES = 15` in `@rallvo/shared`;
  `apps/web/lib/whereabouts.ts` `STALE_AFTER_MINUTES` re-exports it.
- Lateness: `tappedAt = receivedAt − clamp(elapsedMs, 0, 30 min)`; `late = elapsedMs ≥ 2 min`
  (after clamping). `observedAt = tappedAt − observedMinutesAgo` or null. Device clock times are
  never accepted.
- Text: `place` 1–60 chars, `text` 1–140 chars, both after removing control characters
  (`/[\u0000-\u001f\u007f]/g`) and trimming; an empty result is treated as absent.
- `observedMinutesAgo` ∈ {5, 10, 15, 30, 60}, only with `saw_earlier`; `place` only with
  `with_me`/`can_see`/`saw_earlier`; `clientRef` is a UUID; `elapsedMs` an integer ≥ 0.
- Limits: 5 questions per person per 15 min (DB count, 429 `too_many_questions`); reminders 1 per
  question per 2 min and 3 per question total (429 `reminder_limit` with `retryAfterSeconds`, null
  for the cap); 30 writes per minute per participant, in memory (429 `too_many_actions`). No
  `@Throttle`/`ThrottlerGuard` on the coordination controller.
- Error codes: `not_found` 404 (child or question not in this outing), `not_with_child` 409,
  `question_closed` 409, `not_sorted_yet` 409, `cannot_close` 403, the three 429s above, the 2a
  `group_closed` 409 (reuse `groupClosed()`), and the 2a guard errors (401 / 404 / 403
  `not_a_member`).
- Every write: `GroupService.lockOuting` (FOR UPDATE), then read the clock, re-check the
  participant and `setupState(...).open`, then check/insert `ClientTap`, then write. The read uses
  `shareLockOuting` and the same re-checks. No network call inside a transaction.
- Push payload exactly `{"kind":"question","url":…}` or `{"kind":"reminder","url":…}`, url
  `/g/<outingId>` for members and `/outings/<outingId>` for the organizer. Service-worker text:
  question body `Someone in your group has a question. Open Rallvo to reply.`, reminder body
  `A question in your group is waiting for your reply.`, title `Rallvo`, tags `rallvo-question` /
  `rallvo-reminder`, `renotify: true`.
- Logs: `{ event, outingId, kind? }` and push counts only; never names, places, text, child ids.
- The shared types in Task 1 are the contract and replace the field names in the spec's
  `CoordinationResponse` sketch (e.g. `asked`, `canMarkSorted`, `viewerCanCancel`, `canCancelAny`).
  `ask` returns the same `CoordinationResponse`; the web opens the child's `openQuestionId`.
- Never read or print `apps/api/.env`, `packages/database/.env`, `apps/web/.env.local`.
- Implementers do not commit; the controller snapshots the tree.

## Review Focus

1. Two adults both say "With me now" → both names in the badge; a newer "I can see them" by a third
   adult appears under "Also", not hidden (Task 2 test `keeps other fresh sightings visible`).
2. A guest who is removed while their "With me now" is fresh → the badge stops showing them at the
   next read and Sorted is refused if they were the only one (Task 2 + Task 4 tests).
3. A replayed `clientRef` after the question it created was closed creates nothing (Task 4 test
   `replay after close returns state`).
4. A slow poll answered after a write never puts the old state back (Task 6 test
   `drops a read sent before the last applied write`).
5. A push for a question goes to nobody who has left, and never to the asker (Task 5 test).

---

### Task 1: Schema, migration and shared types

**Files:**

- Modify: `packages/database/prisma/schema.prisma`
- Create: `packages/database/prisma/migrations/20261225200000_phase_3_coordination/migration.sql`
- Modify: `packages/shared/src/index.ts`, `apps/web/lib/whereabouts.ts`
- Test: `apps/api/test/partial-index.e2e-spec.ts` (add a case)

**Interfaces — Produces:**

- Prisma enums `ReportKind { with_me can_see saw_earlier no_longer }`, `ReplyKind { with_me
can_see saw_earlier not_with_me checking unable }`, `QuestionStatus { open resolved unresolved
canceled }`; models exactly as the spec's "Data model" section (`ClientTap` with
  `@@id([outingId, clientRef])`; `ChildReport`, `WhereaboutsQuestion`, `QuestionReply`,
  `QuestionReminder`), each with `outing` relation, `Child` relations `onDelete: Cascade`,
  `Member` relations nullable with `onDelete: Cascade`, `QuestionReply.report` optional relation to
  `ChildReport` (`onDelete: SetNull`). Back-relation fields on `Outing`, `Child`, `Member`.
- Migration adds partial unique index `whereabouts_question_one_open_per_child` on
  `("childId") WHERE "status" = 'open'` (hand-written; comment it in the schema as 2a does).
- Shared (exact names):
  - `FRESH_MINUTES = 15`, `PLACE_MAX = 60`, `QUESTION_TEXT_MAX = 140`,
    `OBSERVED_MINUTES = [5, 10, 15, 30, 60] as const`.
  - `REPORT_KINDS`, `REPLY_KINDS`, `QUESTION_OUTCOMES = ['resolved','unresolved','canceled']` as
    const arrays with `ReportKindValue`, `ReplyKindValue`, `QuestionOutcomeValue`,
    `QuestionStatusValue = 'open' | QuestionOutcomeValue`.
  - `ORGANIZER_PARTICIPANT_ID = 'organizer'`.
  - `interface ParticipantRef { participantId: string; displayName: string; left: boolean }`.
  - `interface StatementView { id: string; source: 'report' | 'reply'; by: ParticipantRef; kind:
ReportKindValue | ReplyKindValue; place: string | null; observedAt: string | null; at: string;
receivedAt: string; late: boolean; questionId: string | null }`.
  - `type ChildState = 'with' | 'seen' | 'earlier' | 'stale' | 'unclaimed' | 'none'`.
  - `interface ChildStatus { id; name; ageRange: AgeRangeValue | null; state: ChildState; withNow:
{ participantId: string; displayName: string; since: string }[]; latest: StatementView | null;
others: StatementView[]; othersMore: number; recent: StatementView[]; openQuestionId: string |
null; viewerCanEndClaim: boolean }`.
  - `interface QuestionParticipant { by: ParticipantRef; latest: StatementView | null }`.
  - `type TimelineEntry = { kind: 'asked'; at; by: ParticipantRef; text: string | null } | { kind:
'reply'; at; by; reply: StatementView } | { kind: 'reminder'; at; by; recipientCount: number }
| { kind: 'closed'; at; by; outcome: QuestionOutcomeValue; sortedWith: string | null }`
    (`at: string` everywhere).
  - `interface QuestionView { id; childId; childName; askedBy: ParticipantRef; text: string | null;
status: QuestionStatusValue; createdAt: string; closedAt: string | null; asked:
QuestionParticipant[]; repliedCount: number; askedCount: number; remindableCount: number;
remindersLeft: number; remindRetryAfterSeconds: number | null; canMarkSorted: boolean;
viewerCanCancel: boolean; timeline: TimelineEntry[] }`.
  - `interface CoordinationResponse { serverNow: string; open: boolean; closedReason:
GroupClosedReason | null; viewer: { participantId: string; displayName: string; canCancelAny:
boolean }; participants: { id: string; displayName: string; role: 'organizer' |
MemberRoleValue }[]; children: ChildStatus[]; questions: QuestionView[] }`.
  - Request bodies: `ReportBody`, `QuestionBody`, `ReplyBody`, `ReminderBody`, `CloseBody` matching
    the spec's API table.

Ruling folded in: `latest` for `unclaimed` is the newest **current statement** of any kind (a
"Checking" reply included), not the newest report, so the line never shows an older replaced claim.

- [ ] Failing test: inserting two `open` questions for one child violates the index; an `open` and
      a `resolved` one for the same child succeed; two `open` for different children succeed.
- [ ] RED (`pnpm --filter @rallvo/api test:integration -- partial-index`).
- [ ] Implement schema, hand-written SQL (never `prisma migrate dev`; verify with
      `pnpm --filter @rallvo/database exec prisma migrate diff --from-migrations prisma/migrations
--to-schema-datamodel prisma/schema.prisma --shadow-database-url
postgresql://rallvo:rallvo@localhost:5433/rallvo_shadow` → only the hand-written index
      differs), shared types, whereabouts re-export.
- [ ] GREEN: `pnpm db:generate`, `pnpm --filter @rallvo/api test:integration -- partial-index`,
      `pnpm typecheck`.

### Task 2: Pure coordination rules (API `domain/`)

**Files:**

- Create in `apps/api/src/coordination/domain/`: `timing.ts`, `clean-text.ts`,
  `child-status.ts`, `question-view.ts` (each + `.spec.ts`), `statement.ts` (input types only).

**Interfaces — Produces:**

- `statement.ts`: `interface StatementRow { id; source: 'report' | 'reply'; participantId: string;
childId: string; kind: ReportKindValue | ReplyKindValue; place: string | null; observedAt: Date |
null; tappedAt: Date; receivedAt: Date; late: boolean; questionId: string | null }`;
  `interface ParticipantInfo { participantId; displayName; current: boolean }` (current = approved
  member or organizer).
- `timing.ts`: `tapTiming(receivedAt: Date, elapsedMs: number): { tappedAt: Date; late: boolean }`;
  `observedAt(tappedAt: Date, minutesAgo: number | undefined): Date | null`;
  `isFresh(at: Date, now: Date): boolean` (age < `FRESH_MINUTES`).
- `clean-text.ts`: `cleanText(raw: string | undefined, max: number): string | null | 'too_long'`.
- `child-status.ts`: `childStatus(input: { child: { id; name; ageRange }; statements:
StatementRow[] (this child, all participants); participants: Map<string, ParticipantInfo>;
viewerId: string; openQuestionId: string | null; now: Date }): ChildStatus` implementing the
  spec's "Current statements" and badge rules 1–5, the report line choice, the "Also" list
  (others ≤ 2, `othersMore`), `recent` (reports only, ≤ 10, newest first, left adults included),
  and `viewerCanEndClaim` (the viewer's own current statement is a `with_me`, fresh or not).
  Ordering of "newest" is by `receivedAt`, ties broken by `id`. The statement set is every
  `ChildReport` plus only the `QuestionReply` rows with `reportId = null`, so a whereabouts reply
  (which writes both) counts once, as its report.
- `currentWithNow(statements, participants, now): string[]` (participant ids) — exported, reused
  for the Sorted gate.
- `question-view.ts`: `questionView(input: { question; replies; reminders; childName;
participants; viewerId; viewerIsManager: boolean; withNowNames: string[]; now }): QuestionView`
  — asked = current participants minus the asker; `latest` per asked person; left repliers only in
  the timeline; counts; `remindableCount` (asked with no reply); `remindersLeft = 3 − count`;
  `remindRetryAfterSeconds` (seconds until 2 min after the last reminder, else null);
  `canMarkSorted = status === 'open' && withNowNames.length > 0`; `viewerCanCancel` (asker or
  manager); timeline oldest first.
- `remindGate(reminders: Date[], now: Date): { ok: true } | { ok: false; retryAfterSeconds:
number | null }` — exported, reused by the service.

- [ ] Failing unit tests (names are the assertions):
      `tapTiming clamps negative and > 30 min`, `marks late at exactly 2 min`,
      `observedAt counts back from tappedAt`;
      `cleanText strips control chars, trims, null when empty, too_long past max`;
      child-status: `no statements → none`, `fresh with_me → with, names both adults`,
      `with_me lapses after 15 min → stale`, `newer checking reply replaces own with_me →
unclaimed`, `no_longer → unclaimed with that line`, `can_see fresh → seen`,
      `saw_earlier fresh → earlier, never with`, `stale sighting beats nothing → stale`,
      `keeps other fresh sightings visible` (With Sam + Alex can_see 1 min later → Alex in
      `others`), `others caps at 2 with othersMore`, `left adult's fresh with_me does not count
but is in recent marked left`, `viewerCanEndClaim only on own with_me`,
      `late report ages from tappedAt`;
      question-view: `asker not asked`, `no reply shows latest null`, `latest reply wins`,
      `left replier dropped from counts but kept in timeline`, `joined later is asked`,
      `canMarkSorted needs withNow`, `remindGate 2 min spacing and cap 3`,
      `viewerCanCancel for asker and managers only`, `reply with report counted once`.
- [ ] RED → implement → GREEN (`pnpm --filter @rallvo/api test -- coordination/domain`, `lint`).

### Task 3: Participant guard and the read

**Files:**

- Create in `apps/api/src/coordination/`: `coordination.module.ts`, `participant.guard.ts`,
  `participant.decorator.ts`, `dto/participant.dto.ts`, `coordination.controller.ts` (GET only in
  this task), `coordination.service.ts` (`read` + private `load`), `coordination-exceptions.ts`,
  `coordination.constants.ts`.
- Modify: `apps/api/src/app.module.ts`.
- Test: `apps/api/test/coordination.e2e-spec.ts` (new; shared fixtures for Tasks 4–5).

**Interfaces:**

- Consumes: `AuthService.authenticate`, `sessionCookieSetOptions`, `readGuestCookie`,
  `GuestSessionsService.resolve`, `GroupService.lockOuting/shareLockOuting`, `setupState`,
  Task 2 functions.
- Produces: `type Participant = { kind: 'organizer'; organizerId: string; outingId: string } |
{ kind: 'member'; memberId: string; role: MemberRoleValue; outingId: string }`;
  `participantId(p: Participant): string`; `@CurrentParticipant()` decorator;
  `CoordinationService.read(p: Participant): Promise<CoordinationResponse>` and
  `CoordinationService.loadWithin(tx, p, now): Promise<CoordinationResponse>` (Tasks 4–5 return it
  after each write); `assertStillParticipant(tx, p): Promise<Participant>` (throws 403
  `not_a_member`; returns the participant with the **role re-read under the lock**, which every
  manager check must use).
- Guard: same flow and status codes as `GroupActorGuard` (refreshes the organizer cookie), but the
  cookie path accepts any approved member with a live session. Route `GET
/v1/outings/:id/coordination` behind `OrganizerAppEnabledGuard` and `ParticipantGuard`.
- Read: shared lock → re-check participant → load outing + entitlement → `setupState`; a member
  when `!open` → `groupClosed(closedReason)` 409; the organizer always gets the response, with
  `open: false` and `closedReason` when closed. Loads all of the
  outing's reports, replies, questions (open, plus closed within 60 min) and reminders in one
  pass; children ordered by `createdAt`; `participants` = organizer first, then approved members
  by `decidedAt`; `questions` = open ones first, then closed ones newest-closed first.

- [ ] Failing integration tests: organizer 200 with empty children states `none`; approved guest
      200; co-organizer 200; no cookie/session 401; other organizer 404; pending, declined,
      removed, left guest 403 `not_a_member`; expired session 403; cancelled outing 404 for the
      organizer; unpaid outing: organizer 200 `open: false, closedReason: 'unpaid'`, guest 409
      `group_closed`; ended outing likewise with `ended`; response has no `notifyStatus`, email or
      token anywhere (deep key scan); no `Throttle` metadata on the controller.
- [ ] RED → implement → GREEN (`test:integration -- coordination`, `test`, `typecheck`, `lint`).

### Task 4: The writes (reports, questions, replies, close)

**Files:**

- Create: `dto/create-report.dto.ts`, `dto/create-question.dto.ts`, `dto/create-reply.dto.ts`,
  `dto/close-question.dto.ts`, `action-limiter.ts` (+ spec; same shape as 2b `TestLimiter`,
  30 per 60 s, key `<outingId>:<participantId>`).
- Modify: `coordination.controller.ts`, `coordination.service.ts`, `coordination-exceptions.ts`,
  `coordination.constants.ts`.
- Test: `apps/api/test/coordination.e2e-spec.ts`.

**Interfaces:**

- Produces: `CoordinationService.report(p, dto)`, `.ask(p, dto)`, `.reply(p, questionId, dto)`,
  `.close(p, questionId, dto)`, each `Promise<{ status: 200 | 201; body: CoordinationResponse;
pushRecipients?: string[] }>`; the controller sets the status with `@Res({ passthrough: true })`.
  `ask` returns `pushRecipients` (participant ids: current participants minus the asker, computed
  inside the transaction) only when it created a question; Task 5 sends to them.
- Private `writeTx(p, clientRef, fn)`: lock → now → `assertStillParticipant` → open check
  (`groupClosed`) → `ClientTap` lookup (replay → `{ status: 200, body }` with no write and no
  limiter use) → limiter (`too_many_actions`) → insert tap → `fn(tx, now)` → `loadWithin`.
- DTO validation per Global Constraints; cross-field rules (`observedMinutesAgo` only with
  `saw_earlier`, `place` only with the three whereabouts kinds) return 400 with the global
  validation shape.
- Behaviour: `report` → `not_found` for a foreign child; `no_longer` needs the reporter's current
  statement to be `with_me` (`not_with_child`). `ask` → existing open question for the child →
  200 with it (tap recorded); else per-person count in 15 min ≥ 5 → `too_many_questions`; create.
  No P2002 handling: `lockOuting` serialises every ask, so the `Promise.all` test proves one
  question; a violation would surface as 500. `reply` → `question_closed` unless open; the three whereabouts replies also create a
  `ChildReport` with `questionId`, linked by `reportId`. `close`, in this order: already
  closed with the same outcome → 200 unchanged; already closed with a different outcome →
  `question_closed`; `unresolved`/`canceled` need asker or manager by the fresh role
  (`cannot_close`); `resolved` needs `currentWithNow` non-empty (`not_sorted_yet`) and stores
  `sortedWith` as the joined names.

- [ ] Failing integration tests: each write's happy path updates the returned state (badge state,
      counts, timeline); `late` set when `elapsedMs = 180000`, and `tappedAt` clamped at 30 min;
      foreign child / foreign question → 404; closed group → 409 `group_closed` for organizer and
      guest; removed guest → 403; `no_longer` without a claim → 409; asking twice → second 200
      with the same id; `Promise.all` of two asks for one child → one question; 6th question in
      15 min → 429; reply to closed → 409; whereabouts reply moves the child's badge; Sorted
      without a current with_me → 409 `not_sorted_yet`; Sorted by a plain guest who did not ask →
      200; Cancel by that guest → 403 `cannot_close`; close twice same outcome → 200, different →
      409; `replay after close returns state` (replay an ask's `clientRef` after closing → 200,
      no new question); duplicate report `clientRef` → one row; 31st write in a minute → 429 and a
      replay is not counted; removed guest's fresh with_me no longer counts for Sorted; re-sending Sorted after the claim
      lapsed → 200; a co-organizer demoted before the write cannot Cancel another's question (403); invalid
      bodies (unknown field, bad UUID, `observedMinutesAgo` 7, place on `checking`, 61-char place,
      control-chars-only text) → 400 or stored as absent per Global Constraints.
- [ ] RED → implement → GREEN (`test:integration -- coordination`, `test`, `typecheck`, `lint`).

### Task 5: Push fan-out, reminders and the service worker

**Files:**

- Create: `apps/api/src/coordination/coordination-push.service.ts` (+ spec),
  `dto/create-reminder.dto.ts`.
- Modify: `apps/api/src/notifications/notifications.service.ts` (extract only the **gone** branch
  into a public `handleGone(sub: PushSubscription): Promise<boolean>` that runs its own locked tx,
  re-checks id + endpoint, deletes the row and resets that person to `not_confirmed`; `test()`
  keeps its own `testSentAt` write and calls `handleGone` for gone); `notifications.module.ts` (export `NotificationsService`);
  `coordination.module.ts` (import `NotificationsModule`, `PushModule`);
  `coordination.controller.ts`, `coordination.service.ts`; `apps/web/public/sw.js`,
  `apps/web/lib/sw.test.ts`.
- Test: `apps/api/test/coordination.e2e-spec.ts`.

**Interfaces:**

- Produces: `CoordinationPushService.notify(outingId: string, kind: 'question' | 'reminder',
recipients: string[] /* participant ids */): Promise<void>` — loads those participants'
  subscriptions (organizer = `memberId: null`), sends each with the exact payload, calls
  `handleGone` for a gone result (never touches `testSentAt`); logs one `coordination.push` line with `{ kind, sent, gone, failed }`.
  Never throws to the caller.
- `CoordinationService.remind(p, questionId, dto)` → open check (`question_closed`), `remindGate`
  (`reminder_limit` with `retryAfterSeconds`), remindable = asked with no reply; if nobody is
  remindable → 200 unchanged (tap recorded, nothing stored or sent). Otherwise stores
  `QuestionReminder { recipientCount }` and returns `pushRecipients`.
- Controller: after `ask` (created) and `remind`, call `notify` **after** the response body is
  built, without awaiting it inside the transaction (`void this.push.notify(...)` after the tx
  resolves; the e2e test awaits a test hook `CoordinationPushService.idle()`).
- Recipients come from the write: `ask`'s `pushRecipients` (Task 4) and `remind`'s.
- `sw.js`: `kind === 'question'` / `'reminder'` show the fixed title/body/tag with `renotify:
true` and `data.url`; `test` unchanged; anything else ignored.

- [ ] Failing tests: question push goes to every other current participant with a subscription
      (fake provider `sent` payloads equal exactly `{"kind":"question","url":"/g/<id>"}` /
      `"/outings/<id>"`), not to the asker, not to a left member; payload contains no child name,
      text or place; fake `gone` deletes the subscription and resets that person to
      `not_confirmed`; reminder goes only to non-repliers; second reminder within 2 min → 429 with
      `retryAfterSeconds` ≈ 120; a question push leaves the
      recipient's `testSentAt` null; 4th reminder → 429 with null; reminder on a closed question →
      409; the 2b test-send tests still pass; `sw.test.ts` covers both new kinds and an unknown
      kind.
- [ ] RED → implement → GREEN (`test`, `test:integration`, web `test -- sw`, `typecheck`,
      `lint`).

### Task 6: Web wording, API client and the polling hook

**Files:**

- Create: `apps/web/lib/coordination.ts` (+ test), `apps/web/lib/coordination-api.ts` (+ test),
  `apps/web/lib/use-coordination.ts` (+ test).
- Modify: `apps/web/lib/use-polling.ts` only if needed for the in-flight guard (keep its existing
  behaviour and tests).

**Interfaces — Produces:**

- `coordination.ts` (pure): `badgeText(child: ChildStatus, viewerId: string, now: number): string`;
  `tone(state: ChildState): 'with' | 'seen' | 'none' | 'stale'` (`earlier` and `unclaimed` →
  `none`); `statementLine(s: StatementView, childName: string, viewerId: string, now: number):
string` (e.g. `Sam can see Mia, by the steps · 4 min ago`, `You're with Mia`, `Sam is no longer
with Mia`, `Sam saw Mia earlier (about 10 min before) · 2 min ago`, plus ` · Sent late: tapped
10:02, arrived 10:09` when late, `(left the group)` after the name when left);
  `REPORT_LABELS` / `REPLY_LABELS` (spec button text); `questionSummary(q: QuestionView): string`
  (`Where is Mia? · asked by Sam · 3 of 5 replied`); `outcomeText(entry)` (`Sorted: with Sam`,
  `Closed without an answer`, `Cancelled`).
- `coordination-api.ts`: every function takes `call: <T>(path: string, init?: RequestInit) =>
Promise<T>` first — the organizer page passes `useAuthedApi()` (so a 401 goes to /sign-in), the
  guest page passes `apiFetch`. `getCoordination(call, outingId)`, `postReport(call, outingId,
body: Omit<ReportBody, 'elapsedMs'>, tap: Tap)`, `postQuestion`, `postReply`, `postReminder`, `postClose`, each
  returning `CoordinationResponse` or throwing the existing `ApiError`; `newTap(): Tap` = `{
clientRef: crypto.randomUUID(), at: performance.now() }`; `elapsedMs` computed at send time
  as `Math.round(performance.now() - tap.at)`.
- `use-coordination.ts`: `useCoordination(call, outingId: string): { data; connected:
boolean; lastUpdated: number | null; now: number; apply(r: CoordinationResponse): void;
refresh(): void }` — polls every 5 s through `usePolling`, skips a tick while one read is in
  flight. Ordering without trusting clocks: a read's response is dropped if any write response was
  applied after that read was **sent**; a write response is always applied. A failed read sets
  `connected: false` (data kept), the next success sets it true. `now` updates every 1 s so ages
  keep counting between polls and while disconnected; it is **server time**: `Date.now() +
offset`, where `offset = serverNow − Date.now()` taken when each response arrives, so a wrong
  phone clock has no effect.
- `coordination.ts` also exports `displayState(child: ChildStatus, now: number): ChildState` and
  `freshWithNow(child, now)`: the device re-derives freshness from `withNow[].since` and
  `latest.at` against `now`, so a "With me now" lapses to `stale` (and a fresh sighting to
  `stale`) on time even between polls or offline. `badgeText` uses `displayState`.

- [ ] Failing tests: every badge rule state renders the spec text with "you" wording; no output of
      any function matches `BANNED_COPY` across a table of fixtures; `drops a read sent before the
last applied write`; `now ticks every second while disconnected`; `lapses to stale while offline`; `device clock 1 h
off shows the same ages`; `organizer 401 goes to
sign-in through the passed caller`; `skips a tick while a read is in flight`; `connected false after a failed
read and true after the next`; `retry reuses clientRef and sends a larger elapsedMs`.
- [ ] RED → implement → GREEN (`pnpm --filter @rallvo/web test`, `typecheck`, `lint`).

### Task 7: The "Right now" section on both pages

**Files:**

- Create in `apps/web/components/coordination/`: `coordination-dashboard.tsx`, `child-card.tsx`,
  `report-sheet.tsx`, `question-card.tsx`, `action-button.tsx` (shared "Not sent. Try again."
  state), each with a `.test.tsx`.
- Modify: remove the now-wrong line "Coordination opens at the start time." from
  `apps/web/components/guest/guest-group.tsx` and `apps/web/components/organizer/pay-card.tsx`,
  and update `guest-status.test.tsx` / `pay-card.test.tsx` to assert it is gone (spec decision 2).
- Modify: `apps/web/components/guest/guest-group.tsx` (render the dashboard above the existing
  content when the guest response is open and approved), `apps/web/app/(organizer)/outings/[id]/page.tsx`
  or `components/organizer/group-section.tsx` (render it above `GroupSection` when the outing is
  paid; read-only when `open` is false).

**Interfaces:** Consumes Task 6.

- Look: Ink-log card style from `components/demo/children-card.tsx` and `BADGE` from
  `components/demo/demo-badges.ts` (stale = dashed card + clock icon + sr-only "Out of date");
  heading "Right now"; 390 px first, 640 px max; every button ≥ 44 px tall with visible focus.
- `ChildCard`: name, badge, line, "Also:" lines, "Ask for an update." when stale; a "More" toggle
  (`aria-expanded`) reveals Recent reports and the actions: "With me now", "I can see them",
  "I saw them earlier", "No longer with me" (only when `viewerCanEndClaim`), "Where is <name>?"
  (opens the existing question when `openQuestionId` is set).
- `ReportSheet`: optional "Where? (optional)" text input (`maxLength` 60), and for saw-earlier a
  radio group "About when?" with `5 min ago`, `10 min ago`, `15 min ago`, `30 min ago`, `1 hour
ago`, `Not sure`; "Send" and "Cancel". The question variant has "Your question (optional)"
  (`maxLength` 140).
- `QuestionCard`: summary line, question text as a quote, the six reply buttons (place/when sheet
  for the three whereabouts replies), the asked list (latest reply or italic "No reply yet"),
  "Remind the N who haven't replied" (hidden when `remindableCount` is 0 or `remindersLeft` is 0;
  disabled with "You can remind again in 1 min" while `remindRetryAfterSeconds` > 0), "Mark as
  sorted" (disabled with "Someone needs to tap With me now first." when `!canMarkSorted`),
  "Close without an answer" and "Cancel question" (only when `viewerCanCancel`), and a timeline
  toggle. Closed questions render collapsed with `outcomeText`.
- Dashboard: open questions first, then children, then closed questions; a `role="status"` line
  "No connection. Last updated 10:02." when `!connected`; status changes after a write announced
  through one `role="status"` region; errors `role="alert"`; 429/409 messages from the API body.

- [ ] Failing component tests: each badge state; Also list; More toggle `aria-expanded`; No
      longer button visibility; question card button states (sorted disabled text, remind hidden /
      disabled / enabled, cancel visibility); "No reply yet" italic and never "No"; no-connection
      banner; a failed write shows "Not sent. Try again." and the retry calls the API with the same
      `clientRef`; rendered text passes `BANNED_COPY`; guest page shows "Right now" only when
      open; organizer page shows it only when paid.
- [ ] RED → implement → GREEN (web `test`, `typecheck`, `lint`).

### Task 8: End-to-end, docs and the CI mirror

**Files:**

- Create: `apps/web/e2e/coordination.spec.ts`.
- Modify: `docs/DESIGN.md` §9 (row: "Phase 3: Right now dashboard, reports, questions" — Built
  2026-12-25, founder review pending, after-screenshots in the PR).

**Steps:**

- [ ] Reuse `organizer-helpers.ts` and the `group-onboarding.spec.ts` set-up (organizer sign-in,
      pay, link, guest joins and is approved); Chromium only; note the per-IP sign-in and join
      budget totals in a comment as the existing specs do.
- [ ] Flow with two contexts: organizer adds a child; guest taps With me now with place "By the
      steps" → organizer sees "With <guest>" within 10 s; organizer taps "Where is <child>?"
      with text → guest sees the question, replies "Checking" → organizer sees "1 of 1 replied";
      Mark as sorted disabled; guest replies "With me now" → organizer marks sorted → both see
      "Sorted: with <guest>". axe (no serious/critical) on the dashboard and an open question card
      at 390 px.
- [ ] CI mirror in the Rallvo-landing worktree via the SDD workspace `sync-e2e.sh`: audit,
      `db:generate`, `format:check`, `lint`, `typecheck`, `test`, `test:integration`, `build`,
      the shared require check, legal test with `LEGAL_VALUES_REQUIRED=1`,
      `bash infra/scripts/check.sh`, Playwright with `PLAYWRIGHT_PORT=3300
PLAYWRIGHT_API_PORT=3301`. All green. Do not commit.
