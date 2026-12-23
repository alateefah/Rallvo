export interface PaymentFlagInput {
  status: 'pending' | 'paid' | 'failed' | 'expired' | 'partially_refunded' | 'refunded';
  checkoutExpiresAt: Date | null;
  reviewReason: string | null;
  reviewResolvedAt: Date | null;
}

/** A pending payment whose checkout session has not expired. */
export function hasOpenCheckout(payments: PaymentFlagInput[], now: Date): boolean {
  return payments.some(
    (p) =>
      p.status === 'pending' &&
      (p.checkoutExpiresAt === null || p.checkoutExpiresAt.getTime() > now.getTime()),
  );
}

export function isPaid(payments: PaymentFlagInput[]): boolean {
  return payments.some((p) => p.status === 'paid' || p.status === 'partially_refunded');
}

/** A payment flagged for manual review that nobody has resolved yet. */
export function underReview(payments: PaymentFlagInput[]): boolean {
  return payments.some((p) => p.reviewReason !== null && p.reviewResolvedAt === null);
}
