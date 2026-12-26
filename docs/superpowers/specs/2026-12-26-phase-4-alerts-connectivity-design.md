# Phase 4: urgent alerts and connectivity (FR-206 to FR-208)

Status: draft, 2026-12-26. Implements FR-206 (urgent group alert) and FR-207/208 (activity events,
delivery and offline behaviour) from _Rallvo MVP Functional Requirements and Implementation Plan_
v1.0, and the "active urgent alerts" line of FR-201 that Phase 3 deferred. Builds on Phase 3
(`docs/superpowers/specs/2026-12-25-phase-3-coordination-design.md`): its guard, locking, timing,
`clientRef` replay, limiter, push dispatch and dashboard are reused unchanged unless this spec says
otherwise.

The founder asked for this run to go from spec to review-ready build without questions. Every
decision Claude made alone is listed in "Decisions made without the founder" at the end.

## Why

A question ("Where is Mia?") is for ordinary uncertainty. When an adult thinks a child may be
missing or in danger, they need one action that tells the whole group at once, louder than a
question, without waiting for anyone's replies or approval, while the screen tells them plainly to
go to lifeguards, venue staff or 911 themselves. The group also needs to see who has actually
responded, without Rallvo ever implying that a notification was seen. Separately, venue Wi-Fi and
mobile signal drop in and out: ordinary taps should not be lost, and urgent ones must never be
quietly delayed.

## Goals

- Any participant can raise an **urgent alert** about a child from the child's card or from an open
  question, at once, with no waiting rule, no negative replies needed and no organizer approval.
- The alert shows prominently at the top of the dashboard for everyone in the group, with: who
  raised it, the child, the last place and time someone reported, each adult's actual response,
  and direct guidance to contact lifeguards, venue or security staff or emergency services.
- Everyone else is sent a best-effort, high-priority push. Organizers see, per adult, whether the
  push service accepted it and whether the adult's device reported showing it; nobody is ever
  shown as having seen it.
- Responses: **Acknowledge**, **I'm checking**, **I can see them now**, **I saw them earlier**,
  **I'm with them**, **I told venue staff**. Closing: **Confirm in-person reunion**, **Close: raised by mistake**, **Close
  without resolving**.
- Connectivity: an offline/disconnected state with the last update time, shown at once; ordinary
  reports and replies tapped while offline wait in a visible "waiting to send" list and send
  themselves on reconnect, safely; urgent actions are never queued and failure tells the person to
  get help directly.
- Urgent alerts stay switched off in production until real-device testing and an incident-handling
  review are done (FR-206 acceptance criteria).

## Non-goals (this phase)

- Contacting venue staff, lifeguards or emergency services for anyone, or any integration with
  them. "I told venue staff" is only what the person says.
- WebSockets/SSE (polling stays; it speeds up during an alert), background sync, a service-worker
  cache or offline page loading.
- Queuing questions, reminders, closes or anything urgent.
- Phase 5 work: what an open alert becomes when the outing ends, the report, deletion.
- Turning alerts on in production.

## Anti-goals (a failure even if it works)

- An alert, child or person shown as delivered, seen, supervised, resolved or reunited without a
  person's action that says so.
- An alert that cannot be raised because of a waiting rule, a missing reply or a missing approval.
- An urgent action queued and sent later without the person knowing, or a failed urgent action
  shown without telling them to get help directly.
- Wording that suggests Rallvo contacts anyone, replaces supervision or is an emergency service;
  copy using safe, tracked, guaranteed, found or monitor (DESIGN.md §6).
- A child name, the outing name, a note or a place in a notification's text or payload, or in
  operational logs.
- An offline tap replayed so that it looks fresher than it is, or applied twice.
- A pending, declined, removed or left adult, an expired guest, or another organizer reading or
  writing any of this (Phase 3 rules).

## Who can do what

Same participants and guard as Phase 3 (`ParticipantGuard`; status codes unchanged).

| Action                                  | Organizer                       | Co-organizer | Approved guest |
| --------------------------------------- | ------------------------------- | ------------ | -------------- |
| See alerts                              | yes                             | yes          | yes            |
| Raise an alert                          | yes                             | yes          | yes            |
| Respond to an alert                     | yes                             | yes          | yes            |
| Confirm in-person reunion               | if with the child (see Closing) | same         | same           |
| Close: raised by mistake / not resolved | yes                             | yes          | if they raised |
| See each adult's notification status    | yes                             | yes          | no             |

Alerts are open exactly when the group is open (Phase 3 rule): otherwise writes are 409
`group_closed`.

## Feature switch

- New API setting `URGENT_ALERTS_ENABLED` (`true`/`false`). When unset it is **on** for
  `APP_ENV=local` and `staging` and **off** for `production`. Setting it to `true` with
  `APP_ENV=production` makes the API refuse to start (like `ORGANIZER_APP_ENABLED`).
- When off: the alert routes return 404, `CoordinationResponse.alertsEnabled` is `false`, `alerts`
  is `[]`, and the web shows no alert buttons. Everything else in Phase 3 and the connectivity work
  is unaffected.
- No infrastructure change: staging gets it from the default.

## Urgent alerts (FR-206)

### Raising

- **From a child's card:** an "Urgent alert" button under the report buttons. **From an open
  question:** "Make this urgent" on the question card (links the alert to that question).
- Tapping opens the row in place (see "Outing page layout"): the guidance (below), an optional short note ("What's happening?", 1–140 characters after trimming, control characters removed), and one button **Send urgent alert**. That open row is the only step: one confirmation so a pocket tap does not
  alert the group, not a waiting rule.
- **One open alert per child.** If one is open, the server returns the current state (200) and the
  screen scrolls to it. A partial unique index enforces this.
- **Limit:** at most **3 alerts per person per 15 minutes** per outing (counted in the database),
  over it 429 `too_many_alerts`. The screen then shows the guidance, not just an error.
- **Order of checks** on raise: `clientRef` replay (200) → an open alert for the child already
  exists (200, not counted) → the alert limit (429) → create.
- **Alert writes have their own limiter**: 20 alert writes (raise, respond, close) per minute per
  participant (429 `too_many_actions`). They do not count toward, and are not blocked by, the
  Phase 3 30-per-minute limit, so a backlog of ordinary resends can never block an urgent action.
- The question it came from stays open; the two are independent after that.
- On create, every other current participant with a saved push subscription gets an `alert` push.
  The response does not wait for the pushes.

### Responding

| Response          | Button               | Creates a report | Extra fields                                     |
| ----------------- | -------------------- | ---------------- | ------------------------------------------------ |
| `acknowledge`     | "Acknowledge"        | no               | none                                             |
| `checking`        | "I'm checking"       | no               | none                                             |
| `can_see`         | "I can see them now" | `can_see`        | place (optional, ≤ 60)                           |
| `saw_earlier`     | "I saw them earlier" | `saw_earlier`    | place (optional), roughly when (Phase 3 choices) |
| `with_child`      | "I'm with them"      | `with_me`        | place (optional, ≤ 60)                           |
| `staff_contacted` | "I told venue staff" | no               | note (optional, ≤ 60: who or where)              |

- Anyone can respond more than once; every response is kept in the timeline and the latest is
  their current response. The person who raised it can respond too.
- `can_see`, `saw_earlier` and `with_child` create the same Phase 3 report (linked to the alert),
  so the child's card updates (and `with_child` can open the reunion gate). The other three are not statements about where the
  child is and do **not** change the child's card or anyone's current statement.
- Responses are accepted only while the alert is open: otherwise 409 `alert_closed`.
- The timeline shows "I told venue staff" as "Sam says they told venue staff (lifeguard at the wave
  pool)". Nothing says staff were dispatched or contacted by Rallvo.

### Who is asked, counts and notification status

- **Asked** = every current participant except the person who raised it (joiners are asked from
  then on; leavers drop out of the count, their responses stay, marked "(left the group)").
- Each asked person shows their latest response or "No response yet". Counts: "2 of 5 responded".
- **Notification status** (organizer and co-organizer only), per asked person, from the push sent
  when the alert was raised. One delivery row per saved subscription is written in the raise
  transaction as `pending`; the dispatch then updates each to `sent` or `failed` (`gone` counts as
  failed), and the person's device can later mark it shown (below). Per person, the best of their
  rows wins, in this order:
  - "Reached their device 10:03" — the service worker reported showing the notification;
  - "Notification sent 10:02" — the push service accepted it;
  - "Sending…" — still `pending` and under 2 minutes old (older `pending`, e.g. the server
    restarted mid-send, counts as failed);
  - "Notification didn't go through" — every row failed;
  - "Notifications not set up" — no saved subscription at raise time.
    Someone who joined after the alert has no status. Never "seen" or "read".
- **Device report:** each `alert` push carries a random one-time receipt token for that delivery
  row. When the service worker shows the notification it posts the token to the website's own
  `/push-receipt` route, which forwards it to the API's `POST /v1/push/receipts`. The API stores
  only a SHA-256 of the token, sets `deviceAt` once, always answers 204 for any JSON body that parses (unknown, used or malformed tokens and extra fields included; a body that is not valid JSON gets the API's normal 400, and the website only ever forwards a checked token) and is capped at 600 per minute per API instance (receipts arrive through the website's server, so a per-IP limit would put every phone in one bucket). The API's origin check exempts this route, which reads no cookie. No cookie or login is
  needed: the token is the proof. Browsers that don't run the service worker's network request
  simply never report.
- So the screen keeps three things apart, as FR-207 asks: the server sent it, the device
  explicitly reported showing it, and the human responded (any response, Acknowledge included).

### Closing

- **Confirm in-person reunion** (`reunited`): only a participant whose **own** current statement
  about the child is a fresh `with_me` **received after the alert and tapped no earlier than the alert**
  (an "I'm with them" response, or a "With me now" report made after the alert). A "With me now" from before the alert,
  or someone else's, does not count. Otherwise 409 `not_reunited_yet`, and the button explains
  "Tap I'm with them when the child is with you." The record keeps who confirmed ("Reunited: with
  Sam").
- **Close: raised by mistake** (`mistaken`) and **Close without resolving** (`unresolved`): the
  person who raised it, the organizer and the co-organizer; others 403 `cannot_close`.
- After the outing ends, the organizer can still close an open alert; raising and responding stay closed.
- Same outcome again: 200, no change. Different outcome on a closed alert: 409 `alert_closed`.
- An alert never closes on its own. Closing pushes `alert_closed` to every other current
  participant, so people stop looking.
- Closed alerts stay on the dashboard, collapsed, for **60 minutes**, then only in the data.

### Guidance (always shown)

Shown in the raise sheet, at the top of every open alert, and with any failed urgent action:

> **If a child is missing or in danger, tell a lifeguard, venue or security staff, or call 911
> now.** Don't wait for replies here. Rallvo doesn't contact anyone for you.

### Display

- Open alerts sit at the very top of the "Right now" section, above open questions, in a
  high-contrast card (DESIGN.md coral/ink, not a new colour), with the heading "Urgent alert:
  [child]", who raised it and when, the note, the last reported place and time for the child
  (`lastSeen`, with "Out of date" if older than 15 minutes, or "No reports yet"), the guidance, the responses with counts, the responses and close actions as rows that open in place (see "Outing page layout"), and the timeline.
- A newly seen open alert is announced once with `role="alert"`; the page title gets the prefix
  "Urgent alert · " while any alert is open.
- The child's pill shows "Urgent alert" (coral dot) and its panel's last row reads "Go to the urgent alert", in addition to its normal badge (no information is removed).
- While any alert is open, the dashboard refreshes every **2 seconds** instead of 5.

## Outing page layout (approved by the founder, 2026-12-26)

The founder found the paid outing page too busy during an outing: big buttons for every child,
the notification set-up still showing after it was done, and the adults and children lists
repeated. They chose option B ("pills + list") from the mockup board
(https://claude.ai/artifact/HcEdq6mPvuLeTCWz6582JT, section "Your pick"). This applies to the guest
page `/g/[outingId]` and the organizer page `/outings/[id]` **while coordination is open** (paid,
before the end); unpaid, cancelled and ended pages keep their current layout. No information is
removed: everything folded opens with one tap.

Order on the page, top to bottom:

1. **Title** and one compact line of times ("Today 10:00 AM – 4:00 PM · Toronto", Plex Mono); the
   organizer also keeps the status badge ("Paid · under way").
2. **Join requests** (organizer and co-organizer only), always open while any are pending, with
   Approve / Decline, as today.
3. **Right now** (the dashboard):
   - the connection banner and the waiting list (Connectivity);
   - open urgent alerts (Urgent alerts);
   - open questions as compact cards ("Where is Leo? · Asked by the organizer · 0 of 1 replied")
     with **Reply** (or **Open** for the asker), which opens the question's actions as list rows
     under it: the six replies, then (by permission) "Remind the N who haven't replied", "Mark as
     sorted", "Make this urgent", "Close without an answer", "Cancel question", "Timeline";
   - **child pills**: one per child, in the 2a children order, scrolling sideways if they do not
     fit. Each pill shows the name and a short status ("With you", "With Sam", "Sam can see them",
     "Saw earlier", "Out of date", "No update yet", "Urgent alert"), with the §5 colour as a small
     dot. The selected pill is ink. The first child is selected at first; the selection is kept
     across refreshes (if that child is removed, the first child is selected);
   - **the selected child's panel**: the name, the §5 badge, the report line and the "Also" list
     (Phase 3 content, unchanged), then the actions as a plain **list of rows** (48 px tall,
     hairline between rows, chevron at the end): "With me now", "I can see them", "I saw them
     earlier", "No longer with me" (only when the viewer can end their claim), "Ask: where is
     [child]?", "Recent reports", and "Urgent alert" (coral text; only when alerts are on and the
     child has no open alert; with an open alert the row reads "Go to the urgent alert");
   - closed questions and alerts of the last 60 minutes, collapsed, below the panel.
4. **Folds**, each a full-width row with a summary on the right that opens in place:
   - **Notifications**: folded to "Notifications on · test arrived 2 h ago" only when the viewer's
     own status is Ready; otherwise the full Phase 2b card shows open, as today. The line
     "Notifications can still be delayed or missed, so keep checking the group." stays visible
     under the fold. On the organizer page the summary adds the group counts ("1 ready · 1 not
     confirmed").
   - **Group**: the 2a adults list, children list, Add a child, the invite link (organizer) and
     Leave group (guest). Summary "2 adults · 2 children" (organizer: "· invite link"). Open by
     default while the group has no children or no other adults (set-up not finished), folded
     otherwise.
   - **Outing details** (organizer only): the Starts/Ends card, the "Paid · Group Pass active"
     panel and the payment history. Summary "Times, payment".

**Rows open in place.** Tapping a row opens its content right under it (the row gets a sand
background, the chevron turns, `aria-expanded="true"`); tapping it again or Cancel closes it. One row
is open at a time in a panel or question. What each row opens:

- "With me now", "I can see them": "Where? (optional)" and **Send** / Cancel ("With me now" adds
  "It goes out of date after 15 minutes.").
- "I saw them earlier": the "Roughly when?" choices, "Where? (optional)", Send / Cancel.
- "No longer with me": Send / Cancel.
- "Ask: where is [child]?": "Your question (optional)", **Ask everyone** / Cancel, and the line
  "Everyone else in the group is asked and gets a notification."
- "Recent reports": the child's last 10 reports (Phase 3).
- "Urgent alert" (and the question's "Make this urgent"): the guidance first, "What's happening?
  (optional)", a coral **Send urgent alert** / Cancel, and "Everyone else gets an urgent
  notification and the alert shows at the top for the whole group." This replaces the separate
  raise sheet.
- Question replies "Not with me", "Checking", "Unable to check" and alert responses "Acknowledge",
  "I'm checking" send in one tap; the row then shows "Sent: Checking · just now" until the next
  refresh shows it in the counts. Replies and responses with a place, a time or a note open like
  the report rows.
- Errors and the urgent "Not sent" states show inside the open row.

The alert card uses the same rows for its responses and close actions.

## Notifications

- Reuses the Phase 3 dispatch (outside transactions, one attempt per subscription, `gone` handling).
- The service worker's words:
  - `alert`: title "Rallvo", body "Urgent alert in your group. Open Rallvo now.", tag
    `rallvo-alert-<alertId>`, `renotify: true`, `requireInteraction: true`, `vibrate: [300, 100,
300, 100, 300]` (ignored where unsupported, e.g. iOS).
  - `alert_closed`: title "Rallvo", body "An urgent alert in your group was closed. Open Rallvo
    for details.", the same per-alert tag, so it replaces only that alert's notification; a second
    open alert keeps its own.
- Payloads: `alert` is `{ kind, url, alertId, receipt }`; `alert_closed` is `{ kind, url,
alertId }`. The alert id is an opaque UUID and the receipt a random token; neither names
  anything. The service worker accepts the tag only if `alertId` is a UUID.
- For `alert` pushes the per-subscription outcome is saved on its delivery row (above). `gone`
  counts as failed and resets that person's readiness as in 2b.
- **Recheck before each send:** the dispatch re-reads each recipient's membership just before
  sending and skips (marks failed) anyone no longer a current participant, so an adult removed
  after the alert was raised is not notified. This applies to every push kind.
- Push urgency stays `high` and TTL 300 s (Phase 2b values) for every kind.

## Connectivity (FR-207/208)

### Offline and disconnected

- The dashboard listens to the browser's `offline`/`online` events. Offline shows at once:
  "You're offline. Last updated 10:02." A failed refresh shows the Phase 3 "No connection. Last
  updated 10:02." Going online triggers an immediate refresh.
- Ages keep counting while offline (Phase 3 rule).

### Ordinary updates: waiting to send

- A **report** or a **question reply** whose request fails without an answer (network error,
  timeout, 408, 5xx — the Phase 3 "keep the tap" cases) goes into a **waiting list** for that
  outing, **unless the child has an open alert** (then it is urgent, see below), instead of showing "Not sent. Try again.". The sheet closes; the dashboard shows
  "Waiting to send (2)" listing each ("With me now · Mia · tapped 10:02") with **Cancel**.
- The list sends itself, oldest first, one at a time, **only after a successful refresh** (going online triggers a refresh first), so the open-alert check always uses fresh data. Each resend reuses the original `clientRef`, so the
  server's replay check makes it apply at most once.
- **Tap age** is the larger of two gaps: `performance.now()` since the tap (when the page has not
  reloaded) and `Date.now()` since the tap. The monotonic clock can stop while a phone sleeps and
  the wall clock can be wrong, so taking the larger can only make an item older, never fresher.
  That age is sent as `elapsedMs`, so the server marks it "Sent late" when ≥ 2 minutes.
- An item whose tap age is **more than 30 minutes** is not sent (the server clamps `elapsedMs` at
  30 minutes, so sending it would make it look fresher than it is). It leaves the list with a
  notice "Couldn't confirm this was sent, and it's now more than 30 minutes old. Tap again if it's still true." (an item is queued only after an unknown result, so the server may have saved it)
- A 429 keeps the item and retries after `retryAfterSeconds` (or the next tick). Any other answered
  error (4xx other than 408, e.g. `question_closed`, `not_with_child`, `group_closed`) removes the
  item with a notice saying it was not sent and why, in plain words.
- Before each send the item is re-checked: if its child now has an open alert, it leaves the list
  and becomes an urgent failed action (below) instead of sending silently.
- The list is saved in the browser's `localStorage` per outing (child id, kind, place, question id,
  `clientRef`, tap time), so a reload or a killed tab does not lose it; on load it is restored
  (wall-clock age only) and flushing resumes. An item is removed from storage as soon as it is
  sent or dropped. If storage is unavailable the list works in memory and, while not empty,
  leaving the page asks for confirmation (`beforeunload`).
- Questions, reminders and closes keep the Phase 3 manual "Not sent. Try again.".

### Urgent actions: never queued

- Raising, responding to and closing an alert, and any report or reply about a child with an open alert, are never put on the waiting list. On the server, reports and replies about a child with an open alert use the alert limiter, not the Phase 3 one. A failure shows
  "Not sent. Your alert didn't reach Rallvo." (or "Not sent." for a response or close), the
  guidance, and **Try again** (same `clientRef`, manual only).
- While offline, the raise sheet leads with "You're offline. This alert can't be sent now." and the
  guidance; the send button still tries (the browser's offline flag can be wrong).

## API

New routes under `/v1/outings/:id/coordination`, same guards plus a 404 when alerts are off, same
lock-recheck-write pattern, the alert limiter (20 per minute, separate from Phase 3's), same
`clientRef` replay (checked before the limiter). Each returns the full `CoordinationResponse`.

| Method + path                              | Body                                                             | Success                        |
| ------------------------------------------ | ---------------------------------------------------------------- | ------------------------------ |
| `POST /coordination/alerts`                | `childId, note?, questionId?, elapsedMs, clientRef`              | 201 / 200 (existing or replay) |
| `POST /coordination/alerts/:aid/responses` | `kind, place?, observedMinutesAgo?, note?, elapsedMs, clientRef` | 201 / 200 on replay            |
| `POST /coordination/alerts/:aid/close`     | `outcome: reunited \| mistaken \| unresolved, clientRef`         | 200                            |

- `place` only with `can_see`/`saw_earlier`/`with_child`; `observedMinutesAgo` only with
  `saw_earlier` (Phase 3 values); `note` only with `staff_contacted` (≤ 60); alert
  `note` ≤ 140. `questionId` must be an open question about the same child in this outing, else
  404 `not_found` (another outing or child) or 409 `question_closed`.
- Cross-outing `childId`/`aid` → 404.
- `POST /v1/push/receipts` `{ token }` (no auth, capped 600/min per instance, always 204), behind
  `OrganizerAppEnabledGuard` and the alert switch.
- Logs: `{ event, outingId, kind? }` only: `alert.raised`, `alert.response`, `alert.closed`,
  `alert.push` (with `sent`/`gone`/`failed`/`skipped` counts), `alert.receipt` (no outing id needed
  beyond the row's). No names, notes, places or tokens.

### `CoordinationResponse` additions (in `@rallvo/shared`)

```ts
alertsEnabled: boolean;
alerts: AlertView[]; // open first (newest first), then closed in the last 60 minutes, newest first
// ChildStatus gains: openAlertId: string | null
```

`AlertView`: `id, childId, childName, raisedBy: {participantId, displayName, left}, note,
questionId, status: 'open' | 'reunited' | 'mistaken' | 'unresolved', at (tappedAt), receivedAt,
late, closedAt, closedBy, reunitedWith, lastSeen: {kind, place, at, by} | null, people:
{participant, latest: AlertResponseView | null, notification: {state: 'device' | 'sent' |
'pending' | 'failed' | 'not_set_up', at: string | null} | null}[], respondedCount, askedCount,
viewerCanClose, canConfirmReunion, timeline: AlertTimelineEntry[]`. `notification` is `null` for
everyone unless the viewer is the organizer or a co-organizer. `canConfirmReunion` is true only
for a viewer who meets the reunion rule. `lastSeen` is the child's newest report of kind with_me,
can_see or saw_earlier; its `at` is the `observedAt` for a `saw_earlier` with a "roughly when"
(else its tap time), so an earlier sighting never looks newer than it was.

## Data model (one migration `phase_4_alerts`)

- `enum AlertStatus { open reunited mistaken unresolved }`
- `enum AlertResponseKind { acknowledge checking can_see saw_earlier with_child staff_contacted }`
- `enum AlertDeliveryState { pending sent failed }`
- `UrgentAlert`: `id, outingId, childId (Cascade), raisedByMemberId? (null = organizer), note?,
questionId? (SetNull), status, tappedAt, receivedAt, late, closedAt?, closedByMemberId?,
closedByOrganizer, reunitedWith?`. Index `(outingId)`. Hand-written partial unique index
  `urgent_alert_one_open_per_child` on `childId WHERE status = 'open'`.
- `AlertResponse`: `id, alertId (Cascade), memberId?, kind, place?, observedAt?, note?, reportId?,
seq (the shared `coordination_statement_seq`), tappedAt, receivedAt, late`.
- `AlertRecipient`: `id, alertId (Cascade), memberId? (null = organizer)`. One row per asked person
  at raise time (so "not set up" is known).
- `AlertDelivery`: `id, alertId (Cascade), memberId?, subscriptionId? (SetNull), state, sentAt?,
deviceAt?, receiptHash (unique)`. One row per saved subscription at raise time.
- `ChildReport` gains `alertId?` (SetNull), like its `questionId`.

## Web

- `lib/coordination.ts` gains alert labels, the "last reported" line, counts and button states;
  `lib/coordination-api.ts` gains the three writes.
- `lib/use-coordination.ts`: 2-second polling while an alert is open; `online`/`offline` handling;
  an `offline` flag.
- `lib/use-outbox.ts` (new): the waiting list (enqueue, cancel, flush rules above), pure where it
  can be, unit-tested with fake timers.
- `components/coordination/`: `AlertCard`, `RaiseAlertSheet`, `UrgentHelp` (the guidance),
  `OutboxList`; `ChildCard` and `QuestionCard` gain their alert buttons; `CoordinationDashboard`
  places alerts first and shows the offline banner and the waiting list.
- `public/sw.js` learns `alert` and `alert_closed` (per-alert tag) and posts the receipt token to
  `/push-receipt` with `fetch(..., { method: 'POST', keepalive: true })` inside `waitUntil`,
  ignoring failures.
- `app/push-receipt/route.ts` (new Next route handler): accepts only `{ token }` matching the
  token format, forwards it to the API, and always answers 204.
- 390 px first; ≥ 44 px targets; visible focus; `role="alert"` for new alerts and errors,
  `role="status"` for the waiting list.

## Testing

- API unit tests: reunion gate (including a `with_me` from before the alert, and someone else's),
  who can close, delivery-state summary and the 2-minute pending rule, counts, notification status visibility, alert view
  ordering, feature-switch config validation (production refusal, defaults).
- API integration tests: authorization matrix for the three routes, switch off → 404, closed group
  409, cross-outing 404, replay, one-open-alert index under concurrency, alert limit, response
  rules, reports created by `can_see`/`saw_earlier`/`with_child`, push payloads (no names) and
  delivery rows, receipts (once only, unknown token 204, hash stored), removed adult skipped at
  send, `alert_closed` push, separate alert limiter, order of raise checks.
- Web unit tests: outbox rules (resend, replay reuse, larger-gap age with a simulated sleep,
  30-minute drop, 429 kept, answered-error drop, cancel, order, open-alert re-check, storage
  restore), alert components and copy (`BANNED_COPY`), offline banner, faster polling, `sw.js`.
- Playwright (mobile project): guest raises an alert, organizer sees it with the guidance and the
  notification status, responds "I'm checking", guest taps "I'm with them", organizer confirms the
  reunion; an offline report (`context.setOffline`) waits, then sends on reconnect; axe on the alert
  card at 390 px.

## Decisions made without the founder

1. **Alerts are behind `URGENT_ALERTS_ENABLED`**: on by default for local and staging, refused in
   production (FR-206: gated until device testing and incident review). Cost if wrong: one config
   default.
2. **One confirmation sheet before sending** (not a waiting rule), to stop pocket taps. Cost: one
   extra tap.
3. **An optional note (≤ 140)** on the alert, like the question text.
4. **One open alert per child**; raising again shows the existing one.
5. **Limit 3 alerts per person per 15 minutes**, plus the Phase 3 30-writes-per-minute limit; over
   it the screen shows the guidance. Cost if wrong: a genuine 4th alert is blocked (the guidance
   still tells them what to do).
6. **Device acknowledgment is a service-worker receipt** ("Reached their device") through a
   one-time token, forwarded by a website route; human acknowledgment is any response. Cost if
   wrong: one route and a token column to remove.
7. **Notification status is shown to the organizer and co-organizer only**, like 2b readiness.
8. **Only an adult who is with the child can confirm the reunion**: their own fresh "With me now",
   made after the alert was raised. Close as mistaken / unresolved: the raiser, organizer,
   co-organizer. Cost if wrong: an organizer far away must ask the adult with the child to confirm.
9. **Acknowledge, I'm checking and I told venue staff don't change the child's card**; the two
   sighting responses and "I'm with them" create normal reports.
10. **The question an alert came from stays open**; they are independent.
11. **A push on close** (`alert_closed`) so people stop looking.
12. **Polling every 2 s during an open alert**, 5 s otherwise; still no WebSockets. A tab in the background relies on the push. Cost if wrong: a server push channel can be added later behind the same response shape.
13. **Guidance names 911** (Canada and the US).
14. **Only reports and question replies are queued offline**; questions, reminders, closes keep
    manual retry; urgent actions are never queued.
15. **Queued items older than 30 minutes are dropped** with a notice, rather than sent looking
    fresher than they are.
16. **The waiting list is kept in `localStorage`** per outing (lost only if storage is
    unavailable, then with a leave-page warning). Cost: a few unsent taps sit on the device until
    sent or dropped.
17. **Push urgency and TTL unchanged** (high, 300 s) for alerts.
18. **Closed alerts stay on the dashboard for 60 minutes**, like questions.
19. **Mockup round waived** (autonomous phase); the after-screenshots board is the UI review.
20. **What an open alert becomes at the outing's end is left to Phase 5** (FR-302 says
    "unresolved", never "found").
21. **A separate alert limiter (20 per minute)**, so ordinary resends never block an urgent action.
22. **Reports and replies about a child with an open alert are urgent**: never queued.
23. **Per-alert notification tags**, so closing one alert does not replace another's notification.
24. **Tap age takes the larger of the two clocks** for queued items.
25. **"Report a sighting" is two buttons** ("I can see them now", "I saw them earlier" with roughly
    when), so an old sighting is never recorded as current.
26. **Layout (founder-approved option B)**: the folds apply only while coordination is open;
    unpaid, cancelled and ended pages are unchanged. Cost if wrong: extend the folds later.
27. **Group opens by default while set-up isn't finished** (no children or no other adults).
28. **Notifications fold only when the viewer's own status is Ready**; the "can be delayed" line
    stays visible.
29. **Join requests stay open above the folds.**
30. **The first child is selected at first and the selection survives refreshes**; an open alert
    does not switch the selection (the alert card is already at the top).
31. **One open row at a time**, and one-tap replies show "Sent: … · just now" until the next refresh.
