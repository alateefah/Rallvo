import type { OutingResponse } from '@rallvo/shared';

type StateInput = Pick<OutingResponse, 'status' | 'hasEntitlement' | 'underReview'>;

/**
 * The pass exists: an Entitlement row is there (it stays after a refund) and the outing is
 * scheduled, under way or over. Use `isPaid` only for payment-history wording.
 */
export function isEntitled(outing: StateInput): boolean {
  return (
    outing.hasEntitlement &&
    (outing.status === 'scheduled' ||
      outing.status === 'active' ||
      outing.status === 'expired' ||
      outing.status === 'completed')
  );
}

/**
 * A payment is held for checking and no pass exists. The API may still report `isPaid` here,
 * but nothing may say "paid": there is no pass.
 */
export function isHeldForReview(outing: StateInput): boolean {
  return outing.underReview && !isEntitled(outing);
}
