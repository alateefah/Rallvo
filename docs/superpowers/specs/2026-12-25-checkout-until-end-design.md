# Checkout until the outing ends (short design)

Date: 2026-12-25. Small change; amends `2026-12-22-phase-1-organizer-outing-payment.md` §3 (payment
cutoff, checkout, fulfillment).

## Intent

The founder wants organizers able to pay whenever the outing has not ended. The 35-minute rule
blocked testing on staging and last-minute organizers, and it existed only so a 31-minute Stripe link
could never be paid after the start. The founder does not mind a payment landing mid-outing.

## Decisions (founder, 2026-12-25)

1. **Creating an outing:** unchanged. The start must be at least 5 minutes in the future.
2. **Paying:** a draft can be paid until the outing **ends**. There is no check against the start time,
   and no buffer before the end.
3. **The Stripe payment link lasts 24 hours** (Stripe's maximum and default), not 31 minutes.
4. **No copy about how long the link lasts.** If it expires, Pay makes a new one.
5. While a link is open the outing stays locked (unchanged rule). Cancel checkout unlocks it.
6. A payment captured after the outing ended goes to review, and the founder refunds it by hand.

## The change

API (`apps/api`):

- **Checkout:** instead of `start_too_soon` when the start is under 35 minutes away, refuse with a new
  **400 `outing_ended`** when `endsAt <= now`: "This outing has ended, so it can't be paid for." The
  check runs before an open session is reused, so an ended outing never hands out its old link.
  `MIN_LEAD_CHECKOUT_MIN` is removed. `start_too_soon` stays for outing creation (5 minutes).
- **Link length:** a new session expires at the outing's end or after 24 hours less 5 minutes,
  whichever comes first, and never sooner than 31 minutes (Stripe's 30-minute minimum plus latency).
  So a link can't be paid after the outing ends unless it was opened in its last half hour. The
  5-minute margin keeps `expires_at` inside Stripe's 24-hour limit (founder approved, review fix).
- **Fulfillment:** `paid_after_start` is no longer produced. A payment captured mid-outing is granted
  normally; the entitlement keeps the outing's own start and end. `outing_ended` now compares the
  **capture time** (not "now") with the end, so a payment captured before the end but processed late
  is still granted. `paid_after_start` stays in the `ReviewReason` type for existing rows.

- **Longer links, review fixes (founder approved):** a 24-hour link stretched three rare "stuck"
  cases that used to clear in 31 minutes, so:
  - an open session is reused by **retrieving it** from Stripe, not by replaying `createCheckout`, so a
    config change after the link was made (for example automatic tax) can't break it;
  - if the retrieved session is already **expired**, it is closed and a fresh one is created at once;
    if it is **complete**, it is settled like the sweep does (already paid, or the review hold);
  - **Cancel checkout** also clears an attempt that never got a session id, once it is older than the
    sweep's 5-minute grace (a create may still be in flight before then);
  - the sweep stops replaying a sessionless attempt after **31 minutes** and closes it, instead of
    retrying until the link's own expiry.

Web (`apps/web`):

- **Pay card:** the "start time has passed" notice becomes an **ended** notice, shown when
  `endsAt <= now`: "This outing has ended. Edit the dates to pay." with the same Edit dates link. Before
  the end, the Pay button shows as usual, including after the start.
- **Checkout error:** `outing_ended` maps to "This outing has ended. Edit the dates to pay." The
  `start_too_soon` checkout mapping goes; the create/edit mapping (5 minutes) stays.
- **Badge and list (review fix):** the unpaid badge "Start time passed" becomes **"Ended"**, shown only
  once the end has passed; before that an unpaid outing is "Not paid". The My outings line "Not paid.
  Edit the dates to pay." likewise shows only after the end.
- **Open checkout after the end (review fix):** the card shows "This outing has ended. Cancel checkout,
  then edit the dates to pay." with Cancel checkout only, no Continue to payment.
- "Coordination opens at the start time." shows only while the start is ahead.

Docs: the phase-1 spec's 35-minute lines are amended to point here.

## Approaches considered

- **Pay until the end, 24-hour link (chosen).** Simplest rule; the only risk is a rare payment after
  the end, handled by review and a refund.
- **Pay until 2 hours before the end.** It guarantees use after paying, but for a short outing it is
  close to today's rule. The founder declined it.
- **Keep 35 minutes before the start.** The founder declined it as unnecessary.

## Tests

- API unit: fulfillment grants a capture after the start; `outing_ended` uses the capture time.
- API e2e: checkout after the start and before the end gives 200; after the end gives 400
  `outing_ended`, also when a pending session exists; the session's `expires_at` is about 24 hours out.
- Web: the Pay button shows after the start; the ended notice shows after the end; `outing_ended`
  copy.

## Left to the builder

Exact test names; wording of code comments.
