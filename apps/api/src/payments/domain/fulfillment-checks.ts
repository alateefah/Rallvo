export type ReviewReason =
  | 'wrong_owner'
  | 'duplicate_payment'
  | 'schedule_changed'
  | 'outing_canceled'
  /** No longer produced (pay until the end, 2026-12-25); kept for rows stored before then. */
  | 'paid_after_start'
  | 'outing_ended'
  | 'amount_mismatch'
  | 'dispute';

export interface FulfillmentContext {
  payment: {
    id: string;
    outingId: string;
    purchaserId: string;
    amountMinor: number;
    currency: string;
    scheduleStartsAt: Date;
    scheduleEndsAt: Date;
    providerCheckoutSessionId: string | null;
  };
  outing: {
    id: string;
    organizerId: string;
    status: string;
    startsAt: Date;
    endsAt: Date;
    hasEntitlement: boolean;
  };
  /** From the checkout session; the subtotal is before tax. */
  session: {
    amountSubtotal: number | null;
    currency: string | null;
    sessionId: string;
    /** `metadata.paymentId` and `client_reference_id` of the session. */
    paymentId: string | null;
    clientReferenceId: string | null;
  };
  /** When the charge was captured, or null when Stripe could not say. */
  capturedAt: Date | null;
  now: Date;
}

/**
 * Why a paid Payment must not grant access, or null when it may. Only call it for events already
 * classified as ours. `null` means "grant" and nothing else. Checks run in order, the first failure wins.
 */
export function fulfillmentProblem(ctx: FulfillmentContext): ReviewReason | null {
  const { payment, outing, session } = ctx;
  // The Payment must belong to this outing and purchaser, and the session must be the Payment's own.
  const sessionNamesAnother =
    (session.paymentId !== null && session.paymentId !== payment.id) ||
    (session.clientReferenceId !== null && session.clientReferenceId !== payment.id) ||
    (payment.providerCheckoutSessionId !== null &&
      session.sessionId !== payment.providerCheckoutSessionId);
  if (
    payment.outingId !== outing.id ||
    payment.purchaserId !== outing.organizerId ||
    sessionNamesAnother
  ) {
    return 'wrong_owner';
  }
  if (outing.status === 'canceled') return 'outing_canceled';
  if (outing.hasEntitlement) return 'duplicate_payment';
  if (
    outing.startsAt.getTime() !== payment.scheduleStartsAt.getTime() ||
    outing.endsAt.getTime() !== payment.scheduleEndsAt.getTime()
  ) {
    return 'schedule_changed';
  }
  if (
    session.amountSubtotal !== payment.amountMinor ||
    session.currency?.toLowerCase() !== payment.currency.toLowerCase()
  ) {
    return 'amount_mismatch';
  }
  // The charge's own capture time decides, never the session's creation time. If Stripe cannot say,
  // "now" is the safe stand-in: a capture can never be later than the moment we are looking.
  const captured = ctx.capturedAt ?? ctx.now;
  // Paying mid-outing is fine; only a capture at or after the end is held for review.
  if (captured.getTime() >= outing.endsAt.getTime()) return 'outing_ended';
  return null;
}
