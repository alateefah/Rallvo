const MINUTE_MS = 60_000;

/**
 * The longest a checkout session lives: 24 hours less 5 minutes. Stripe refuses an expires_at more
 * than 24 hours after it creates the session, so the margin absorbs clock skew and latency.
 *
 * Do not raise this above 24 hours. An open session is reused by retrieving it, not by replaying
 * createCheckout. Only the sweep's recovery of a sessionless attempt replays under the same
 * idempotency key, and it stops at checkoutExpiresAt (under this TTL), so it stays inside Stripe's
 * roughly 24 hour key retention.
 */
export const CHECKOUT_TTL_MS = 24 * 60 * MINUTE_MS - 5 * MINUTE_MS;

/** Stripe's minimum of 30 minutes, plus 1 minute for latency between our clock and Stripe's. */
export const CHECKOUT_MIN_TTL_MS = 31 * MINUTE_MS;

/**
 * When a new checkout session expires: at the outing's end, so a link can't be paid after the outing
 * is over, but never sooner than Stripe allows and never later than CHECKOUT_TTL_MS.
 */
export function checkoutExpiry(now: Date, endsAt: Date): Date {
  const t = now.getTime();
  const at = Math.min(t + CHECKOUT_TTL_MS, Math.max(endsAt.getTime(), t + CHECKOUT_MIN_TTL_MS));
  return new Date(at);
}
