# Phase 2a: group onboarding (invitations, guest approval, children, co-organizer)

Status: draft, 2026-12-25. Implements FR-104 and FR-105 and the Phase 2 part of ENG-002 from
_Rallvo MVP Functional Requirements and Implementation Plan_ v1.0. FR-106 (notification readiness)
is Phase 2b, a separate spec (see "Not in this phase").

The founder asked for this run to go from spec to review-ready build without questions. Every
decision Claude made alone is listed in "Decisions made without the founder" at the end, for
correction before anything is committed.

## Why

After paying, an organizer has nothing to do: the success page says "Next: invite the adults in
your group" and nothing exists. The MVP is not done until adults can join the group in seconds,
with no account, while a forwarded or guessed link reveals nothing about the children.

## Goals

- The organizer shares one link (copy, or the phone's share sheet, which covers WhatsApp).
- An adult opens it, types a display name and asks to join. No email, phone, password or account.
- The organizer (or the one co-organizer) approves or declines each request.
- An approved adult's device gets a guest session scoped to that one outing. Same device, no sign-in
  again. A new device asks again.
- The organizer adds children (first name or nickname, optional age range, an authorized guardian),
  after an explanation of what is collected and why.
- The organizer can make one approved adult the co-organizer, take that role back, remove any adult,
  and revoke the link. The server rejects a removed guest at once.
- Everything expires when the outing ends.

## Non-goals (this phase)

- Notifications, PWA install and the test notification (FR-106, Phase 2b).
- The coordination dashboard, sightings and requests (Phase 3). An approved guest sees the group
  (adults and children), not whereabouts.
- Direct invitations by email or phone, recovery, guest accounts.
- Closing an outing, reports, data deletion jobs (Phase 5). Rows are left in place when an outing
  ends; access stops by time.

## Anti-goals (a failure even if it works)

- Any child data (name, age range, count) reachable without an approved session, including in the
  invite preview, the page title, the URL or logs.
- A forwarded link that lets someone act as an approved member.
- A guest needing an email or phone to join.
- Copy that promises safety ("safe", "tracked", "guaranteed", "found", "monitor").

## Who can do what

| Action                                  | Organizer | Co-organizer                                      | Approved guest | Pending guest        |
| --------------------------------------- | --------- | ------------------------------------------------- | -------------- | -------------------- |
| See / copy / share the invite link      | yes       | yes                                               | no             | no                   |
| Make a new link (old one stops working) | yes       | yes                                               | no             | no                   |
| Turn the link off                       | yes       | yes                                               | no             | no                   |
| Approve / decline requests              | yes       | yes                                               | no             | no                   |
| Remove an adult                         | yes       | yes, guests only (not themselves; they use Leave) | no             | no                   |
| Make / unmake co-organizer              | yes       | no                                                | no             | no                   |
| Add / edit / remove children            | yes       | no                                                | no             | no                   |
| See the group (adults, children)        | yes       | yes                                               | yes            | no                   |
| See own request status                  | n/a       | yes                                               | yes            | yes                  |
| Leave the group                         | n/a       | yes                                               | yes            | yes (cancel request) |
| Billing, refunds, report                | yes       | no                                                | no             | no                   |

## When group setup is open

Group actions (everything in the table except "see own status" and "leave") need all of
("setup open"):

- the outing is not canceled;
- it has an entitlement that is neither suspended nor revoked (a valid pass). This is a new helper,
  `hasValidPass`, which **ignores the entitlement's `startsAt`**: setup happens before the start.
  The existing `hasActiveEntitlement` (start ≤ now < end) stays for Phase 3 coordination;
  today nothing sets `suspendedAt`/`revokedAt` (refunds are owner-reviewed in Stripe), so this
  part is ready for when something does;
- now is before the outing's end.

Before payment the organizer's Group section shows one line: "Pay to invite adults and add
children." If the pass is later suspended or revoked (refund, dispute) the section shows "Group
setup is paused while we check this outing's payment." and nothing can be changed.

Reads after setup closes:

- **Organizer:** `GET /outings/:id/group` keeps working after the end and while the pass is
  suspended or revoked: the same lists, `open: false`, `canManage: false`, and a `closedReason`
  (`ended` | `pass_inactive` | `unpaid`). The page shows them read-only.
- **Guest:** an approved guest reads the group only while setup is open. Otherwise
  `GET /guest/outings/:id` returns only `me` plus `closedReason`, and the page shows "This outing
  has ended." (`ended`) or "This group isn't available right now." (`pass_inactive`). No adults or
  children.

## Data model (new Prisma models, one migration)

```prisma
enum MemberStatus { pending approved declined removed left }
enum MemberRole   { guest co_organizer }
enum AgeRange     { under_3 age_3_5 age_6_8 age_9_12 age_13_plus }

model Invitation {
  id        String    @id @default(uuid())
  outingId  String
  token     String    @unique   // 32 random bytes, base64url (see decisions: stored as-is)
  createdAt DateTime  @default(now())
  expiresAt DateTime            // the outing's endsAt at creation
  revokedAt DateTime?
  outing    Outing    @relation(fields: [outingId], references: [id])
  members   Member[]
  @@index([outingId])
  // Hand-written partial unique index: one Invitation per outing WHERE "revokedAt" IS NULL.
}

model Member {
  id           String       @id @default(uuid())
  outingId     String
  invitationId String
  displayName  String
  status       MemberStatus @default(pending)
  role         MemberRole   @default(guest)
  requestedAt  DateTime     @default(now())
  decidedAt    DateTime?
  endedAt      DateTime?    // removed, declined or left
  outing       Outing       @relation(fields: [outingId], references: [id])
  invitation   Invitation   @relation(fields: [invitationId], references: [id])
  sessions     GuestSession[]
  guardianOf   Child[]
  @@index([outingId, status])
  // Hand-written partial unique index: one Member per outing
  // WHERE role = 'co_organizer' AND status = 'approved'.
}

model GuestSession {
  id         String   @id @default(uuid())
  tokenHash  String   @unique
  memberId   String
  expiresAt  DateTime            // the outing's endsAt
  createdAt  DateTime @default(now())
  member     Member   @relation(fields: [memberId], references: [id], onDelete: Cascade)
  @@index([memberId])
}

model Child {
  id                  String    @id @default(uuid())
  outingId            String
  name                String              // first name or nickname, 1–40 chars
  ageRange            AgeRange?
  guardianMemberId    String?             // null = the organizer is the guardian
  guardianConfirmedAt DateTime?           // when the organizer confirmed; null = guardian needed
  createdAt           DateTime  @default(now())
  updatedAt           DateTime  @updatedAt
  outing              Outing    @relation(fields: [outingId], references: [id])
  guardian            Member?   @relation(fields: [guardianMemberId], references: [id])
  @@index([outingId])
}
```

`Outing` gains the back-relations. Removing a child deletes its row (data minimisation). Members
are never deleted in this phase; their status changes.

## Tokens and sessions

- **Invite token:** 32 random bytes, base64url. The link is `<WEB_URL>/join#<token>`: in the
  fragment, so it never reaches server logs, analytics or Referer headers (same as the sign-in
  link). The token is in the request body of the API calls, never in a URL.
- **Guest session:** on "Ask to join" the API creates the pending Member and a GuestSession, and
  sets an httpOnly cookie `rallvo_guest_<outingId>` (same flags as the organizer cookie: httpOnly,
  SameSite=Lax, Secure outside local, path `/`), Max-Age up to the outing's end. Only the SHA-256
  hash is stored. One cookie per outing, so one device can be in two outings.
- The cookie is the device's identity for that outing. **Access is decided by the member's current
  status on every request, never by whether a session row exists.** Pending → it can read only its
  own status. Approved → it can read the group (while setup is open). Declined or removed → every
  group read or write returns 403 `{code:'not_a_member'}`, and the status read returns the final
  status so the page can say "wasn't approved" or "no longer in this group".
- Decline and remove keep the session rows (they only resolve the device to its member; the status
  blocks everything else). Leave deletes the device's session and clears its cookie, so that device
  then sees "You're not in this group on this device".
- Session rows expire at the outing's end and then grant nothing. For 24 hours after the end the
  cookie (Max-Age = end − now + 24 h) still resolves to its member **only** so the status read can
  return `closedReason: 'ended'` and the page can say "This outing has ended."; after that it
  resolves to nothing.
- A device whose session is pending or approved and opens the link again goes to its status/group
  page instead of asking twice. A declined or removed device may ask again: a new pending member,
  a new session, the cookie replaced (approval is still needed).

## API (all under `/v1`, behind `OrganizerAppEnabledGuard`; writes pass the existing Origin check)

Organizer routes use `SessionGuard` and own-outing checks (404 for anyone else's outing).
Co-organizer-capable routes use a `GroupActorGuard`, which on **every request**:

1. if an organizer session cookie is valid and that organizer owns `:id` → actor = organizer;
2. otherwise reads only the cookie named `rallvo_guest_<:id>`, hashes it, loads the session with its
   member, and requires: session not expired, `member.outingId === :id`, `member.status ===
'approved'`, `member.role === 'co_organizer'` → actor = co-organizer;
3. otherwise 404 (organizer routes) / 403 `not_a_member`.

Nothing about the role is cached in the cookie or the session. A co-organizer who is demoted or
removed loses these routes on the next request. The setup-open check runs in the service, inside
the transaction, after the lock (below).

| Method & path                                   | Who                                                      | Does                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /outings/:id/group`                        | organizer, co-organizer                                  | invitation (link token, expiresAt) or null, pending requests, approved adults (with role), children, `canManage`, `open`                                                                                                                                                                                                                        |
| `POST /outings/:id/invitation`                  | organizer, co-organizer                                  | Creates the link; if one is active, revokes it and creates a new one, and declines its pending requests                                                                                                                                                                                                                                         |
| `DELETE /outings/:id/invitation`                | organizer, co-organizer                                  | Turns the link off; declines its pending requests                                                                                                                                                                                                                                                                                               |
| `POST /outings/:id/members/:memberId/approve`   | organizer, co-organizer                                  | pending → approved                                                                                                                                                                                                                                                                                                                              |
| `POST /outings/:id/members/:memberId/decline`   | organizer, co-organizer                                  | pending → declined                                                                                                                                                                                                                                                                                                                              |
| `POST /outings/:id/requests/decline-all`        | organizer, co-organizer                                  | every pending → declined                                                                                                                                                                                                                                                                                                                        |
| `DELETE /outings/:id/members/:memberId`         | organizer; co-organizer for guests other than themselves | approved → removed; if co-organizer, role → guest; guardian rule below                                                                                                                                                                                                                                                                          |
| `PUT /outings/:id/co-organizer` `{memberId      | null}`                                                   | organizer                                                                                                                                                                                                                                                                                                                                       | Sets or clears the one co-organizer (approved members only) |
| `POST /outings/:id/children`                    | organizer                                                | Adds a child                                                                                                                                                                                                                                                                                                                                    |
| `PATCH /outings/:id/children/:childId`          | organizer                                                | Edits name, age range, guardian                                                                                                                                                                                                                                                                                                                 |
| `DELETE /outings/:id/children/:childId`         | organizer                                                | Deletes the child                                                                                                                                                                                                                                                                                                                               |
| `POST /invitations/preview` `{token}`           | anyone (throttled)                                       | Organizer's name, start, end, time zone. **Not the outing name** (organizers write names like "Amara's 7th birthday"), nothing about members or children. 404 `{code:'invite_unavailable'}` for unknown, revoked, expired, or an outing not open for setup                                                                                      |
| `POST /invitations/join` `{token, displayName}` | anyone (throttled)                                       | Creates a pending member + session, sets the cookie, returns `{outingId, status}`. If this device already has a live session for that outing, returns it instead                                                                                                                                                                                |
| `GET /guest/outings/:id`                        | guest cookie                                             | Always `{me:{memberId, displayName, status, role}, organizerName}`. For an approved member while setup is open: the outing summary (with its name), adults and children; for a co-organizer also the management data of `GET /outings/:id/group` (without children editing). Otherwise `closedReason`. No cookie / unknown → 404 `not_a_member` |
| `POST /guest/outings/:id/leave`                 | guest cookie                                             | Pending → left (cancels the request); approved → left (co-organizer role cleared; guardian rule below); deletes this device's session, clears the cookie                                                                                                                                                                                        |

Validation: `displayName` and child `name` are trimmed, 1–40 characters, no control characters.
Duplicate display names are allowed (the approver sees request times).

Error codes added to `lib/outing-errors.ts` with plain messages: `invite_unavailable`,
`group_closed` ("Group setup is closed for this outing."), `group_full`, `too_many_requests`,
`not_a_member`, `member_not_pending`, `member_not_approved`, `invalid_guardian`, `child_limit`.

Concurrency: **every group write** (join, invitation create/rotate/revoke, approve, decline,
remove, leave, co-organizer set, child add/edit/remove) runs in a transaction that first takes
`SELECT id FROM "Outing" WHERE id = $1 FOR UPDATE`, then re-reads the invitation, statuses and
counts under that lock, as `outings.service.ts` does with the Organizer row. So a join that races a
revoke either lands before it (and is declined with the other waiting requests) or sees the link
revoked and gets `invite_unavailable`; parallel joins and child adds cannot pass the caps. Approve,
decline and remove also use conditional `updateMany` on the expected status, so the loser of two
racing approvers gets 409 `member_not_pending` / `member_not_approved`. The co-organizer partial
unique index backs the one-co-organizer rule; `PUT` clears the old one and sets the new one in the
same transaction.

Guardian rules (server-side): `guardianMemberId` must be null (the organizer) or an **approved
member of the same outing**, else 400 `invalid_guardian`. When a member who is a guardian is
removed or leaves, in the same transaction their children get `guardianMemberId = null` and
`guardianConfirmedAt = null` ("guardian needed"). The organizer sees "Choose a guardian for <name>"
on those children until they pick one and confirm again. Children are never shown with a guardian
who is no longer in the group.

## Abuse safeguards (configurable, defaults)

- `GROUP_MAX_ADULTS` 50 approved adults (the organizer not counted) → `group_full` on join and on
  approve.
- `GROUP_MAX_PENDING` 20 waiting requests per outing, counted separately → `too_many_requests`.
- `GROUP_MAX_CHILDREN` 30 → `child_limit`.
- `preview` and `join` use the existing `ThrottlerGuard` (per IP), with a tighter limit for `join`
  (30 per 15 minutes per IP).

## Logs

Ids and event names only, like the rest of the API: `invitation.created`, `invitation.revoked`,
`member.requested`, `member.approved`, `member.declined`, `member.removed`, `member.left`,
`co_organizer.set`, `co_organizer.cleared`, `child.added`, `child.updated`, `child.removed`. Never
tokens, display names or child names. Request logging already strips bodies.

## Web screens (Gallery system, DESIGN.md; 640 px app width)

### Organizer: outing page, new "Group" section (below the pay card, above payment history)

Paid and open:

1. **Invite adults** — the link in a read-only field, **Copy link** (primary) and **Share** (only
   where `navigator.share` exists; shares the title "Join an outing on Rallvo" (never the outing name) and the URL). Below,
   quiet actions: **Make a new link** (confirm: "The old link will stop working and its waiting
   requests will be declined.") and **Turn off link**. Helper text: "Anyone with this link can ask
   to join. You approve each person." If there is no link yet: **Create invite link**.
2. **Waiting for approval** (only when there are requests): each row shows the display name and
   the request time ("asked 2 min ago", Plex Mono), with **Approve** and **Decline**. A line above:
   "Only approve people you recognise. If you're not sure, check with them outside Rallvo." A
   request whose name matches (case- and space-insensitive) another waiting or approved adult shows
   "Another adult uses this name" under it. **Decline all** (quiet, inline confirm) when there are
   two or more.
3. **Adults** — "You (organizer)" first, then approved adults by approval time. Each guest row has
   **Remove** (inline confirm) and, for the organizer, **Make co-organizer** / **Remove
   co-organizer**. The co-organizer row carries a "Co-organizer" tag (mist/slate badge).
4. **Children** — before the first child, an explanation panel (sand): "Add each child's first name
   or a nickname. An age range is optional. Add a child only with their parent or guardian's
   agreement. Approved adults in this group see these names; the end-of-outing report is for you
   only." Then the list (name, age range, "Guardian: <name>", or "Choose a guardian" in
   `coral-deep` when the guardian is needed), each with **Edit** and **Remove**,
   and **Add a child**, which opens an inline form: Name, Age range (optional select), Guardian
   (select: you or an approved adult), and a required checkbox: "<name> agreed to add this child",
   or, when you are the guardian, "I'm this child's guardian or have their guardian's agreement".
   Save / Cancel.

The page refreshes the group every 10 seconds while the tab is visible, so new requests appear.

Unpaid: one line "Pay to invite adults and add children." Ended: lists read-only, "This outing has
ended."

The success page copy and the pay card copy stay as they are (they are now true). The success
page's "Go to my outing" link goes to `/outings/<id>#group`.

### Guest: `/join` (the invite link)

Route group `(guest)` with the same `ORGANIZER_APP_ENABLED` and host checks as the organizer
layout, the shared site header (no "My outings") and the homepage footer.

- Reads the token from the fragment, then calls `preview`. If this device already has a pending
  or approved session for that outing, `preview` says so (`existing: { outingId }`) and the page
  goes straight to `/g/<outingId>`. Two tabs pressing "Ask to join" at the same instant, before
  either has a cookie, can create two waiting requests with the same name; they are flagged
  "Another adult uses this name" and the organizer declines one (accepted).
- **Ask to join:** "<Organizer> invited you to an outing on Rallvo", the dates, a name field "Your name"
  (hint: "So the organizer recognises you. No email or phone needed."), **Ask to join**.
- Unknown/revoked/expired: "This invite link isn't working. Ask the organizer for a new one."
- After asking, the page replaces the URL (drops the fragment) and goes to `/g/<outingId>`.

### Guest: `/g/<outingId>` (status, then the group)

- **Pending:** "Waiting for <organizer> to approve you", "You asked as <name>." No outing name until
  approved. Polls every 5 seconds. **Cancel request** (quiet).
- **Approved:** the outing name and dates (the matted card), **Adults** (names, co-organizer tag,
  "You"), **Children** (name, age range). Line: "Coordination opens at the start time." before the
  start. **Leave group** (quiet, inline confirm). A co-organizer also sees the Invite, Waiting for
  approval and Adults management sections (no Children editing, no co-organizer controls).
- **Declined:** "Your request wasn't approved. If you think this is a mistake, contact the
  organizer."
- **Removed:** "You're no longer in this group."
- **Left / no session:** "You're not in this group on this device. Open the invite link to ask to
  join."
- **Ended:** "This outing has ended."

Guest page titles are always "Rallvo" (the outing name can contain a child's name). The guest pages
call the API with plain `apiFetch`, never `useAuthedApi` (that sends 401s to the organizer sign-in).

## Tests

- API unit tests per domain function (permissions table, setup-open rule, name validation).
- API integration tests (real Postgres, like `payments.e2e-spec.ts`): the full lifecycle; a forwarded
  link from a second "device" (no cookie) sees only the preview; pending/declined/removed/left/
  expired sessions get 403 on group reads and writes, while declined and removed still read their
  final status; a co-organizer cannot reach children, the co-organizer endpoint, billing
  (`/outings/:id`, checkout) or another outing (a co-organizer cookie of outing A on outing B's
  routes); a co-organizer demoted mid-session loses management on the next request; two approvers
  race; a join racing a revoke; parallel joins at the caps; revoke declines pending; removing a
  guardian sets "guardian needed"; a guardian from another outing or not approved is rejected;
  unpaid, ended and pass-revoked outings reject setup but the organizer can still read; preview
  never contains the outing name, member or child fields.
- Web unit tests for the new components and copy.
- Playwright: organizer pays (fake), creates a link, a second browser context joins, the organizer
  approves, the guest sees the group, the organizer adds a child, the guest sees it, the organizer
  removes the guest, the guest sees "You're no longer in this group"; plus axe on each new screen
  (mobile and desktop).

## Not in this phase

- **Phase 2b (FR-106):** guide guests to enable notifications and add to Home Screen, a test
  notification, explicit acknowledgment, organizer view of ready / not confirmed / unavailable. Needs
  Web Push keys (a new secret the founder adds), a service worker and a manifest. Next spec.
- Privacy page: it does not yet mention children's nicknames or guests' display names. Added to the
  backlog "Before real customers" list, not changed here (legal text).
- The demo still shows exact ages; FR-104 asks for age ranges. Already in the requirements map.

## Decisions made without the founder

1. **Phase 2 split** into 2a (this) and 2b (notifications), because 2b needs a new secret and a
   service worker and is independent.
2. **Invite token stored as-is** (not hashed), so the organizer can copy the same link again any
   time. Risk accepted: a database leak would let someone _ask_ to join, which still needs approval.
   Sign-in links and sessions stay hashed.
3. **One active link per outing.** "Make a new link" and "Turn off link" both decline the old link's
   waiting requests (a leaked link's requests are the likely bad ones; real people ask again).
4. **Link and guest sessions expire at the outing's end**, the maximum FR-105 allows.
5. **Co-organizer powers:** invite link, approve/decline, remove guests. Not children (guardian
   authorization stays with the organizer), not the co-organizer role, not billing or report.
6. **Guardian** = the organizer or an approved adult, chosen from a list, plus a required checkbox
   that this person agreed. Stored as the member id and the time of confirmation.
7. **Age ranges:** Under 3, 3–5, 6–8, 9–12, 13+; optional.
8. **Name rules:** 1–40 characters for display names and child names; duplicates allowed.
9. **Limits:** 50 adults, 20 waiting requests, 30 children per outing; join 30 per 15 min per IP.
10. **Approved guests see adults' and children's names** (needed for Phase 3 coordination); they
    do not see who is pending.
11. **Polling, not live updates:** organizer page every 10 s, pending guest every 5 s. Sockets come
    with Phase 3/4.
12. **One cookie per outing** (`rallvo_guest_<outingId>`).
13. **UI built without a separate mockup round**, in the existing Gallery components; the founder
    reviews after-screenshots and can send changes. DESIGN.md §9 gets these screens as "built,
    founder review pending".
14. **Group lives on the outing page** (a section with an anchor), not a separate page.
15. **Privacy page change goes to the backlog**, not into this build.
16. **No feature-usage count** in this phase (the Rallvo measurement decision is still open in the
    backlog).
17. **The invite preview and the waiting screen hide the outing name** (it may contain a child's
    name); the guest sees it once approved.
18. **Decline and remove keep the device's session** so it can show the right message; access is
    decided by the member's status. A declined or removed device may ask again only through a new link.
19. **When a guardian leaves or is removed,** their children stay and are marked "guardian needed"
    until the organizer picks a new guardian and confirms again.
20. **Lookalike names are flagged** ("Another adult uses this name"), and there is **Decline all**.
21. **If the pass is suspended or revoked** (refund, dispute), setup pauses and approved guests lose
    group access; the organizer can still read the lists.
22. **Guest cookies outlive the outing by 24 hours** only to show "This outing has ended."; the
    session grants nothing after the end.
23. **Rate limits:** invite preview 60 per 15 min per IP; join 30 per 15 min per IP. A 429 on
    `/join` shows "Too many tries from this network. Wait a few minutes and try again."
