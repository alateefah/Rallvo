export type PaymentState =
  'pending' | 'paid' | 'failed' | 'expired' | 'partially_refunded' | 'refunded';

/**
 * Stripe does not guarantee event order, so a Payment's status only moves forward along this table.
 * `failed` and `expired` can still become `paid` (a payment that lands just after the attempt closed).
 */
const ALLOWED: Record<PaymentState, readonly PaymentState[]> = {
  pending: ['paid', 'failed', 'expired'],
  failed: ['paid'],
  expired: ['paid'],
  paid: ['partially_refunded', 'refunded'],
  partially_refunded: ['refunded'],
  refunded: [],
};

export function canTransition(from: PaymentState, to: PaymentState): boolean {
  return ALLOWED[from].includes(to);
}

/**
 * A payment that was fully refunded before its `completed` event arrived settles as paid and
 * refunded in one step. That is two rows of the table composed (`pending|failed|expired -> paid`,
 * then `paid -> refunded`), not a shortcut around it.
 */
export function canSettleAsRefunded(from: PaymentState): boolean {
  return canTransition(from, 'paid') && canTransition('paid', 'refunded');
}
