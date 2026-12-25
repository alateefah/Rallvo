# Phase 2b: notification readiness (FR-106)

Status: draft, 2026-12-25. Implements FR-106 from _Rallvo MVP Functional Requirements and
Implementation Plan_ v1.0. Builds on Phase 2a (invitations, guest sessions, the Group section).

The founder asked for this run to go from spec to review-ready build without questions. Every
decision Claude made alone is listed in "Decisions made without the founder" at the end, for
correction before anything is committed.

## Why

Phases 3 and 4 send requests and urgent alerts to the adults in a group. Before the outing, the
organizer needs to know whose phone can actually show a Rallvo notification, and each adult needs
a simple way to set that up and prove it once with a test. The requirement is explicit: guide the
set-up, send a test, record an explicit "it arrived", and show the organizer **ready / not
confirmed / unavailable** per participant, without claiming that later notifications will arrive.

## Goals

- An approved adult (guest or co-organizer) and the organizer can each set up notifications on
  their own device from Rallvo: allow notifications, send themselves a test, and tap "It arrived".
- On iPhone and iPad, where web notifications only work from a Home Screen app, the page explains
  how to add Rallvo to the Home Screen and open it from there.
- A person whose device cannot show notifications, or who chooses not to, can say so; they show as
  "Unavailable" rather than "Not confirmed".
- The organizer (and the co-organizer, who manages the group) sees each adult's status in the
  Adults list, plus a one-line count.
- No copy says or implies that future notifications will be delivered.

## Non-goals (this phase)

- Sending any notification other than the self-test (requests and alerts are Phases 3 and 4).
- Notifying the organizer about new join requests (a later, separate decision).
- Native apps, SMS, email or WhatsApp fallbacks.
- Offline support or caching in the service worker (no `fetch` handler).
- Deleting push subscriptions when an outing ends (Phase 5 cleanup; sends are refused after the end).

## Anti-goals (a failure even if it works)

- Copy that promises delivery or safety ("you will be notified", "guaranteed", "safe", "tracked",
  "monitor", "found").
- Child names, the outing name or any location in a notification's text.
- A status of "Ready" without the person tapping "It arrived" on their own device.
- The server sending requests to an arbitrary URL a client supplies (server-side request forgery).
- One person setting or reading another person's readiness.

## Statuses

Three values, `not_confirmed` (default), `ready`, `unavailable`, kept per adult per outing.

| Event                                                                  | New status                            |
| ---------------------------------------------------------------------- | ------------------------------------- |
| Approved, nothing done yet                                             | `not_confirmed`                       |
| Saves a subscription with a different endpoint (new device or browser) | `not_confirmed`                       |
| Saves the same endpoint again (keys refreshed)                         | unchanged                             |
| Taps "It arrived" after a test was sent to the current subscription    | `ready`                               |
| Taps "I can't get Rallvo notifications"                                | `unavailable`, subscription deleted   |
| The push service says the subscription is gone (404/410) on a test     | `not_confirmed`, subscription deleted |

"Ready" records `notifyConfirmedAt`. A person has at most one subscription per outing: saving a new
one with a different endpoint (a new device, or a new browser) replaces the old one and resets the
status to `not_confirmed`. The web only saves when the person taps a button (Turn on notifications,
or Set up this device instead), never on page load, so opening Rallvo on a second device does not
replace the first. "Unavailable" is about the person, not one device: the copy says "I can't get
Rallvo notifications".
The organizer's status lives on the outing (the organizer is not a Member row).

## Who can do what

| Action                             | Organizer | Co-organizer      | Approved guest | Pending / declined / removed / left |
| ---------------------------------- | --------- | ----------------- | -------------- | ----------------------------------- |
| Set up / test / confirm own device | yes       | yes               | yes            | no                                  |
| Mark own device unavailable        | yes       | yes               | yes            | no                                  |
| See everyone's status              | yes       | yes (Adults list) | no             | no                                  |
| Change someone else's status       | no        | no                | no             | no                                  |

Readiness actions are allowed only while group setup is open (the 2a `closedReason` is null: paid,
pass valid, not ended, not canceled), and for a guest only while they are approved and their session
has not expired. Before the outing starts is the expected time to do this. Otherwise the card is
hidden and every readiness write gets the 2a error for that case (`group_closed` 409 for a closed
group; the 2a guest errors for sessions).

## Data model (one migration)

- `enum NotifyStatus { not_confirmed ready unavailable }`.
- `Member`: `notifyStatus NotifyStatus @default(not_confirmed)`, `notifyConfirmedAt DateTime?`.
- `Outing`: `organizerNotifyStatus NotifyStatus @default(not_confirmed)`,
  `organizerNotifyConfirmedAt DateTime?`.
- `PushSubscription`: `id`, `outingId`, `memberId String?` (null means the organizer's),
  `endpoint`, `p256dh`, `auth`, `createdAt`, `testSentAt DateTime?`; `memberId` cascades on delete.
  Partial unique indexes: one row per `(outingId, memberId)` where `memberId` is not null, and one
  per `outingId` where `memberId` is null.
- When a member is removed (by the organizer or co-organizer) or leaves, their subscription is deleted in the same transaction and
  their status is left as is (they no longer appear in the list).

## Push sending

- Standard Web Push with VAPID, using the `web-push` package (4.x), behind an integration module
  `src/integrations/push` like `email`: `PUSH_PROVIDER=webpush|fake`. The default is `fake` when
  `APP_ENV` is `local` and `webpush` otherwise; `fake` outside `local` fails start-up (as
  `PAYMENTS_PROVIDER=fake` does). `fake` records sends in memory and answers success (local, CI,
  e2e).
- Config: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (secret), `VAPID_SUBJECT` (a `mailto:` or
  `https:` URL). All three required at start-up when the provider is `webpush` (any `APP_ENV`). With `fake`,
  the public key sent to browsers is a fixed, valid dummy P-256 key in code (never used to sign), so
  the whole card flow runs locally and in e2e.
- The public key reaches the browser in the API responses that show the card, so no build-time
  web variable is needed.
- **Endpoint allowlist** (stops the server posting to arbitrary hosts): `https:` only, no port, host
  equal to or ending in one of `fcm.googleapis.com`, `.push.services.mozilla.com`,
  `.notify.windows.com`, `web.push.apple.com`, `.push.apple.com`. Anything else: 400
  `invalid_subscription`. Endpoint at most 1,024 characters; `p256dh` 87 and `auth` 22
  base64url characters.
- Payload (encrypted, `aes128gcm`, TTL 300 s, urgency `high`): `{ "kind": "test", "url": "<path>" }`.
  The service worker shows title **"Rallvo"** and body **"Test notification. Open Rallvo to
  confirm it arrived."** Nothing else; no names, no outing name.
- A test send is one request with a 10 s timeout. 201 → `testSentAt` set. 404/410 → subscription
  deleted, status `not_confirmed`, 409 `subscription_gone` ("Set up notifications again"). Any
  other failure → 502 `push_failed`, logged, status unchanged.

## API (all under `/v1`, behind `OrganizerAppEnabledGuard`; writes pass the existing Origin check)

Guest (guest cookie for that outing, approved member, not expired, outing not ended):

- `PUT /guest/outings/:id/notifications/subscription` `{ endpoint, keys: { p256dh, auth } }` → 204. Same endpoint as the saved one: keys updated, status and `testSentAt` unchanged. Different
  endpoint: replaces the saved one, status `not_confirmed`, `testSentAt` null.
- `POST /guest/outings/:id/notifications/test` → 204, or the errors above. 409 `no_subscription`
  if none saved.
- `POST /guest/outings/:id/notifications/confirm` → 204; 409 `test_not_sent` unless the current
  subscription has `testSentAt`.
- `POST /guest/outings/:id/notifications/unavailable` → 204; deletes the subscription.

Organizer (organizer session owning the outing; 401 without a session, 404 otherwise): the same
four under `/outings/:id/notifications/...`. These routes are **organizer only**: they do not use
the 2a `GroupActorGuard` path that admits a co-organizer by guest cookie, so a co-organizer cannot
set the organizer's status (a co-organizer cookie with no organizer session gets 401).

Responses that change:

- `GuestOutingResponse` gains `notifications: NotificationsSelf | null` (null unless approved and
  not ended).
- `GroupResponse` (which the outing page already polls) gains `self: NotificationsSelf | null`:
  the organizer's own readiness when the caller is the organizer, null for a co-organizer (whose
  own readiness is in `GuestOutingResponse.notifications`).
- `NotificationsSelf = { status, confirmedAt, endpoint, testSent, publicKey }`. `endpoint` is the
  person's own saved endpoint (or null), returned only to that person, so the card can compare it
  with this browser's `getSubscription()` and tell "this device" from "another device".
- Everyone's status is visible only to managers: `GroupResponse.adults` items gain `notifyStatus`
  (a new `ManagedAdult` type) and `GroupResponse` gains `organizerNotifyStatus`. The plain guest
  list `GuestOutingResponse.adults` stays `GroupAdult` with no status (a test asserts a plain guest's
  response has none).

Every write takes the outing row `FOR UPDATE` and re-reads the member under the lock, as in 2a. The
push request itself runs **after** the transaction commits (no network call while holding a lock);
`testSentAt` is written in a second short transaction that first checks the subscription is still
the same row.

## Abuse safeguards

- Test sends: at most 5 per person per 15 minutes, keyed by `outingId` + `memberId` (or
  `organizer`), so replacing a subscription does not reset it. Counted in memory per API instance,
  like the 2a throttles (staging runs one instance). 429 `too_many_tests`.
- All notification routes: 30 per 15 minutes per IP (overriding both registered throttlers, as 2a's
  join throttle does).
- A test request without a saved subscription does not count toward the 5.

## Logs

`push.subscribed`, `push.test_sent`, `push.test_failed` (with status code only), `push.gone`,
`notify.confirmed`, `notify.unavailable`, each with `outingId` and `memberId` (or `organizer`). Never
the endpoint, keys or payload. These are the adoption count for this feature.

## Web

### Service worker `/sw.js` (in `apps/web/public`)

- `push`: parse JSON; if `kind === 'test'`, `showNotification('Rallvo', { body: <copy>, tag:
'rallvo-test', data: { url } })`. Unknown kinds show nothing.
- `notificationclick`: close it; focus an open Rallvo window on that path, else open it. Only
  same-origin paths starting with `/g/` or `/outings/` are opened.
- No `fetch` handler, no caching. Served with `Cache-Control: no-cache` and
  `Content-Type: application/javascript`.
- Registered only when the card needs it (not on every page), scope `/`.

### Web app manifests

- Guest: `/g/<outingId>/manifest.webmanifest` (a route handler; the id is validated as a UUID) with
  `name` and `short_name` "Rallvo", `start_url` and `scope` `/g/<outingId>`, `display: standalone`,
  theme and background colours from the Gallery tokens, and PNG icons 192 and 512. The guest layout
  links it on `/g/<outingId>` only.
- Organizer: `/manifest.webmanifest` with `start_url` and `scope` `/outings`, linked from the
  organizer layout.
- An `apple-touch-icon` (180 px PNG) from the existing `icon.svg` artwork.

The manifest holds no secret. A Home Screen app on iOS 17.2+ gets a one-time copy of Safari's
cookies when it is added, so a guest who adds it after being approved stays signed in. (The guest
cookie already has a Max-Age.) The organizer signs in by an emailed link, which opens in Safari,
not in the Home Screen app, so the organizer's iPhone steps say to sign in in Safari first, then add
Rallvo to the Home Screen; and if the Home Screen app ever asks them to sign in, to remove it and add
it again after signing in in Safari.

### The "Notifications" card

Shown on the approved guest page (below the outing card) and on the organizer outing page (inside
the Group section, above Adults) while the outing has not ended. The card chooses one state from
what the browser supports and the server status:

1. **iPhone/iPad, not opened from the Home Screen** (no `PushManager`, iOS user agent, not
   standalone): "On iPhone, Rallvo notifications only work when you open Rallvo from your Home
   Screen." then numbered steps: "In Safari, tap the ⋯ or ≡ button beside the address bar. If you
   see the Share button, tap that instead." / "Tap Share, then Add to Home Screen, then Add." /
   "Open Rallvo from your Home Screen and turn on notifications there." Plus "I can't get Rallvo
   notifications". (Organizer version starts the steps with "Sign in here in Safari first.")
   Changed 2026-12-25 after the founder's iPhone test: newer Safari hides Share behind the ⋯ / ≡
   button, so "tap Share" alone was not findable.
2. **Browser can't do it** (no service worker or `PushManager`, not iOS): "This browser can't show
   Rallvo notifications. Try Chrome, Edge, Firefox or Safari on another device." Plus "I can't get
   Rallvo notifications".
3. **Blocked** (`Notification.permission === 'denied'`): "Notifications are blocked for Rallvo.
   Allow them in your browser or phone settings, then come back." Plus "I can't get Rallvo notifications".
4. **Not set up on this device**: "Turn on notifications, then send yourself a test." Button
   **Turn on notifications** (asks permission, subscribes, saves).
5. **Set up on this device, test not sent** (this browser's subscription endpoint equals the saved
   `endpoint`): button **Send a test notification**. If the saved endpoint belongs to another
   device: "Notifications are set up on another device." and **Set up this device instead**.
6. **Test sent, waiting for the answer**: "Did the test notification arrive?" Buttons **It
   arrived** and **It didn't arrive**. "It didn't arrive" shows tips (check Do Not Disturb or
   Focus, check notification settings, keep Rallvo installed) and **Send another test** and "I can't get
   Rallvo notifications".
7. **Ready**: "Test notification confirmed <relative time>. Notifications can still be delayed or
   missed, so keep checking the group during the outing." Link **Send another test**. If this
   browser's endpoint is not the saved one: "Confirmed on another device." and **Set up this device instead**.
8. **Unavailable**: "You said you can't get Rallvo notifications." **Try again** (back to
   the right set-up state; status stays unavailable until a new subscription is saved).
9. **Server not set up** (`publicKey` null): "Notifications aren't set up yet." (local only).

The card title is "Notifications". Errors use the existing notice style; 429 says "Too many tests.
Wait a few minutes and try again."

### The organizer's view of everyone

- Adults list: each approved adult and the organizer row get a badge **Ready**, **Not confirmed**
  or **Unavailable** (Ready uses the teal tint, the others neutral).
- One line above the list: "Notifications: 2 ready, 1 not confirmed, 1 unavailable."
- Under it, once: "Ready means a test arrived on that person's device. It doesn't mean every
  notification will."
- The co-organizer's manage view shows the same badges (same component).

## Tests

- Domain: endpoint allowlist (accepts the five families, rejects http, ports, look-alike hosts such
  as `fcm.googleapis.com.evil.test`, IP literals, long URLs), key length checks, status
  transitions.
- API integration: each route for organizer and guest; pending/declined/removed/left/expired and
  ended get the 2a errors; another person's cookie cannot touch a status; confirm before a test →
  409; a 410 from the provider deletes the subscription; remove/leave deletes the subscription; the
  rate limit; one subscription per person (partial indexes).
- Web unit: each card state from (support, permission, server status); the badges and the count.
- e2e (Chromium, `fake` provider, `PushManager.subscribe` stubbed in the page): guest turns on,
  sends a test, taps It arrived, organizer sees Ready; another guest marks unavailable; axe on the
  card states.
- Manual on real devices (founder, staging): an Android phone in Chrome and an iPhone from the Home
  Screen, with the screen locked, receive the test.

## Staging set-up (founder, before merging to staging)

- Generate a VAPID key pair locally (`npx web-push generate-vapid-keys`), put the private key in the
  new Secrets Manager secret `rallvo/staging/VAPID_PRIVATE_KEY`, and the public key and subject in
  the staging Terraform variables. Claude adds the Terraform; the founder runs plan/apply. This must happen before the branch merges
  to `staging`: the staging API requires the keys at start-up.

## Not in this phase

- Request and alert notifications, reminders (Phases 3 and 4).
- Notifying organizers of join requests.
- Subscription cleanup at the end of the outing (Phase 5).
- Privacy page text for push subscriptions (added to the backlog item from 2a).

## Decisions made without the founder

1. Statuses are per adult per outing, and one subscription per person per outing; a new device
   replaces the old one and resets to Not confirmed.
2. The organizer also sets up their own device and appears in the counts.
3. The co-organizer sees everyone's status (they manage the group); approved guests don't.
4. "Ready" needs an explicit tap on "It arrived"; tapping the notification itself only opens Rallvo.
5. "Unavailable" is only set by the person, never guessed from the browser, and is about the
   person ("I can't get Rallvo notifications"), not one device.
6. Readiness is allowed from approval until the outing ends, including before it starts.
7. Notification text: title "Rallvo", body "Test notification. Open Rallvo to confirm it arrived."
8. All card copy above, including the iPhone Home Screen steps and the "can still be delayed or
   missed" line.
9. `web-push` 4.x for sending; push-service host allowlist against server-side request forgery.
10. Test sends limited to 5 per person per 15 minutes; notification routes 30 per 15 minutes per IP.
11. No offline caching in the service worker.
12. Per-outing guest manifest so the Home Screen app opens that outing's page.
13. Subscriptions deleted on remove/leave now; end-of-outing cleanup waits for Phase 5.
14. Staging needs VAPID keys from the founder; local and e2e use the fake provider (default when
    `APP_ENV=local`) with a fixed dummy public key.
15. Readiness is only open while the 2a group setup is open (paid, pass valid, not ended).
16. The web saves a subscription only on a button tap, never on page load.
17. Organizer on iPhone: sign in in Safari, then add to the Home Screen; re-add if signed out there.
18. Test-send limit is per person and per API instance, in memory.
