import type { OutingResponse } from '@rallvo/shared';

type StateInput = Pick<OutingResponse, 'status' | 'isPaid' | 'underReview'>;

/** The pass exists: paid and the outing is scheduled, under way or over. */
export function isEntitled(outing: StateInput): boolean {
  return (
    outing.isPaid &&
    (outing.status === 'scheduled' ||
      outing.status === 'active' ||
      outing.status === 'expired' ||
      outing.status === 'completed')
  );
}

/**
 * A payment is held for checking and no pass exists. The API still reports `isPaid` here,
 * but nothing may say "paid": there is no pass.
 */
export function isHeldForReview(outing: StateInput): boolean {
  return outing.underReview && !isEntitled(outing);
}
