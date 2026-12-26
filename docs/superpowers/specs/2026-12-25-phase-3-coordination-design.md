# Phase 3: coordination (FR-201 to FR-205)

Status: draft, 2026-12-25. Implements FR-201 (dashboard), FR-202 (routine activity) and
FR-203/204/205 (whereabouts requests) from _Rallvo MVP Functional Requirements and Implementation
Plan_ v1.0. Builds on Phase 2a (group, children, guest sessions) and Phase 2b (Web Push set-up).

The founder asked for this run to go from spec to review-ready build without questions. Every
decision Claude made alone is listed in "Decisions made without the founder" at the end, for
correction before anything is committed.

## Why

During the outing, adults need one shared picture of the children: who last said they were with
each child, who could see them, and how old that information is. When nobody knows, any adult
needs a quick, structured way to ask "Where is Mia?" and get one-tap answers from the others,
without a chat thread and without anyone's silence being read as a "no". This is the core of the
product the homepage and `/demo` already describe; Phase 3 makes it real.

## Goals

- Every approved adult (guest, co-organizer) and the organizer sees a dashboard of the group's
  children: the latest report, who made it, how old it is, and who (if anyone) has said they are
  with the child right now. Old, unknown and "no connection" states are obvious.
- Any of them can report, in one or two taps: **With me now**, **I can see them**, **I saw them
  earlier** (with roughly when), **No longer with me**, each with an optional short place.
- Any of them can ask **Where is [child]?** with an optional short question. Everyone else is
  asked, gets a best-effort push notification, and answers with one of six replies. Replies are
  counted; people who have not answered show "No reply yet".
- Anyone can send one reminder at a time to the people who have not answered, within limits.
- The person who asked, the organizer or the co-organizer closes the question as **Sorted**,
  **Closed without an answer** or **Cancelled**. Each question keeps a timeline.
- Two devices see the same state within a few seconds; conflicting reports are both visible.

## Non-goals (this phase)

- Urgent alerts, alert acknowledgments, venue-staff guidance (Phase 4, FR-206). FR-201's "active
  urgent alerts" line on the dashboard is therefore **deferred to Phase 4**; Phase 3 delivers the
  rest of FR-201, and Phase 4 adds alerts to the same dashboard.
- Delivery receipts or "seen" states for push (Phase 4, FR-207). Phase 3 never says a
  notification arrived or was seen.
- Queuing actions offline in the background, or a service-worker cache (Phase 4).
- WebSockets or server-sent events (see Decisions: polling).
- The end-of-outing report, closing the outing, and deleting coordination data (Phase 5).
- GPS, maps, photos, or any location the device measures.
- Free-form chat, replies with typed notes, or editing/deleting a report once sent.
- Group updates ("I'm in / On my way" from the demo's adults-only stories). Not in FR-201..205.

## Anti-goals (a failure even if it works)

- A child shown as "with" an adult because of a sighting, an earlier sighting, an old claim, a
  claim the adult has since replaced, or a claim by someone no longer in the group.
- Anyone's silence shown or counted as a negative answer.
- A newer report silently hiding a different, still-current one (two adults both saying "With me
  now" must both show).
- A question closing on its own because everyone answered.
- Child names, the outing name, the question text or any place in a notification's text or
  payload, or in operational logs.
- Copy using safe, tracked, guaranteed, found or monitor (DESIGN.md §6), or claiming supervision.
- A pending, declined, removed or left adult, an expired guest session, or another outing's
  organizer reading or writing any of this.

## Who can do what

| Action                          | Organizer | Co-organizer | Approved guest | Anyone else |
| ------------------------------- | --------- | ------------ | -------------- | ----------- |
| See the dashboard and questions | yes       | yes          | yes            | no          |
| Report about any child          | yes       | yes          | yes            | no          |
| Ask "Where is …?" about a child | yes       | yes          | yes            | no          |
| Reply to a question             | yes       | yes          | yes            | no          |
| Send a reminder                 | yes       | yes          | yes            | no          |
| Close a question as Sorted      | yes       | yes          | yes            | no          |
| Close as Cancelled / no answer  | yes       | yes          | if they asked  | no          |

"Anyone else" includes pending, declined, removed and left adults, guests whose session has
expired, and other organizers. The guard copies `GroupActorGuard` exactly: no organizer session and
no guest cookie → 401; a signed-in organizer who does not own the outing and has no valid guest
cookie → 404; a guest cookie that is unknown, expired, or for a member who is not approved → 403
`not_a_member`. A cancelled outing (or one that does not exist) is 404 for everyone, because the
owner check excludes cancelled outings, as in 2a.

Coordination is open exactly when the 2a group is open: paid, pass valid, outing not ended, not
cancelled (`setupState(...).open`). This includes the time before the start, so a group can test
it. When it is not open, every write returns the 2a `group_closed` 409 with its `closedReason`, and
the read follows the 2a rule: the organizer can still read it; guests see the existing closed page.

## Whereabouts model

### Reports (FR-202)

A **report** is one adult's statement about one child:

| Kind          | Button               | Meaning                                                 | Extra fields                   |
| ------------- | -------------------- | ------------------------------------------------------- | ------------------------------ |
| `with_me`     | "With me now"        | The adult says they are with the child now.             | place (optional)               |
| `can_see`     | "I can see them"     | A current sighting. Not the same as being with them.    | place (optional)               |
| `saw_earlier` | "I saw them earlier" | A past sighting.                                        | place (optional), roughly when |
| `no_longer`   | "No longer with me"  | Ends this adult's "with me" claim. Assigns nobody else. | none                           |

Stored for every report: outing, child, reporter (a member, or the organizer), kind, place, the
observed time (`saw_earlier` only), `receivedAt` (server clock), `tappedAt` (computed by the
server, see below), and the question it answered if any.

- **Place** is optional plain text, trimmed, 1–60 characters after trimming, control characters
  removed. It is shown as typed, never parsed.
- **Roughly when** for `saw_earlier` is one of: 5, 10, 15, 30 or 60 minutes ago, or "Not sure".
  The server stores `observedAt = tappedAt − minutes` (the choice was made at tap time), or null for
  "Not sure". The device never sends a clock time.
- **No longer with me** is accepted only when the adult's own latest statement about that child is
  a `with_me` (current or old). Otherwise 409 `not_with_child`. The button only shows in that case.

### Time, lateness and retries

- The server clock decides order (`receivedAt`). Device clocks are never trusted: the device sends
  `elapsedMs`, how long ago the button was pressed, measured with `performance.now()` at send time
  (0 on a first attempt that goes straight out; larger on "Try again").
- The server computes `tappedAt = receivedAt − elapsedMs`, with `elapsedMs` clamped to
  `[0, 30 min]`. If `elapsedMs ≥ 2 min`, the report is **sent late** and the screen says so ("Sent
  late: tapped 10:02, arrived 10:09").
- A report's age is counted from `tappedAt` (never later than `receivedAt`), so a late report never
  looks fresher than it is. A wrong phone clock has no effect.
- Every write carries a `clientRef` (a UUID the device makes once per tap). Each accepted write
  first records `(outingId, clientRef)` in a `ClientTap` table. A second write with the same
  `clientRef` in the same outing does nothing and returns the current state (200), even when the
  first one returned an existing question or the question has since closed. This covers double
  taps and "Try again" after a timeout. A reply that also creates a report records one tap (the
  reply's), not two.

### What a child's card shows (FR-201)

Computed on the server at read time. "Fresh" means age under **15 minutes**
(`STALE_AFTER_MINUTES`, the demo's threshold).

**Current statements.** For each current participant (approved adults and the organizer), their
**current statement** about the child is their newest report or question reply about that child,
of any kind. Any newer statement replaces their older one. Adults who have left or been removed
have no current statement: their reports appear only under Recent reports and in timelines,
marked "(left the group)", and never set the badge, the state or the Sorted gate.

The badge comes from the current statements only, in this order:

1. **With** (`with`) — the participants whose current statement is a fresh `with_me` ("With Sam",
   "With you and Sam").
2. Else the current statements of kind `can_see` or `saw_earlier`: the newest **fresh** one decides
   (a late, old tap never hides a fresh sighting); if none is fresh, the newest one does:
   - fresh `can_see` → "Sam can see them" (`seen`);
   - fresh `saw_earlier` → "Sam saw them earlier" (`earlier`, neutral tone; it never makes a card
     current);
   - not fresh → "Out of date · 40 min ago" (`stale`, dashed card).
3. Else a current statement that is a `with_me` but not fresh → "Out of date · 40 min ago"
   (`stale`).
4. Else, if the child has any report at all → "No one has said they're with them" (`unclaimed`).
   This covers `no_longer`, "Not with me", "Checking" and "Unable to check".
5. Else → "No update yet" (`none`).

**Report line.** The line under the badge describes the statement that set it ("Sam can see Mia,
by the steps · 4 min ago"; for `with`, the newest of the fresh `with_me` statements; for `unclaimed`, the newest current statement of any kind, e.g. "Sam is no longer with Mia · 2 min ago"). It adds "Sent late"
when marked, and ends with "Ask for an update." when stale.

**Other reports, always visible.** Under the report line, the card lists every other fresh current
statement of kind `with_me`, `can_see` or `saw_earlier` that was not used for the badge, up to 2,
then "and 3 more" ("Also: Alex can see them, by the exit · 1 min ago"). So a "With Sam" badge
never hides a newer sighting somewhere else.

**Recent reports**: each card expands to the child's last 10 reports (everyone, including adults
who left), newest first, each with reporter, kind, place, age and the late mark.

Children have no pronoun in the data model, so card copy uses "them" or the child's name.

### Dashboard extras

- **Open questions** show at the top ("Where is Mia? · asked by Sam · 3 of 5 replied").
- **No connection**: if a refresh fails, a banner says "No connection. Last updated 10:02." and
  every child's age keeps counting up. It clears on the next successful refresh.
- The viewer's own notification status from Phase 2b stays where it is; the dashboard does not
  repeat it.
- The 2a Adults and Children lists stay as they are, below the dashboard (no information is
  removed).

## Whereabouts questions (FR-203/204/205)

### Asking

- Any participant taps "Where is Mia?" on a child's card, optionally types a short question
  (1–140 characters after trimming, control characters removed), and sends.
- **One open question per child.** If one is already open, the server returns the current state (200) instead of creating another, and the screen opens the child's `openQuestionId`. A partial unique index
  enforces this.
- **Limit:** each person may ask at most **5 questions per 15 minutes** per outing (counted in the
  database). Over it: 429 `too_many_questions`.
- On create, everyone else in the group (approved adults and the organizer, minus the asker) with a
  saved push subscription is sent a push (see Notifications). The response does not wait for the
  pushes.

### Replying

Six replies, the FR-204 set. The first three also create a report about the child (so the
dashboard updates), linked to the question:

| Reply         | Button             | Creates a report | Extra fields                   |
| ------------- | ------------------ | ---------------- | ------------------------------ |
| `with_me`     | "With me now"      | `with_me`        | place (optional)               |
| `can_see`     | "I can see them"   | `can_see`        | place (optional)               |
| `saw_earlier` | "Saw them earlier" | `saw_earlier`    | place (optional), roughly when |
| `not_with_me` | "Not with me"      | no               | none                           |
| `checking`    | "Checking"         | no               | none                           |
| `unable`      | "Unable to check"  | no               | none                           |

- A person can reply more than once (for example "Checking" then "I can see them"); every reply is
  kept in the timeline and the latest one is their current answer.
- Any reply counts as that person's own current statement about the child (see "Current statements"), so a
  "Not with me" or "Checking" replaces that person's earlier "With me now".
- The asker can reply too (for example "With me now" once they reach the child).
- Replies are accepted only while the question is open: otherwise 409 `question_closed`.

### Who is asked, and counts

- **Asked** = every current participant (approved adults plus the organizer) except the asker.
  Someone who joins later is asked from then on; someone removed or who leaves drops out of the
  count but their replies stay in the timeline, labelled "(left the group)".
- Each asked person shows their latest reply or "No reply yet" (italic, `mist`/`slate`, never a
  no). Counts: "3 of 5 replied". "Last update 10:07" is the newest timeline entry.
- "Acknowledged" in FR-205 is a reply of any kind, including "Checking". There are no read or seen
  receipts.

### Reminders

- Any participant can tap "Remind the 2 who haven't replied" on an open question.
- It pushes only to asked people with **no reply** to this question who have a saved subscription.
- Limits: at most one reminder per question per **2 minutes**, and **3** per question in total.
  Over either: 429 `reminder_limit` with `retryAfterSeconds` (null for the total cap). Hidden when
  nobody is left to remind.
- The timeline records "Sam sent a reminder to 2 people". It never says they were notified.

### Closing

- **Sorted** — any participant, but only while some current participant has a fresh `with_me`
  statement on the child (badge rule 1); otherwise 409 `not_sorted_yet`. The button explains:
  "Someone needs to tap With me now first." The timeline records who is with the child at that
  moment ("Sorted: with Sam").
- **Closed without an answer** (`unresolved`) and **Cancelled** (`canceled`, for a question asked
  by mistake) are always allowed, but only for the asker, the organizer and the co-organizer;
  others get 403 `cannot_close`.
- Closing a closed question with the **same** outcome returns the current state (200) and changes
  nothing. With a **different** outcome it is 409 `question_closed`, and the screen shows how it
  was closed.
- A question never closes on its own, including when everyone has replied. When the outing ends,
  open questions stay open in the data; Phase 5 decides what the report shows.
- Closed questions stay on the dashboard, collapsed, for **60 minutes** after closing, then leave
  it (they remain in the database for the Phase 5 report).

### Timeline

Each question's timeline, oldest first: asked (with the question text), every reply, every
reminder, and the close. Each entry has the server time and who did it.

## Notifications

- Reuses the Phase 2b subscription and push provider. Sent outside any database transaction, best
  effort, one attempt per subscription. A "gone" result (401/403/404/410) deletes that subscription
  and resets that person to `not_confirmed`, exactly as the 2b test does; other failures are logged.
- **Payload** is only `{ "kind": "question" | "reminder", "url": "/g/<outingId>" | "/outings/<outingId>" }`.
  The words live in the service worker:
  - question: title "Rallvo", body "Someone in your group has a question. Open Rallvo to reply."
  - reminder: title "Rallvo", body "A question in your group is waiting for your reply."
- `tag` is `rallvo-question` / `rallvo-reminder` with `renotify: true`, so several do not pile up.
- The service worker's tap handler and same-origin path check are unchanged.
- People without notifications set up are still asked and counted; the dashboard is the source of
  truth, push is only a nudge. No copy says anyone was notified.

## API

All routes are `/v1/outings/:id/coordination...`, behind `OrganizerAppEnabledGuard` and a new
`ParticipantGuard`: the owning organizer's session, else the outing's guest cookie for an approved
member of any role (status codes as in "Who can do what"). Every write locks the outing `FOR UPDATE`
(`GroupService.lockOuting`), re-reads the clock, re-checks the participant and that the group is
open, then writes. The read takes the shared lock and re-checks the same way. Each write returns
the full `CoordinationResponse` so the screen updates at once.

| Method + path                                 | Body                                                               | Success                        |
| --------------------------------------------- | ------------------------------------------------------------------ | ------------------------------ |
| `GET  /coordination`                          | —                                                                  | 200                            |
| `POST /coordination/reports`                  | `childId, kind, place?, observedMinutesAgo?, elapsedMs, clientRef` | 201 / 200 on replay            |
| `POST /coordination/questions`                | `childId, text?, elapsedMs, clientRef`                             | 201 / 200 (existing or replay) |
| `POST /coordination/questions/:qid/replies`   | `kind, place?, observedMinutesAgo?, elapsedMs, clientRef`          | 201 / 200 on replay            |
| `POST /coordination/questions/:qid/reminders` | `clientRef`                                                        | 201 / 200 on replay            |
| `POST /coordination/questions/:qid/close`     | `outcome: resolved \| unresolved \| canceled, clientRef`           | 200                            |

- Validation: `class-validator` DTOs in `dto/`; unknown fields rejected (global pipe);
  `observedMinutesAgo` ∈ {5, 10, 15, 30, 60} and only with `saw_earlier`; `place` only with
  `with_me`/`can_see`/`saw_earlier`; `elapsedMs` an integer ≥ 0 (clamped to 30 min by the
  server); `clientRef` UUID.
- A `childId` or `qid` from another outing is 404 `not_found` (same as a missing one).
- Rate limits, keyed by **participant** (not IP), because a whole group may share one venue Wi-Fi
  address: an in-memory limiter like 2b's `TestLimiter`, **30 writes per minute per participant**
  across the write routes (429 `too_many_actions`). The read is not rate-limited by IP (the API's
  throttler is opt-in per controller, and the read is not opted in). The DB-counted question and
  reminder limits above still apply.
- Logs: `{ event, outingId, kind? }` only, e.g. `coordination.report`, `coordination.question`,
  `coordination.reply`, `coordination.reminder`, `coordination.closed`, `coordination.push`
  (`sent`/`gone`/`failed` counts). No names, places, question text or child ids.

### `CoordinationResponse` (in `@rallvo/shared`)

```ts
interface CoordinationResponse {
  serverNow: string;
  open: boolean;
  closedReason: GroupClosedReason | null;
  viewer: { participantId: string; displayName: string; canCancelAny: boolean };
  participants: { id: string; displayName: string; role: 'organizer' | MemberRoleValue }[];
  children: ChildStatus[];
  questions: QuestionView[]; // open first, then closed in the last 60 minutes, newest first
}
```

- `participantId` is the member id, or the literal `"organizer"`.
- `ChildStatus`: `id, name, ageRange, withNow: {participantId, displayName, since}[], latest:
ReportView | null (the statement that set the badge), others: ReportView[] (the "Also" list,
≤ 2), othersMore: number, recent: ReportView[] (≤ 10), state: 'with' | 'seen' | 'earlier' |
'stale' | 'none' | 'unclaimed', openQuestionId | null, viewerCanEndClaim: boolean`.
- `ReportView`: `id, by: {participantId, displayName, left: boolean}, kind, place, observedAt,
at (tappedAt), receivedAt, late: boolean`.
- `QuestionView`: `id, childId, childName, askedBy, text, status, createdAt, closedAt, closedBy,
outcome, replies: {participant, latest: ReplyView | null}[], repliedCount, askedCount,
canRemind, remindRetryAfterSeconds, viewerCanClose, timeline: TimelineEntry[]`.

Badge text is produced on the web from these fields (one pure module, like the demo engine), so
"you" wording and ages refresh every second without a server call.

## Data model (Prisma, one migration `phase_3_coordination`)

- `enum ReportKind { with_me can_see saw_earlier no_longer }`
- `enum ReplyKind { with_me can_see saw_earlier not_with_me checking unable }`
- `enum QuestionStatus { open resolved unresolved canceled }`
- `ClientTap`: `outingId, clientRef, createdAt`. Primary key `(outingId, clientRef)`. One row per
  accepted write; a replay finds it and returns the current state.
- `ChildReport`: `id, outingId, childId (onDelete Cascade), memberId? (null = organizer, onDelete
Cascade), kind, place?, observedAt?, tappedAt, receivedAt, late, questionId?`.
  Index `(childId, receivedAt)`.
- `WhereaboutsQuestion`: `id, outingId, childId (Cascade), askedByMemberId? (null = organizer),
text?, status, createdAt, closedAt?, closedByMemberId?, closedByOrganizer, sortedWith? (the
names at close, as text)`. Hand-written partial unique index
  `whereabouts_question_one_open_per_child` on `childId WHERE status = 'open'`.
- `QuestionReply`: `id, questionId (Cascade), memberId?, kind, reportId?, tappedAt, receivedAt,
late`.
- `QuestionReminder`: `id, questionId (Cascade), sentByMemberId?, sentAt, recipientCount`.

Members are never hard-deleted in 2a (removed/left are statuses), so `Cascade` on `memberId`
only matters for Phase 5 deletion. Deleting a child (2a) deletes its reports and questions.

## Web

- `lib/coordination.ts` — pure: badge text, tone, report line, ages, "you" wording, reply labels,
  sorted/remind button states. Unit-tested like `lib/demo/engine.ts`, and checked against
  `BANNED_COPY`.
- `lib/coordination-api.ts` — the five writes and the read. Each write makes its `clientRef` and
  records `performance.now()` at tap time, and sends `elapsedMs` computed when the request goes out.
- `components/coordination/` — `CoordinationDashboard` (children cards, open questions, no
  connection banner), `ChildCard` (badge, report line, expand to recent reports and actions),
  `ReportSheet` (place field, "roughly when" choices), `QuestionCard` (replies, counts, remind,
  close, timeline).
- Polling: `usePolling` every **5 seconds** while the tab is visible (the existing hook already
  pauses when hidden and refreshes on return). Only one read is in flight at a time (a tick while
  one is pending is skipped), and a read is dropped if a write response was applied after that read was sent, so a slow poll never undoes a write. Ages re-render every second. A failed write keeps its
  button's state as "Not sent. Try again." and the retry reuses the same `clientRef` and the
  original tap moment (so `elapsedMs` grows); nothing is retried in the background and nothing
  survives a reload.
- Placement: on the guest page `/g/[outingId]` and the organizer page `/outings/[id]`, a
  "Right now" section above the existing group content, shown only while the group is open (the
  organizer also sees it read-only after the end, per the 2a read rule).
- Look: the approved Ink-log children card (`components/demo/children-card.tsx`) and the DESIGN.md
  §5 badges. 390 px first, 640 px max. All buttons real `<button>`s with visible focus; the reply
  and report buttons have at least 44 px targets; status changes announced with `role="status"`;
  errors with `role="alert"`.
- Service worker: `public/sw.js` learns `question` and `reminder` (fixed text above).

## Testing

- API unit tests for the pure rules (`domain/`): with-now, latest statement per adult, staleness,
  lateness clamp, sorted gate, reminder limits, asked/replied counts, left-adult handling.
- API integration tests (real Postgres): every route's authorization matrix (organizer, other
  organizer, co-organizer, guest, pending, removed, left, expired session, no cookie), closed
  group 409s, cross-outing ids 404, idempotent replays, one-open-question index under concurrency,
  question rate limit, reminder limits, push payload contents (no names), gone handling.
- Web unit tests for `lib/coordination.ts`, the components (states, `role`s, button visibility),
  the API client, and `sw.js` bodies.
- Playwright: two browser contexts (organizer and a guest) — guest reports, organizer sees it;
  organizer asks, guest replies, counts update on both; reminder; sorted gate; axe on the
  dashboard and question card at 390 px.

## Decisions made without the founder

1. **Polling, not WebSockets/SSE.** 5-second refresh while visible, plus push for new questions
   and reminders. Works behind the current ALB and Vercel set-up with no new infrastructure and
   with more than one API task. Cost if wrong: updates take up to 5 s; SSE can be added later
   behind the same response shape.
2. **Coordination opens when the group opens** (paid, before the end), not at the start time, so
   groups can try it beforehand.
3. **Freshness is 15 minutes**, the demo's threshold, for both "with" claims and reports.
4. **A "With me now" claim lapses after 15 minutes** and shows "Out of date" until renewed.
5. **Any newer statement by the same adult about the same child replaces their claim**
   (including "Not with me", "Checking", "Unable to check"), as in the demo.
6. **Adults who are removed or leave stop counting** for the badge; their reports stay visible in
   Recent reports and timelines, marked "(left the group)".
7. **"Sorted" needs a current "With me now"** on the child; otherwise only "Closed without an
   answer" or "Cancelled".
8. **Who can close:** anyone can mark Sorted (it is gated on a current "With me now"); only the
   asker, the organizer and the co-organizer can Cancel or close without an answer.
9. **One open question per child**; asking again opens the existing one.
10. **Limits:** 5 questions per person per 15 min; reminders 1 per 2 min and 3 per question;
    30 writes per minute per participant; the 5-second read is not IP-limited (shared venue Wi-Fi).
11. **No notes on replies** (the demo had them). Only the question and places are free text, to
    keep it structured, not chat. Place ≤ 60 characters, question ≤ 140.
12. **"Roughly when" is a choice list** (5/10/15/30/60 min ago, Not sure), not a time picker.
13. **Lateness:** "time since the tap" is used only to mark "Sent late" (≥ 2 min, clamped to
    30 min) and to age a report conservatively; ordering uses the server clock.
14. **Retries are manual**: a failed tap shows "Not sent. Try again."; no background queue (that
    is Phase 4's offline work).
15. **Acknowledgment = any reply**, including "Checking". No read or seen receipts.
16. **Push text** is fixed in the service worker and names nothing; the asker is not notified of
    their own question; the payload carries no ids except the outing in the URL.
17. **Closed questions stay on the dashboard for 60 minutes**, then only in the data.
18. **Placement:** a "Right now" section above the existing group content on both pages; the 2a
    Adults and Children lists stay below, unchanged.
19. **Group updates** ("I'm in", "On my way") from the demo are not built; they are not in
    FR-201..205.
20. **Deleting a child deletes its reports and questions** (Phase 2a allows deleting children).
21. **Mockup round waived** per the founder's earlier instruction for autonomous phases; the
    after-screenshots board is the UI review.
22. **Urgent alerts on the dashboard are deferred to Phase 4** with the rest of FR-206.
23. **Device clocks are ignored**: the device sends "milliseconds since the tap", not a time.
24. **Every other fresh report stays visible on the card** ("Also: …", up to 2 plus a count), not
    only when expanded.
25. **The existing line "Coordination opens at the start time."** (guest page and pay card) is
    removed, because coordination now opens at payment (decision 2).
26. **The device re-derives freshness every second** from the report times and the server's
    clock offset, so a "With me now" turns "Out of date" on time even offline or between polls.
