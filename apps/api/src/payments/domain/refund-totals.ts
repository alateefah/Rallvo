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
