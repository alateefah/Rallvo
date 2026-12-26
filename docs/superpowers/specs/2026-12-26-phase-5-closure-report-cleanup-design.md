# Phase 5: closure, report and cleanup (FR-301 to FR-305)

Status: draft, 2026-12-26. Implements FR-301/302 (close and revoke), FR-303/304 (organizer-only
report) and FR-305 (data cleanup) from _Rallvo MVP Functional Requirements and Implementation Plan_
v1.0. Builds on Phases 2–4: guards, the outing lock, `setupState`, push dispatch, the email
provider and the contact-cleanup timer pattern are reused unless this spec says otherwise.

The founder asked for this run to go from spec to review-ready build without questions. Every
decision Claude made alone is listed in "Decisions made without the founder" at the end.

## Why

Rallvo promises one temporary outing: a group that exists for the day, then closes, with no
invitation that keeps working and no lasting record of where children were. After the outing the
organizer gets one short report for their own records, for 24 hours, and then Rallvo deletes the
group's identifiable data. Closing cleanly also matters for safety: an alert still open at the end
must be recorded as unresolved, never as anything that sounds like a good outcome, and people must
be told before the group closes that Rallvo stops at the end.

## Goals

- **Close**: the organizer can end an active outing early; the server closes every outing at its
  purchased end time. Closing revokes the invitation and every guest session, stops coordination,
  join requests and notifications, and records any open alert or question as unresolved.
- **Warn**: participants see that the outing is about to close (a banner in the last 30 minutes and
  one push 15 minutes before the end) with the external-help line.
- **Report**: from closure, the original organizer (only) can view the report in the app and
  download it as a PDF, for 24 hours. The organizer gets an email saying it is ready. The organizer
  can delete it early.
- **Cleanup**: 24 hours after closure (or at once when the organizer deletes the report), Rallvo
  deletes the outing's identifiable group data, idempotently, with an audit log, keeping billing
  records.
- **Disclosure**: adults are told when they join that what they report may appear in the
  organizer's report.
- A documented retention policy (`docs/data-retention.md`) including backups.

## Non-goals (this phase)

- Extending, reopening or re-buying time on an outing (never; FR-302).
- Emailing the report, attaching it, or any shared or public report link.
- Report access for co-organizers or guests.
- A feedback reminder email (a single on-screen question only; see "Feedback").
- Refunds and support (Phase 6). Turning urgent alerts on in production.
- An incident handoff integration. The written handoff procedure is drafted as a doc for the
  founder to review (FR-302: review before live urgent-alert release).

## Anti-goals (a failure even if it works)

- A guest, co-organizer, another organizer or anyone with a guessed URL getting the report or PDF.
- Any group write, join, invite use or notification accepted after closure, even with an existing
  session.
- An alert or question closed at the end shown as reunited, sorted, resolved or "found".
- A report that presents participant claims as verified facts.
- A durable or public report URL; a stored PDF.
- Cleanup that deletes a payment, refund, entitlement or webhook record, runs twice with different
  results, or deletes an outing that has not closed.
- Promising instant deletion from backups.
- A child name, the outing name, a note or a place in a push payload or in logs (Phase 3 rule).
- Copy using safe, tracked, guaranteed, found or monitor (DESIGN.md §6).

## Outing lifecycle

Stored statuses stay `draft`, `payment_pending`, `scheduled`, `canceled`, `completed`; `active` and
`expired` stay derived (`computeOutingStatus`). This phase adds:

- `Outing.endedAt DateTime?`: when the organizer ended it early (`status = completed`).
- `Outing.closedAt DateTime?`: the moment the outing closed: `endedAt` for a manual end, `endsAt`
  for a time-based end (even when the sweep runs later). Set once, by closure.
- `Outing.closingWarnedAt DateTime?`: when the 15-minute push went out (so it goes once).
- `Outing.purgedAt DateTime?`: when cleanup deleted the group data.
- `Outing.reportDeletedEarly Boolean @default(false)`: the organizer deleted the report before the
  window ended.

`completed` means ended early by the organizer. `expired` means it ran to its end time. Both are
closed. A canceled outing is a deleted draft (unchanged) and never has a report.

`setupState` treats `status = completed` or `closedAt` set as closed with reason `ended` (today
only `endsAt` does). Everything that is closed today when the time has passed is also closed after
a manual end. There are no exceptions after the end: the Phase 4 "close an open alert after the
end" path (`allowEnded`, and the web's `canCloseAlerts` for ended boards) is removed, because an
alert still open at the end is recorded as unresolved (FR-302).

**Report state** is separate from the outing state:

| State       | When                                                     |
| ----------- | -------------------------------------------------------- |
| `none`      | Not a paid outing, or never opened (unpaid, canceled)    |
| `pending`   | Paid and not closed yet                                  |
| `available` | `closedAt` set, `now < closedAt + 24 h`, `purgedAt` null |
| `deleted`   | `purgedAt` set (window over or deleted early)            |

`REPORT_WINDOW_HOURS = 24` in `@rallvo/shared`. The window counts from `closedAt` (the real end
moment). Outings that ended before this phase deploys are closed by the first sweeps with
`closedAt = endsAt`, so their window is already over: they get no email and go straight to cleanup.
Refunded or suspended outings that were paid still close and get a report.

## Ending early (organizer)

- "End outing now" on the organizer outing page while the outing is `active` (paid, started, not
  ended). Confirmation in place (a row that opens, Phase 4 pattern) with the text: "Ending closes the
  group for everyone now. Open alerts and questions are recorded as unresolved. You can't reopen or
  extend it." and buttons "End outing" / "Cancel".
- `POST /v1/outings/:id/end` (organizer session, owner only). Under the outing lock: if already
  `completed` → 200 with the outing (idempotent replay); else if not active → 409
  `outing_not_active`; else set `status = completed`, `endedAt = now`, and run closure in the same
  transaction.
- Before the start, nothing changes (the organizer can still delete a draft; a paid scheduled outing
  cannot be ended or deleted in this phase).

## Closure

Closure is one function, `closeOuting(tx, outingId, now): Promise<boolean>`, run in its own
transaction under the outing lock (`lockOuting`), either by the manual end or by the closure sweep.
It re-reads the outing under the lock and returns `false` (doing nothing) if `closedAt` is already
set, so two instances or a manual end racing the sweep close it once. With `at = endedAt ?? endsAt`
it:

1. Sets `closedAt = at`.
2. Revokes the invitation (`revokedAt = at`) and ends every guest session (`expiresAt = at`). Ended
   sessions already give guests no data: the guest API answers with `closedReason: 'ended'` and empty
   lists during the existing 24-hour grace, which is what the guest page shows as "This outing has
   ended." Cleanup deletes the sessions.
3. Declines every pending join request (`status = declined`, `decidedAt = at`).
4. Closes every open alert as `unresolved`, `closedAt = at`, `closedByMemberId = null`,
   `closedByOrganizer = false` (this combination means "closed by Rallvo at the end").
5. Closes every open question as `unresolved` the same way.
6. Returns `true`. After commit, only the call that returned `true` sends the organizer the "report
   ready" email, and only if `now < closedAt + 24 h` (best effort; a failure is logged and not
   retried; the report page still works).

No push is sent at closure. **Every push send path checks the outing is still open** (not
`completed`, `closedAt` null, `now < endsAt`) immediately before each send, alongside the existing
membership check: question, reminder, alert, alert-closed, the closing warning and the notification
test send. A dispatch already in flight when closure commits stops at its next send. Push receipts
(`POST /v1/push/receipts`) skip the write once the outing's `closedAt` is set.

**Closure sweep**: `OutingClosureTimer`, every **60 seconds** after a short startup delay, never
throws, off under Jest (contact-cleanup timer pattern for scheduling and logging). It selects
candidates with a plain query, then handles **each outing in its own transaction** with
`lockOuting` and a re-check under the lock, so it is safe across API instances without a global
advisory lock, and one failing outing doesn't roll back the others. Each tick:

- Warn: outings that are paid, open, not warned, and `endsAt - 15 min ≤ now < endsAt`. **Claim first**
  (`updateMany ... where closingWarnedAt IS NULL` sets it; only a claim that updated a row sends),
  then send one push to every ready member and the organizer. Payload `{kind:'closing', url}` with
  body "Your Rallvo outing closes in 15 minutes." (no names). Outings shorter than 15 minutes are
  never warned by push. A crash after the claim means no warning (accepted; the banner still shows).
- Close: outings with an entitlement, `closedAt` null, and `endsAt ≤ now` → `closeOuting` each,
  oldest first, at most 50 per tick. (Manual ends close in their own request.)
- Purge: outings with `closedAt + 24 h ≤ now` and `purgedAt` null → cleanup (below), at most 20 per
  tick.
- Feedback comments older than 30 days are cleared (`comment = null`).

Settings: `OUTING_CLOSURE_ENABLED` (default on; off under Jest, like `CONTACT_CLEANUP_ENABLED`). `apps/api/.env.example` documents it.

**Access after closure** (now explicit and tested):

- Guests and co-organizers: sessions are ended, so reads return `closedReason: 'ended'` with no group
  data and writes are rejected; the guest page shows "This outing has ended. The group is closed."
  After cleanup the sessions are gone and the page shows the existing "link no longer works" state.
- Invite links: `invite_unavailable` (the invitation is revoked).
- Every coordination and group write: 409 `group_closed`, including alert closes (no after-end path).
- The organizer keeps the read-only outing page and dashboard until cleanup (no writes); that is the
  only live view left, and the report is the record.
- Notifications: nothing is sent for a closed outing (the per-send open check above).

## Warning before the end

- Dashboard banner (organizer and guests) in the last 30 minutes before `endsAt`, above Right now:
  "This outing closes at 4:00 PM. After that, Rallvo closes the group. If a child is missing, tell a
  lifeguard, venue or security staff, or call 911 now." Times in the outing's time zone. Computed on
  the client from `endsAt` and the clock (no new API field).
- The 15-minute push (above), only to people whose notifications are ready. It opens the outing.
- Copy says "closes", never "expires" to participants.

## Report (FR-303/304)

**Who**: only the outing's own organizer, with a valid organizer session. The report routes use the
organizer `SessionGuard` only (never `GroupActorGuard` or `ParticipantGuard`, which admit
co-organizers) and the `getOwned` lookup (`id`, `organizerId` = the session's organizer, status not
canceled). Co-organizer and guest cookies don't authenticate them. A different organizer gets 404
(no existence oracle).

**Consistency**: the report is read in one transaction that first takes the outing lock in share
mode (`shareLockOuting`) and checks `closedAt`, `purgedAt` and the window inside it; the JSON and the
PDF are rendered from that snapshot. Cleanup takes the outing lock for update, so a report read and
a purge never interleave.

**Routes** (API, organizer session):

- `GET /v1/outings/:id/report` → JSON `OutingReport` (for the in-app view). 404 unless the report
  state is `available`.
- `GET /v1/outings/:id/report.pdf` → `application/pdf`, generated on demand, never stored, with
  `Content-Disposition: attachment; filename="rallvo-report.pdf"` (no outing name in the filename),
  `Cache-Control: no-store`. Same 404 rule.
- `DELETE /v1/outings/:id/report` → deletes now: runs cleanup immediately and sets
  `reportDeletedEarly`. 204, idempotent once deleted; 404 before closure.

The web reaches these through its existing API client with the organizer cookie; the PDF link is a
normal `<a href>` to the API (same origin rules as other organizer calls). No signed or shareable
URL exists.

**Contents** (`OutingReport`, built by a pure `buildReport` in `domain/`):

- Header: outing name, scheduled start–end (outing time zone), actual end (`endedAt` or `endsAt`),
  "Ended early by the organizer" when `completed`.
- Approved participants: display names and roles as they are at closure (organizer, co-organizer,
  guest), including adults who left or were removed, marked "(left)".
- Children: names, age range, guardian, as at closure.
- Scope note (shown in the report's footer text in the app): the report contains the records still
  in Rallvo at closure. A child removed during the outing is deleted with their activity (Phase 2
  behaviour), so it isn't in the report.
- Totals: reports, questions (sorted / unresolved / cancelled), alerts (reunited / raised by mistake
  / unresolved), replies, alert responses.
- Timeline, oldest first: every report, question, reply, reminder, alert, alert response and close,
  with the time it was tapped (receivedAt when no tapped time), who did it, the child, the action in
  plain words, any place or note, and the outcome. "Sent late" when the record is marked late. Alert
  and question closes at the end read "Recorded as unresolved when the outing closed".
- Footer on every page and at the top of the in-app view: "Everything here was reported by
  participants in Rallvo. It is not independently verified. Rallvo can't revoke copies you
  download."

**In-app view**: `/outings/[id]/report` (organizer area). Title "Outing report", the window line
"Available until Sat 27 Dec, 4:00 PM (your report is deleted then)", "Download PDF", "Delete report
now" (row that opens with "This deletes the report and the outing's group details now. Downloaded
copies aren't affected." / "Delete now" / "Cancel"), then the report content as plain sections.
Organizer outing page shows a "Report" section when the state is `available` (link "View report",
the window line) or `deleted` ("Report deleted on …"). Nothing about the report is shown to
guests or co-organizers.

**PDF**: generated in the API with `pdfkit` (MIT, pure JS) using an embedded open-licensed font
covering Latin and Latin Extended (Hanken Grotesk, OFL, the site's body face; the font file is
committed under `apps/api/assets/fonts/` with its licence). A4/Letter: Letter. One column, title,
header block, totals, timeline table-like rows, footer with page numbers. Characters the font
cannot draw are replaced with "?" rather than failing.

**Email**: after closure, to the organizer's sign-in email: subject "Your Rallvo outing report is
ready", body: the report is in the app for 24 hours, then deleted; a link to "My outings" (which
requires sign-in; not a report URL). No attachment and no outing details (not even the name), so the
email provider's copy holds nothing about the group.

## Feedback

One question on the report page, above the report: "How did coordinating go?" with three choices
("Went well", "Mixed", "Didn't work") and an optional comment (≤ 500). `POST
/v1/outings/:id/feedback` (organizer, report available, once per outing; a second post replaces the
first). Stored in a new `OrganizerFeedback` table linked to the organizer's account (not to the outing), with
the rating, comment, outing end date and created time, so the rating survives cleanup. The comment
field's hint says "Please don't include children's names." Comments are cleared 30 days after they
are written; the `outingRef` (used only to replace an earlier answer for the same outing) is cleared
at cleanup. After answering: "Thanks. This helps us improve Rallvo." Logged as `feedback.submitted`
with the rating only.

## Cleanup (FR-305)

`purgeOuting(tx, outingId, now)` in its own transaction, under the outing lock, only when
`closedAt` is set and (`closedAt + 24 h ≤ now` or the organizer asked). It deletes, for that outing:
alert deliveries, recipients, responses, alerts; question reminders, replies, questions; child
reports; client taps; push subscriptions (organizer's and members' for this outing); guest sessions;
children; members; invitations. It keeps the `Outing` row (organizer-owned: name, dates, statuses,
timestamps) and every `Payment`, `Refund`, `Entitlement` and `ProcessedWebhookEvent`; it replaces
the free-text `name` with a neutral label "Outing on 27 Dec" (start date in the outing's time zone),
clears `destination` and `venueContact`, and clears `OrganizerFeedback.outingRef` for the outing. It
sets `purgedAt = now`. It is idempotent: a second run finds
nothing to delete and leaves `purgedAt` unchanged.

Audit: one log line per purge, `{event:'outing.purged', outingId, counts:{...}, early}`, and a
verification query after the deletes that counts remaining rows of each deleted table for the
outing; a non-zero count logs `outing.purge_incomplete` at error level (Sentry) and leaves
`purgedAt` null so the next tick retries.

After purge, the organizer's outing page shows the outing as ended with "Report deleted on …" and no
group section; "My outings" still lists it.

## Disclosure at onboarding

- Join page (guest asks to join): a line under the name field: "What you share here, including
  reports about children, may appear in the organizer's end-of-outing report. Rallvo deletes the
  group's details 24 hours after the outing ends."
- The organizer's add-child form gets: "Activity about this child may appear in your end-of-outing
  report."
- Privacy page: a short paragraph on the report and the 24-hour deletion (no legal claims beyond
  that; existing tone).

## Calmer status wording (founder request, 2026-12-26)

The founder asked to stop marking updates "out of date": Rallvo is used when it's needed, and the
label makes people feel they must keep updating the app. Every update keeps its time; nothing is
removed except the label.

- Badge and status line: the "Out of date" state shows the last statement in the past tense with its
  time, in the neutral tone (no warning colour): "Sam was with them · 40 min ago", "Sam saw them ·
  40 min ago" (for both sightings), "You were with them · 40 min ago". Fresh statements are
  unchanged ("With Sam", "Sam can see them", with their time as today).
- The alert card's last-seen line drops " · Out of date" (its time is already shown).
- "Ask for an update." is removed everywhere (the past state and the demo cards), founder
  decision 2026-12-26: it was the last nudge to keep updating.
- The note "Updates older than 15 min are marked out of date." is removed from the dashboard and
  the demo.
- Landing copy that promises the label changes to: "Every update says who shared it and how long
  ago." (audience split) and "Each update shows when it was shared, so nobody mistakes an old one
  for now." (how it works).
- The 15-minute rule stays internally: it still decides the present vs past tense and which
  statement leads, and the reunion button still needs a fresh "I'm with them" (a safety check, not a
  label).

## Retention document

`docs/data-retention.md`: what is kept, what is deleted and when (group data 24 h after closure;
contact enquiries per the existing policy; billing records kept for accounting; feedback comments 30
days), that database backups are kept for 7 days (`backup_retention_period = 7` in
`infra/modules/database`) and roll off on that schedule, that a final database snapshot taken if the
database is ever deleted (`skip_final_snapshot = false`) is kept until removed by hand, that API
logs are kept 30 days (`infra/modules/api_service`) and carry ids and counts but no names, that
Sentry keeps error events for its plan's retention, that the email provider keeps sent-email
records (the report email holds no group details), that deletion from backups is not instant, how
deletion is verified (the verification query and log), and the exceptions (billing, the organizer's
account, feedback ratings, downloaded PDFs, which Rallvo can't reach). Plus `docs/incident-handoff.md`: a one-page draft procedure for an alert open near or at
the end, for the founder to review before urgent alerts go live (FR-302).

## API summary

| Method and path                  | Who               | Result                     |
| -------------------------------- | ----------------- | -------------------------- |
| `POST /v1/outings/:id/end`       | organizer (owner) | 200 outing; 409 not active |
| `GET /v1/outings/:id/report`     | organizer (owner) | 200 `OutingReport`; 404    |
| `GET /v1/outings/:id/report.pdf` | organizer (owner) | 200 PDF; 404               |
| `DELETE /v1/outings/:id/report`  | organizer (owner) | 204                        |
| `POST /v1/outings/:id/feedback`  | organizer (owner) | 204; 404 unless available  |

`OutingResponse` gains `endedAt`, `closedAt`, `reportState`, `reportAvailableUntil`, `reportDeletedAt`.

## Data model (one migration `phase_5_closure`)

`Outing`: `endedAt`, `closedAt`, `closingWarnedAt`, `purgedAt`, `reportDeletedEarly`; index on
(`closedAt`, `purgedAt`) and (`endsAt`, `closedAt`). New `OrganizerFeedback` (id, organizerId FK,
rating enum `went_well | mixed | did_not_work`, comment, outingEndedOn date, createdAt, updatedAt,
columns `outingRef String?` (the outing id as a plain string, not a foreign key, so cleanup and
outing deletion never cascade to it), unique (organizerId, outingRef)).

## Testing

- Unit: `computeOutingStatus` with `completed`; `setupState` with `completed`; report state;
  `buildReport` (ordering, labels, unresolved-at-end wording, "(left)", late); PDF smoke (non-empty,
  starts with `%PDF`, unknown glyph replaced); warn/close/purge selection.
- Integration: manual end (409 when not active, idempotent); closure revokes invite and sessions,
  declines pending, closes open alerts/questions as unresolved by Rallvo; a guest session used after
  closure is rejected; report and PDF: organizer 200 in window, other organizer 404, co-organizer and
  guest have no access, 404 before closure and after purge; delete early; purge deletes exactly the
  listed tables, keeps payments/entitlement/refunds, is idempotent, and the verification guard
  retries; feedback survives purge; warn push sent once with no names.
- e2e: organizer ends an outing early → report page shows totals and the unresolved-at-end line,
  PDF downloads; guest page shows "This outing has ended."; delete report now → "Report deleted".
  axe on the report page at 390 px.

## Decisions made without the founder

1. **Manual end is organizer-only**, while active; not before the start. Cost: a co-organizer
   can't end it.
2. **Closure ends guest sessions at once** (FR-302 revoke): guests see "This outing has ended" and
   no group data; cleanup deletes the sessions. Cost: guests can't look back at the dashboard.
3. **Pending join requests are declined at closure.**
4. **Open alerts and questions close as unresolved, "closed by Rallvo at the end"**, using the
   existing columns (no new outcome).
5. **One warning push at 15 minutes** plus a 30-minute banner; outings under 15 minutes get the
   banner only.
6. **Closure sweep every 60 s**, behind `OUTING_CLOSURE_ENABLED` (default on). A closure can run up
   to a minute after `endsAt`; access is already closed by time in the meantime, and the closure is
   stamped at `endsAt`.
7. **Report window 24 h from the real end moment** (`endedAt` or `endsAt`). Outings that ended
   before this phase go straight to cleanup, with no email.
8. **PDF generated on demand with pdfkit, never stored**, so there are no stored exports to delete.
9. **Organizer can delete the report early**, which deletes the group data at once (the
   "revocable" requirement).
10. **Report email has a link to the app, not to the report**, and no attachment.
11. **Cleanup keeps the Outing row** (dates, status) for the organizer's list and billing, replaces
    the name with "Outing on 27 Dec", and clears destination and venue contact.
12. **Feedback is one on-screen question, no reminder email**, linked to the organizer's account;
    comments cleared after 30 days.
13. **No mockup round** (autonomous phase); the after-screenshots board is the UI review. The new
    screens follow DESIGN.md and the Phase 4 layout patterns.
14. **Hanken Grotesk embedded in the PDF**: names in scripts it doesn't cover show "?".
15. **The incident handoff is a draft doc** for the founder; no code.
16. **The Phase 4 after-end alert close is removed**; after the end nothing can be closed by a
    person, and closure records open alerts and questions as unresolved at the end moment.
17. **Every push send checks the outing is open**, and receipts stop being recorded after closure.
18. **The organizer keeps the read-only page and dashboard until cleanup**; the report is the
    record after that.
19. **The report covers records present at closure**; children removed during the outing (and their
    activity) are not in it, as Phase 2 deletes them.
20. **The report email carries no outing name.**
21. **"Out of date" becomes past tense plus time** (founder request): "Sam was with them · 40 min
    ago", neutral colour, no 15-minute note; the internal 15-minute rule and the reunion check stay.
    Cost if wrong: one wording function.
