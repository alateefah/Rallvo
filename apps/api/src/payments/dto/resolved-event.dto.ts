import type { Payment } from '@rallvo/database';

/** Who an event belongs to, found before any transaction (it may call Stripe). */
export interface ResolvedPayment {
  payment: Payment | null;
  /** `metadata.appEnv` from the session or PaymentIntent; null when there is no Rallvo metadata. */
  appEnv: string | null;
}
