# Group updates and activity

Status: draft, 2026-12-26. Adds group updates, people cards and a group activity feed to the
"Right now" dashboard. Builds on Phase 3 (coordination), Phase 4 (alerts, waiting list, folded
outing page) and Phase 5 (closure, report, cleanup).

The founder added group updates to the MVP on 2026-12-23 ("tap a quick reply, or type") and asked
for this phase on 2026-12-26, right after Phase 5. They chose **Option B, two tabs** on the mockup
board (https://claude.ai/artifact/T5a7xpLwFwCFptfD874C7y) and did not change the eight proposed
rules at its foot, which this spec adopts. Everything else Claude decided alone is listed in
"Decisions made without the founder" at the end.

## Why

Rallvo today only helps groups with children: an adults-only group (a night out, a festival, a
team trip) sees "No children added yet" and nothing else. Groups also need to tell everyone one
thing at once ("Fireworks at 9:15, who's coming?") and see who is in without a chat thread. And
nobody can look back at what happened during the outing: the `/demo` has an Activity panel, the
real app does not.

## Goals

- Any participant (organizer, co-organizer, approved guest) can post a short **group update**.
  Everyone else can reply in one of four ways, **I'm in**, **Not me**, **On my way**, **At the
  meeting point**, each with an optional typed note. Who hasn't replied shows "No reply yet".
- In a group with no children, **people cards** show each adult's reply to the current update.
- "Where is …?" replies also take an optional note (the same founder rule).
- An **Activity** tab lists everything shared during the outing, newest first, for every
  participant.
- Updates and notes appear in the end-of-outing report and are deleted at cleanup.

## Non-goals

- Chat: no threads, no replies to replies, no editing or deleting a post, no reactions, no photos,
  no link previews, no mentions.
- Read or "seen" receipts on updates.
- Push for replies; a push per reply would be the notification spam FR-205 warns about.
- Membership events (joined, approved, removed, left, co-organizer changes) in Activity.
- Changing `/demo`.
- Unread counts or a badge on the Activity tab.

## Anti-goals (a failure even if it works)

- A typed note changing anyone's status, a child's badge, a count or a sort gate.
- Silence counted or shown as "Not me".
- An update or note text, a child name or a place in a push payload, a notification's text, or the
  operational logs.
- An urgent alert hidden behind the Activity tab.
- A removed or left adult, a pending adult, an expired guest session, or another outing's organizer
  reading or writing any of this.
- Copy using safe, tracked, guaranteed, found or monitor (DESIGN.md §6).

## Who can do what

| Action                         | Organizer | Co-organizer | Approved guest    | Anyone else |
| ------------------------------ | --------- | ------------ | ----------------- | ----------- |
| See updates, people, Activity  | yes       | yes          | yes               | no          |
| Post an update                 | yes       | yes          | yes               | no          |
| Reply to the current update    | yes¹      | yes¹         | yes¹              | no          |
| Close the current update       | yes       | yes          | if they posted it | no          |
| Add a note to a question reply | yes       | yes          | yes               | no          |

¹ Except the person who posted it, whatever their role: they are not asked (409 `own_update`). Guards, status
codes, the open-group rule and the post-closure read rule are exactly Phase 3's
(`ParticipantGuard`, `groupClosed()` 409 when not open, 403 `not_a_member`).

## Group updates

### Posting

- Text 1–200 characters after the Phase 3 `cleanText` rules (control characters removed, trimmed);
  required. `UPDATE_TEXT_MAX = 200`.
- **One current update per outing.** Posting closes the current one (outcome `replaced`) in the
  same transaction; a hand-written partial unique index enforces one open update per outing.
- Limit: **5 updates per person per 15 minutes** (DB count), 429 `too_many_updates`. Also the
  Phase 3 per-participant write limiter.
- `elapsedMs` / `tappedAt` / `late` and `clientRef` replay exactly as Phase 3 reports.
- After commit, a push of kind `update` goes to every other current participant (Phase 4 dispatch,
  with its recheck before each send). **At most one update push per outing per 2 minutes**: an
  update posted sooner still posts and shows on everyone's dashboard, but sends no push (FR-205: no
  notification spam).

### Replying

- Kinds: `in` "I'm in", `not_me` "Not me", `on_my_way` "On my way", `at_meeting_point` "At the
  meeting point". Optional `note`, 1–140 characters after `cleanText` (`NOTE_MAX = 140`).
- Only to the current open update: otherwise 409 `update_closed`. A person may reply again; the
  latest is their answer and every reply stays in Activity.
- **Asked** = current participants minus the poster (Phase 3 rule: people who join later are asked,
  people who leave drop out of the counts and keep their replies in Activity). Counts: "1 of 2
  replied". No read receipts.
- Replies go on the Phase 4 waiting list when their result is unknown, like question replies, as a
  new item kind `update_reply` (`updateId`, `kind`, `note`, the tap; no child, so never urgent). It
  resends to `POST /v1/outings/:id/coordination/updates/:uid/replies` with the same `clientRef`.
  A 409 `update_closed` drops it with the notice "Not sent: that update was replaced or closed.";
  other answers follow the Phase 4 rules.

### Closing

- The poster, the organizer or the co-organizer can close the current update ("Close update",
  outcome `closed`); others 403 `cannot_close`. Closing a closed update: same outcome 200,
  otherwise 409 `update_closed`. It is never closed automatically, except by a newer update.
- A closed or replaced update leaves the Now tab at once; it stays in Activity.
- **When the group is not open** (ended, closed, pass inactive), every update write gets the Phase 3
  `group_closed` 409; `viewerCanReply` and `viewerCanClose` are false and there is no "Post a new
  update" row on the organizer's read-only dashboard. Closure leaves an open update as it is; the
  report shows no close row for it.

### People cards

`people` in the response lists every current participant (organizer first, then approved members
by approval time) with their state for the current update:

| State          | Badge text          | Tone                                                            |
| -------------- | ------------------- | --------------------------------------------------------------- |
| posted it      | "Posted the update" | `with`                                                          |
| replied        | the reply label     | `with` for in / on my way / at meeting point, `none` for not me |
| asked, silent  | "No reply yet"      | `mist`/`slate`, italic                                          |
| no open update | "In the group"      | `none`                                                          |

Each card shows the latest reply's time and its note in quotes. The web shows people cards only when
the group has **no children**; with children, the same replies are listed inside the update card.

## Notes on question replies

`ReplyBody` gains optional `note` (1–140, every reply kind). It is stored on `QuestionReply.note`.
Types that gain `note: string | null`: `StatementView` (filled only in question views — the asked
list's `latest` and the question `TimelineEntry` `reply` — and always null in child views),
`SnapshotReply` (report), and the Activity entries.

Where a note shows: the question's asked list, its timeline, Activity, and the report. Where it
never shows: the child's badge, line, "Also" and Recent reports, even when the reply wrote a report
(the demo rule: typed notes go to the timeline, never onto the card). It never affects counts,
Sorted or the alert rules.

**The reply row** for the three whereabouts replies opens, in order: (for "Saw them earlier") the
"Roughly when?" choices, "Where? (optional)", "Add a note (optional)", then one **Send** / Cancel.
The other three open "Add a note (optional)" and Send / Cancel. Existing tests that tap a one-tap
reply ("Not with me", "Checking", "Unable to check") change to tap + Send: the question-card and
action-rows unit tests, `coordination.spec.ts` and `alerts.spec.ts` where they do.

## Activity

- The response carries `activity`: the **20 newest entries** and `activityCursor` (null when there
  are no more). `GET /v1/outings/:id/coordination/activity?cursor=<c>` returns the next 50 older
  ones `{ entries, cursor }`. The cursor is opaque (base64url of the last entry's sort key).
- **Order is by server time**, newest first: `receivedAt` for reports, replies, responses, updates
  and update replies; `createdAt` for a question asked, `sentAt` for a reminder, `closedAt` for a
  close. Ties use one lexicographic key `(at, typeRank, seq ?? 0, id)` (`seq` is the shared
  `coordination_statement_seq`, which `GroupUpdate` and `UpdateReply` also get), and the whole key
  is the cursor. Server time only grows, so
  a late tap appears at the top when it arrives (with "Sent late · tapped 10:02"), never inside a
  page already loaded. `tappedAt` is only displayed.
- **How it is built:** each read loads all of the outing's activity rows (the read already loads
  every report and reply for the child cards), builds the feed with the pure `activityFeed()`,
  then slices the page after the cursor. An outing lasts at most a day and every write is
  rate-limited, so this stays in the low thousands of rows.
- The web merges entries by `id`: the first page from each poll replaces the newest entries, older
  pages loaded with "Show earlier" are kept with their own cursor until the tab is left, and a
  repeated id is shown once.
- Entries:
  - a report (including those written by question replies and alert responses, shown once, as the
    report; for a reply-written report the entry carries the place and the reply's note).
    When alerts are off, reports written by alert responses still show, as plain reports (they are
    statements about the child and already count on its card);
  - a question asked, a question reply that wrote no report, a reminder, a question closed;
  - an alert raised, an alert response that wrote no report, an alert closed — **only when alerts
    are on** (`alertsEnabled`, read on every request);
  - an update posted, an update reply, an update closed (not when replaced: the next "posted"
    entry says it).
- Each entry: `id` (type-prefixed), `at`, `late`, `by` (`ParticipantRef`, or null for Rallvo), the
  child's name where there is one, the kind-specific fields (kind, place, note, text, outcome,
  recipient count, `sortedWith`). The web turns them into words ("You posted an update", "Priya: I'm
  in", "Priya is with Mia", "Question about Mia sorted: with Priya"), with "you" wording, the note
  or text quoted on its own line, and " · Sent late" when late.
- One pure builder `activityFeed()` in `coordination/domain/`. The Phase 5 report keeps its own
  builder (third person, closed outing); both are tested on the same fixtures for the same set of
  events.

## Report and cleanup

- `ReportSnapshot` gains `updates` (with replies). Timeline rows: "Posted an update" (detail: the
  text), the reply label (detail: the note), "Closed the update" (only for `closed`; a `replaced`
  update has no row, the next "Posted an update" stands for it). Question replies carry their note
  as detail; a reply-written report's detail is the place, then the note in quotes, joined by
  " · ". Totals gain `updates` and `updateReplies`.
- `PURGE_TABLES` gains `updateReply` then `groupUpdate`, inserted right after `childReport` (before
  `clientTap` and well before `member`, keeping the foreign-key-safe order). The coverage test
  enforces that they are listed.

## Notifications

- New push kind `update`: payload `{ "kind": "update", "url": … }` only (url as Phase 3). Service
  worker: title "Rallvo", body "Someone in your group posted an update. Open Rallvo to see it.", tag
  `rallvo-update`, `renotify: true`.
- Logs: `coordination.update`, `coordination.update_reply`, `coordination.update_closed` with
  `{ event, outingId, kind? }` only.

## API

| Method + path (all under `/v1/outings/:id`)      | Body                                | Success             |
| ------------------------------------------------ | ----------------------------------- | ------------------- |
| `POST /coordination/updates`                     | `text, elapsedMs, clientRef`        | 201 / 200 on replay |
| `POST /coordination/updates/:uid/replies`        | `kind, note?, elapsedMs, clientRef` | 201 / 200 on replay |
| `POST /coordination/updates/:uid/close`          | `clientRef`                         | 200                 |
| `GET  /coordination/activity?cursor=`            | —                                   | 200                 |
| `POST /coordination/questions/:qid/replies` (2b) | adds `note?`                        | as now              |

Same guards, transaction order (`writeTx`), `ClientTap` replay, validation style (unknown fields 400) and per-participant limiter as Phase 3. A `uid` from another outing is 404 `not_found`. A bad
cursor is 400.

`CoordinationResponse` gains `update: UpdateView | null`, `people: PersonStatus[]`,
`activity: ActivityEntry[]`, `activityCursor: string | null`.

- `UpdateView`: `id, text, postedBy: ParticipantRef, at, late, asked: { by: ParticipantRef;
latest: UpdateReplyView | null }[], repliedCount, askedCount, viewerCanReply, viewerCanClose`.
- `UpdateReplyView`: `kind, note, at, late`.
- `PersonStatus`: `participant: ParticipantRef, role, state: 'posted' | 'replied' | 'waiting' |
'idle', reply: UpdateReplyView | null`.
- `ActivityEntry`: a discriminated union on `kind` as listed in Activity.

## Data model (one migration `group_updates`)

- `enum UpdateReplyKind { in not_me on_my_way at_meeting_point }`,
  `enum UpdateStatus { open replaced closed }`.
- `GroupUpdate`: `id, outingId, postedByMemberId? (null = organizer, Cascade), text, tappedAt,
receivedAt, late, seq, status, pushedAt? (set when this update's push was sent; the 2-minute
cap checks the newest `pushedAt` in the outing inside the write transaction), closedAt?,
closedByMemberId?, closedByOrganizer`. Index
  `(outingId, receivedAt)`; partial unique `group_update_one_open_per_outing` on `("outingId")
WHERE status = 'open'`.
- `UpdateReply`: `id, updateId (Cascade), memberId? (null = organizer, Cascade), kind, note?,
tappedAt, receivedAt, late, seq`. Index `(updateId, receivedAt)`.
- `QuestionReply.note String?`.

## Web (Option B)

- **Right now** keeps, above the tabs and always visible: the connection banner, the waiting list
  and open urgent alerts. Then a two-tab switch **Now | Activity** (`role="tablist"`, arrow keys,
  `aria-selected`, the selected tab ink-filled, 44 px tall). Now is selected on load; the choice is
  kept across refreshes, not across reloads.
- **Now**, in order: open questions (Phase 4 compact cards), the current update as a compact card
  ("Fireworks at 9:15… · Sam Rivera · 9:02 PM · 1 of 2 replied" and **Reply**, or **Open** for the
  poster), then the child pills and panel, or the **people cards** when there are no children, then
  a "Post a new update" row, then closed questions and alerts (Phase 4).
- The update card opens rows in place (Phase 4 row pattern): the four replies (hidden for the
  poster); each opens "Add a note (optional)" (`maxLength` 140) and **Send** / Cancel; with
  children, the asked list (latest reply with note, or italic "No reply yet"); "Close update" when
  `viewerCanClose`.
- "Post a new update" opens "Your update" (`maxLength` 200), the line "Everyone else in the group
  sees it and gets a notification. It replaces the current update; that one stays in Activity.",
  and **Post update** / Cancel. Failure keeps Phase 3's manual "Not sent. Try again.".
- Question replies: every reply row now opens with "Add a note (optional)" and **Send**, as in the
  mockup, so the three that were one-tap ("Not with me", "Checking", "Unable to check") become tap +
  Send.
- **Activity** tab: a light list inside the card (time in Plex Mono, then the words, the quote on
  its own line in `muted`), newest first; "Show earlier" at the end while there is a cursor; an
  empty state "Nothing shared yet.".
- Look: Gallery tokens, 390 px first, 640 px max; DESIGN.md §5 badges; §8 accessibility.

## Testing

- API unit: `activityFeed` (every entry kind, order, ties, dedupe of reply-written reports,
  alerts hidden when off, left adults marked, cursor round trip), people states, update view
  counts, report rows and totals for updates and notes.
- API integration: the authorization matrix on every new route; post replaces the current update;
  concurrent posts leave one open; 6th update in 15 min → 429; reply to a closed update → 409;
  poster reply → 409 `own_update`; close permissions and idempotency; replay; note validation on
  both reply kinds; push payload exact and to the right people; activity cursor paging; purge
  removes updates and replies; report includes them.
- Web unit: wording for every activity kind with "you"; tabs keyboard behaviour; people card
  states; update card rows; notes on question replies; `BANNED_COPY` over all rendered text; `sw.js`
  `update` kind.
- Playwright: adults-only group — organizer posts, guest replies "I'm in" with a note, organizer
  sees the people card and the Activity entry; axe on both tabs at 390 px.

## Decisions made without the founder

1. **Update text limit 200, note limit 140** (the question text limit).
2. **The poster can't reply to their own update**; their card says "Posted the update".
3. **Replies send no push**; only a new update does.
4. **Five updates per person per 15 minutes.**
5. **A replaced or closed update leaves Now at once** (questions linger 60 minutes; updates are
   superseded by design).
6. **Urgent alerts, the waiting list and the connection banner sit above the tabs**, so the
   Activity tab never hides them.
7. **Now order:** questions, then the update, then children or people. Questions about a child
   come first.
8. **People cards only in groups without children**; with children the replies show inside the
   update card.
9. **Question replies become tap + Send** so a note can be added, following the mockup. Alert
   responses keep their Phase 4 behaviour.
10. **Activity leaves out membership events** and shows alert entries only when alerts are on.
11. **Activity: 20 in the poll, then 50 per "Show earlier"**; no unread badge.
12. **Activity has its own builder**, separate from the report's, tested on shared fixtures.
13. **Update replies use the waiting list** like question replies; posting and closing don't.
14. **Push text:** "Someone in your group posted an update. Open Rallvo to see it."
15. **At most one update push per outing per 2 minutes**; the update itself always posts.
16. **Activity is ordered by server time** (a late tap shows at the top, marked "Sent late"), not by
    the time it was tapped.
17. **Notes never show on a child's card or Recent reports**, only in question views, Activity and
    the report.
18. **An update still open when the outing ends stays open** in the data; the report shows no close
    row for it.
