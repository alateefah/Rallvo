# Group updates and activity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Participants post group updates and reply I'm in / Not me / On my way / At the meeting
point with optional notes; adults-only groups get people cards; Right now gets Now / Activity tabs
with a group-wide activity feed; question replies take notes; updates go into the report and are
purged at cleanup.

**Architecture:** Two new tables (`GroupUpdate`, `UpdateReply`) on the shared statement sequence,
handled by the existing `CoordinationService.writeTx` and `ParticipantGuard`; pure builders in
`coordination/domain/` for the update view, people states and the activity feed; the read gains
`update`, `people`, `activity`, `activityCursor`; one new paging route; the Phase 4 push dispatch
learns kind `update`; the web dashboard gains a tab switch, an update card, people cards and an
Activity list.

**Tech Stack:** NestJS 11, Prisma 6 / Postgres 17, Next.js 15 / React 19 / Tailwind, Jest,
Supertest, Playwright + axe.

**Spec:** `docs/superpowers/specs/2026-12-26-group-updates-activity-design.md` (read it; all copy,
codes, limits and ordering rules come from it verbatim). Mockup (Option B):
https://claude.ai/artifact/T5a7xpLwFwCFptfD874C7y

## Global Constraints

- Node 26, pnpm 9 (`pnpm exec prettier`, never `npx`). Never run `pnpm build` in the main folder.
  Never touch port 3000. Never run host `terraform`. Never read or print `apps/api/.env`,
  `packages/database/.env`, `apps/web/.env.local`.
- Never stage, edit or revert `infra/bootstrap/versions.tf`,
  `apps/web/app/(organizer)/outings/[id]/page.tsx` or its `page.test.tsx` — another session's
  uncommitted work. If a task needs to
  change the outing page, stop and report instead.
- NestJS layout: types in `dto/`, pure logic in `domain/` (no Nest/Prisma imports), constants in
  `coordination.constants.ts`, exceptions in `coordination-exceptions.ts`.
- Limits: `UPDATE_TEXT_MAX = 200`, `NOTE_MAX = 140` (both in `@rallvo/shared`), both through the
  Phase 3 `cleanText`/`CleanedText`; 5 updates per person per 15 min (DB count, 429
  `too_many_updates`); at most one update push per outing per 2 minutes; the Phase 3 per-participant
  action limiter on every write.
- Error codes: `own_update` 409, `update_closed` 409, `cannot_close` 403 (existing), `not_found`
  404, `too_many_updates` 429, bad cursor 400, plus Phase 3's guard and `group_closed`.
- Update reply labels: `in` "I'm in", `not_me` "Not me", `on_my_way` "On my way",
  `at_meeting_point` "At the meeting point".
- Push `update`: payload exactly `{"kind":"update","url":…}`; service worker title `Rallvo`, body
  `Someone in your group posted an update. Open Rallvo to see it.`, tag `rallvo-update`,
  `renotify: true`.
- Activity order: server time newest first (`receivedAt`; `createdAt` for asked; `sentAt` for
  reminders; `closedAt` for closes), one lexicographic key `(at, typeRank, seq ?? 0, id)`; the
  cursor encodes the whole key. 20 in the read, 50 per page.
- Notes never appear in child views (badge, line, Also, Recent reports).
- Copy passes `BANNED_COPY`; no names, text, notes or places in pushes or logs.
- Implementers do not commit.

## Review Focus

1. A manager who posted the update tries to reply → 409 `own_update` and no reply row shows
   (Task 3 test `poster of any role cannot reply`).
2. A late tap (`elapsedMs` 25 min) arrives after older pages were loaded → it shows at the top of
   Activity, not inside a loaded page (Task 2 `late tap sorts by server time`; Task 6
   `merges pages by id`).
3. Two posts at once → exactly one open update (Task 3 concurrency test).
4. A queued update reply whose update was replaced → dropped with the spec notice (Task 6).
5. Alerts off mid-outing: alert entries vanish from Activity, alert-written reports remain as plain
   reports (Task 2).

---

### Task 1: Schema, migration and shared types

**Files:** `packages/database/prisma/schema.prisma`; new
`packages/database/prisma/migrations/20261226200000_group_updates/migration.sql`;
`packages/shared/src/index.ts`; test `apps/api/test/partial-index.e2e-spec.ts`.

**Produces:**

- Enums `UpdateReplyKind { in not_me on_my_way at_meeting_point }`, `UpdateStatus { open replaced
closed }`; models `GroupUpdate` and `UpdateReply` exactly as the spec's Data model, both with
  `seq BigInt @unique @default(dbgenerated("nextval('coordination_statement_seq'::regclass)"))`;
  `GroupUpdate.pushedAt DateTime?`; `QuestionReply.note String?`; back-relations on `Outing` and `Member`.
- Hand-written partial unique index `group_update_one_open_per_outing` on `("outingId") WHERE
"status" = 'open'`, commented in the schema like the 2a/3 ones.
- Shared: `UPDATE_TEXT_MAX`, `NOTE_MAX`, `UPDATE_REPLY_KINDS` / `UpdateReplyKindValue`,
  `UpdateStatusValue`; `StatementView.note: string | null`; `UpdateReplyView`, `UpdateView`,
  `PersonStatus`, `ActivityEntry` (union below), `ActivityPage { entries: ActivityEntry[]; cursor:
string | null }`; `CoordinationResponse` gains `update`, `people`, `activity`,
  `activityCursor`; bodies `UpdateBody { text; elapsedMs; clientRef }`, `UpdateReplyBody { kind;
note?; elapsedMs; clientRef }`, `UpdateCloseBody { clientRef }`; `ReplyBody.note?`.
- `ActivityEntry = { id: string; at: string; tappedAt: string | null; late: boolean; by:
ParticipantRef | null } & (` `{ kind: 'report'; childName: string; report: ReportKindValue;
place: string | null; observedAt: string | null; note: string | null }` | `{ kind:
'question_asked'; childName; text: string | null }` | `{ kind: 'question_reply'; childName;
reply: ReplyKindValue; note: string | null }` | `{ kind: 'reminder'; childName; recipientCount:
number }` | `{ kind: 'question_closed'; childName; outcome: QuestionOutcomeValue; sortedWith:
string | null }` | `{ kind: 'alert_raised'; childName; note: string | null }` | `{ kind:
'alert_response'; childName; response: AlertResponseKindValue; note: string | null }` | `{ kind:
'alert_closed'; childName; outcome: AlertOutcomeValue }` | `{ kind: 'update_posted'; text:
string }` | `{ kind: 'update_reply'; reply: UpdateReplyKindValue; note: string | null }` | `{
kind: 'update_closed' })`. `at` is the server time used for ordering.

- [ ] Failing test: two `open` updates in one outing violate the index; `open` + `replaced` succeed;
      `open` in two outings succeed.
- [ ] RED → implement (hand-written SQL; check with `prisma migrate diff` against the shadow DB
      `postgresql://rallvo:rallvo@localhost:5433/rallvo_shadow`: only hand-written indexes differ)
      → `pnpm db:generate`, fix compile errors with empty placeholders (`update: null, people: [],
activity: [], activityCursor: null`, `note: null`) → GREEN `test:integration --
partial-index`, `pnpm typecheck`.

### Task 2: Pure builders

**Files (create, each + `.spec.ts`) in `apps/api/src/coordination/domain/`:** `update-view.ts`,
`people.ts`, `activity-feed.ts`, `activity-cursor.ts`; modify `question-view.ts` (note) and
`statement.ts` / `statement-rows.ts` as needed.

**Produces:**

- `updateView(input: { update: UpdateRow; replies: UpdateReplyRow[]; participants:
Map<string, ParticipantInfo>; viewerId: string; viewerIsManager: boolean; open: boolean }):
UpdateView` — asked = current participants minus the poster; latest reply per person;
  `viewerCanReply = open && viewerId !== poster`; `viewerCanClose = open && (poster || manager)`.
- `peopleStatus(input: { update: UpdateView | null; participants; order: string[] }):
PersonStatus[]` — states `posted` / `replied` / `waiting` / `idle` per the spec table.
- `activityFeed(input: { reports; questionReplies; questions; reminders; alerts?;
alertResponses?; updates; updateReplies; participants; childNames: Map<string, string> }):
ActivityEntry[]` — every entry kind, the spec's order and ties, reply- and response-written
  reports shown once as the report (carrying the reply's note), `update_closed` only for
  `closed`, alert entries only when `alerts` is passed, alert-written reports always as reports.
  Row types live in `statement.ts`.
- `interface SortKey { at: number; typeRank: number; seq: bigint | null; id: string }`;
  `activityFeed` returns `{ entry: ActivityEntry; key: SortKey }[]` sorted by the lexicographic
  key `(at, typeRank, seq ?? 0, id)` descending; `encodeCursor(k: SortKey): string`,
  `decodeCursor(c: string): SortKey | null`, `pageAfter(feed, key: SortKey | null, size):
ActivityPage` (entries strictly after the key).
- `question-view.ts`: the asked list `latest` and the timeline `reply` carry `note`.

- [ ] Failing tests: `poster is not asked`, `latest update reply wins`, `left replier keeps
Activity entry but leaves counts`, `viewerCanReply false when closed group`, people
      `posted/replied/waiting/idle`; activity: one test per entry kind with exact fields, `orders
by server time with seq ties`, `late tap sorts by server time`, `every page join equals the full feed` (property test over
      random feeds with equal times, mixed seq and no seq), `reply-written report shown
once with place and note`, `replaced update has no closed entry`, `alerts hidden when off
but alert-written reports remain`, `left adult marked`, cursor `round trip`, `bad cursor →
null`, `pageAfter returns 50 and a null cursor at the end`; question-view `note on asked and
timeline`; child-status `note never in child views`.
- [ ] RED → implement → GREEN (`pnpm --filter @rallvo/api test -- coordination/domain`, `lint`).

### Task 3: Update writes, the read and question notes

**Files:** create `dto/create-update.dto.ts`, `dto/create-update-reply.dto.ts`,
`dto/close-update.dto.ts`; modify `dto/create-reply.dto.ts` (`note`), `coordination.service.ts`,
`coordination.controller.ts`, `coordination-exceptions.ts`, `coordination.constants.ts`; test
`apps/api/test/coordination.e2e-spec.ts` (or a new `updates.e2e-spec.ts` reusing its fixtures).

**Produces:** `CoordinationService.postUpdate(p, dto)`, `.replyToUpdate(p, updateId, dto)`,
`.closeUpdate(p, updateId, dto)`, each `Promise<WriteResult>` through `writeTx`; `postUpdate` returns `pushRecipients` (current participants minus the poster) only when it
created an update **and** no update in the outing has `pushedAt` within the last 2 minutes; then it
sets `pushedAt = now` in the same transaction. `CoordinationPushKind` gains `'update'`, passed by
the controller as `pushKind` like questions (so the dispatch recheck applies). `WriteLog.event`
gains the three update events. `loadWithin` fills `update`,
`people` (Task 2) and stores `note` on question replies. Routes as the spec's API table.

- [ ] Failing tests: post → 201 with `update` set and the previous one `replaced`; `Promise.all`
      of two posts → one open; 6th post in 15 min → 429 `too_many_updates`; reply → counts and
      people update; `poster of any role cannot reply` (organizer and guest posters) → 409
      `own_update`; reply to replaced/closed → 409 `update_closed`; close by poster, organizer,
      co-organizer → 200, by another guest → 403; close twice → 200; close a `replaced` update → 409
      `update_closed`; a second post within 2 min returns no `pushRecipients`, and a post 2 min after
      the last **pushed** one pushes even if a silent post came between; replay of each write's
      `clientRef` → 200, no new row; foreign `uid` → 404; closed group → 409 `group_closed` for
      every update write; text and note validation (201 chars, 141 chars, control-only text →
      400, unknown field → 400); question reply `note` stored and shown in the asked list, absent
      from `children[*]`; the full Phase 3/4 suites still pass.
- [ ] RED → implement → GREEN (`test`, `test:integration`, `typecheck`, `lint`).

### Task 4: Activity in the read, the paging route, and the update push

**Files:** modify `coordination.service.ts` (load activity rows, `activityFeed`, slice 20,
`activityCursor`; `activityPage(p, cursor)`), `coordination.controller.ts` (`GET activity`),
`coordination-push.service.ts` and `dto/push-kind.dto.ts` (kind `update`, per-outing 2-minute cap),
`apps/web/public/sw.js`, `apps/web/lib/sw.test.ts`; tests in the coordination e2e spec and
`coordination-push.service.spec.ts`.

**Produces:** `CoordinationService.activityPage(p: Participant, cursor: string):
Promise<ActivityPage>` (shared lock, same participant and open checks as the read; bad cursor →
400). Activity runs its **own unwindowed queries** — every question, reminder, alert, alert
response, update and update reply of the outing — never the dashboard's 60-minute question and
alert arrays. The push cap itself is in Task 3 (`pushedAt`).

- [ ] Failing tests: read returns 20 newest and a cursor; a question closed more than 60 minutes
      ago still has its asked, reminder and closed entries; paging returns the next 50 then null;
      entries include a question, a reply with note, a reminder, an update and its reply; alert
      entries present only with `URGENT_ALERTS_ENABLED`; a late report sits at the top; guest and
      organizer see the same feed; removed guest → 403 on the route; push payload exact, not to
      the poster, not to a left member; `sw.js` shows the
      update notification and ignores unknown kinds.
- [ ] RED → implement → GREEN (`test`, `test:integration`, web `test -- sw`, `typecheck`, `lint`).

### Task 5: Report and cleanup

**Files:** `apps/api/src/reports/dto/report-snapshot.dto.ts`, `reports.service.ts`
(`loadSnapshot`), `domain/build-report.ts`, `domain/report-copy.ts` and specs;
`packages/shared` `ReportTotals`; the PDF renderer's totals list (in `apps/api/src/reports/pdf/`)
and its test; `apps/web/components/organizer/report/report-view.tsx` (its hand-written totals
list) and its test; `apps/api/src/closure/domain/purge-plan.ts` **and the matching model cases in
`PurgeService.query()`** (`purge.service.ts`); tests
`build-report.spec.ts`, `purge-coverage.spec.ts` (passes once listed), the closure/report
integration specs.

- [ ] Failing tests: report rows "Posted an update" (detail text), reply label (detail note),
      "Closed the update" only for `closed`; question reply note as detail; reply-written report
      detail `place · “note”`; totals `updates`, `updateReplies`; purge deletes updates and replies
      (`updateReply`, `groupUpdate` right after `childReport`, with their `PurgeService.query()` cases)
      and the verify count is zero for both; the PDF and the web report show the two new totals;
      coverage test green.
- [ ] RED → implement → GREEN (`test`, `test:integration`, `typecheck`, `lint`).

### Task 6: Web wording, API client and waiting list

**Files:** `apps/web/lib/coordination.ts` (or a new `apps/web/lib/activity-words.ts`) + tests;
`apps/web/lib/coordination-api.ts` (`postUpdate`, `postUpdateReply`, `postUpdateClose`,
`getActivityPage`, `note` on `postReply`); `apps/web/lib/outbox.ts`, `use-outbox.ts` + tests;
`apps/web/lib/use-coordination.ts` (activity merge) + tests.

**Produces:** `UPDATE_REPLY_LABELS`; `activityText(e: ActivityEntry, viewerId: string): { text:
string; quote: string | null }` ("You posted an update", "Priya: I'm in", "Priya is with Mia",
"Question about Mia sorted: with Priya", etc., with "Sent late · tapped 10:02" appended by the
caller when late); `personBadge(s: PersonStatus): { text; tone }`; outbox item kind
`update_reply` (`childId: null`, `updateId`), resend via `postUpdateReply`, 409 `update_closed`
→ notice `Not sent: that update was replaced or closed.` (added to `answeredMessage`);
`decodeOutbox` **skips** an item it can't read instead of discarding the whole list (so an old
bundle and a new one never wipe each other's queue); `isUrgentChild` is only called when `childId`
is a string; `useActivity(initial, cursor)` merging
pages by id.

- [ ] Failing tests: wording for every entry kind with and without "you"; `BANNED_COPY` over a
      fixture table; outbox stores, restores (old saved items without the new kind still load),
      resends and drops `update_reply` per the spec; a stored list with one unreadable item
      keeps the others; `merges pages by id` (poll page replaces the
      newest, older pages kept, duplicate ids once).
- [ ] RED → implement → GREEN (web `test`, `typecheck`, `lint`).

### Task 7: Tabs, update card, people cards, Activity, note rows

**Files:** create in `apps/web/components/coordination/`: `right-now-tabs.tsx`,
`update-card.tsx`, `post-update-row.tsx`, `people-list.tsx`, `activity-list.tsx` (+ tests);
modify `coordination-dashboard.tsx`, `question-card.tsx`, `action-rows.tsx`, `report-sheet.tsx`
as needed, and their tests.

- Layout per the spec's Web section: banners, waiting list and open alerts above the tabs; tab
  switch (`role="tablist"`, Left/Right/Home/End, `aria-selected`, `aria-controls`, ink when
  selected, 44 px); Now order questions → update → pills/panel or people → "Post a new update" →
  closed items; Activity list with "Show earlier" and "Nothing shared yet.".
- Reply rows: place + note + one Send for the whereabouts replies; note + Send for the other three.

- [ ] Failing tests: tabs keyboard and `aria`; alerts visible on both tabs; update card rows,
      poster sees Open and no replies, Close only when `viewerCanClose`; people cards only with no
      children, each state's text, note quoted; post row copy and `maxLength`; Activity entries,
      Show earlier, empty state; question reply note field on all six, the three former one-tap
      replies now need Send; rendered text passes `BANNED_COPY`.
- [ ] RED → implement → GREEN (web `test`, `typecheck`, `lint`).

### Task 8: End-to-end, docs, CI mirror and screenshots

**Files:** modify `apps/web/e2e/coordination.spec.ts` (and `alerts.spec.ts` only where it taps a
former one-tap reply); `docs/DESIGN.md` §9 row "Group updates and activity: Now / Activity tabs,
update card, people cards (Option B)" — Approved 2026-12-26 with the board link.

- [ ] In `coordination.spec.ts`, **before** Mia is added (no new sign-in: the per-IP budget is
      spent): organizer posts "Meet at the main gate at 3", guest sees the update and replies "I'm
      in" with note "Saving seats", organizer's people card shows "I'm in" and the note, both
      Activity tabs show the entries; axe on both tabs at 390 px. Then the existing flow, with
      "Checking" now tap + Send.
- [ ] Recreate the CI worktree from this branch's files only: the controller runs
      `git worktree add ../Rallvo-landing HEAD` and copies in only this plan's changed files (never
      the other session's `page.tsx` / `page.test.tsx` edits), then runs the full mirror: audit, `db:generate`,
      `format:check`, `lint`, `typecheck`, `test`, `test:integration`, `build`, shared require,
      legal with `LEGAL_VALUES_REQUIRED=1`, `bash infra/scripts/check.sh`, Playwright with
      `PLAYWRIGHT_PORT=3300 PLAYWRIGHT_API_PORT=3301`. All green.
- [ ] After-screenshots (390/1280) of both tabs for an adults-only and a with-children group,
      taken against servers running from that worktree, so they show only this
      branch's code.
