import type { Payment } from '@rallvo/database';

/** The outcome of checkout transaction 1: a new attempt, or an open one to reuse. */
export interface BegunCheckout {
  payment: Payment;
  reused: boolean;
}
