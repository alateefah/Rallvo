import type { DisputeStatus as ProviderDisputeStatus } from '../../integrations/stripe/dto/provider-event.dto';

/**
 * Stripe's dispute status as our `none | open | won | lost`. `warning_closed` and `prevented` end
 * without a chargeback loss. Everything else, including a status this SDK does not know, stays open.
 */
export function toDisputeStatus(status: ProviderDisputeStatus): 'open' | 'won' | 'lost' {
  if (status === 'lost') return 'lost';
  if (status === 'won' || status === 'warning_closed' || status === 'prevented') return 'won';
  return 'open';
}

type StoredDisputeStatus = 'none' | 'open' | 'won' | 'lost';

/** Dispute status only moves forward: a closed dispute never reopens. */
export function isClosedDispute(stored: StoredDisputeStatus): boolean {
  return stored === 'won' || stored === 'lost';
}

/**
 * A dispute opens a review hold only on money still held: a refunded, failed or expired payment
 * has nothing left to review, and no refund would ever clear the flag. An unresolved hold
 * already on the payment stays as it is.
 */
export function shouldFlagDispute(payment: {
  status: string;
  reviewReason: string | null;
  reviewResolvedAt: Date | null;
}): boolean {
  const heldMoney = payment.status === 'paid' || payment.status === 'partially_refunded';
  const unresolvedHold = payment.reviewReason !== null && payment.reviewResolvedAt === null;
  return heldMoney && !unresolvedHold;
}
