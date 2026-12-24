import { underReview, type PaymentFlagInput } from '../../outings/domain/payment-flags';

/**
 * Whether a `payment_pending` outing may go back to `draft` now that an attempt has ended. It stays
 * held while it has an entitlement, another open attempt, or a payment still under review.
 */
export function shouldReleaseOuting(
  outing: { status: string; hasEntitlement: boolean },
  payments: Array<Pick<PaymentFlagInput, 'status' | 'reviewReason' | 'reviewResolvedAt'>>,
): boolean {
  if (outing.status !== 'payment_pending' || outing.hasEntitlement) return false;
  if (payments.some((p) => p.status === 'pending')) return false;
  return !underReview(payments.map((p) => ({ ...p, checkoutExpiresAt: null })));
}
