export interface RefundAmount {
  status: string;
  amountMinor: number;
}

/** Only `succeeded` refunds count: pending, failed and canceled ones are not money returned. */
export function succeededRefundTotal(refunds: readonly RefundAmount[]): number {
  return refunds.reduce((sum, r) => (r.status === 'succeeded' ? sum + r.amountMinor : sum), 0);
}

/** The refund status the totals imply, or null when nothing has been refunded (or the charge is unknown). */
export function refundStatusFor(
  chargedMinor: number | null,
  refundedMinor: number,
): 'partially_refunded' | 'refunded' | null {
  if (chargedMinor === null || chargedMinor <= 0 || refundedMinor <= 0) return null;
  return refundedMinor >= chargedMinor ? 'refunded' : 'partially_refunded';
}

const FINAL_REFUND_STATUSES: ReadonlySet<string> = new Set(['succeeded', 'failed', 'canceled']);

/**
 * Stripe does not order refund events, so a late `pending` must not undo a refund that already
 * succeeded. A final status never moves back to a non-final one; final to final is allowed
 * (a succeeded refund can still fail).
 */
export function nextRefundStatus(stored: string | null, incoming: string): string {
  if (
    stored !== null &&
    FINAL_REFUND_STATUSES.has(stored) &&
    !FINAL_REFUND_STATUSES.has(incoming)
  ) {
    return stored;
  }
  return incoming;
}
