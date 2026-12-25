export interface CheckoutSession {
  sessionId: string;
  url: string;
}

export interface PriceInfo {
  unitAmount: number;
  currency: string;
  type: 'one_time' | 'recurring';
  active: boolean;
  livemode: boolean;
  /** Stripe's `tax_behavior`; null when absent or not recognised. */
  taxBehavior: 'exclusive' | 'inclusive' | 'unspecified' | null;
}

export interface SessionLookup {
  sessionId: string;
  clientReferenceId: string | null;
  appEnv: string | null;
}

/**
 * Everything needed to process a Checkout Session as if `checkout.session.completed` had arrived.
 * Shared by the completed and async webhook events and by `retrieveCheckout`.
 */
export interface CheckoutSessionDetails {
  sessionId: string;
  status: 'open' | 'complete' | 'expired';
  /** An unrecognised Stripe value maps to `unpaid`, so it can never grant by accident. */
  paymentStatus: 'paid' | 'unpaid' | 'no_payment_required';
  clientReferenceId: string | null;
  appEnv: string | null;
  paymentId: string | null;
  paymentIntentId: string | null;
  /** Before tax; the amount check uses this, not the total. */
  amountSubtotal: number | null;
  amountTotal: number | null;
  currency: string | null;
  livemode: boolean;
  /** The hosted payment page. Stripe drops it once the session is no longer open. */
  url: string | null;
}

export type ExpireResult = 'expired' | 'already_complete';
