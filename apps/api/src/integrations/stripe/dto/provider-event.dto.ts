/** Normalised webhook events: the payments service never sees raw Stripe objects. */
import type { CheckoutSessionDetails } from './checkout-session.dto';

export interface CheckoutCompleted extends CheckoutSessionDetails {
  kind: 'checkout_completed';
}

export interface CheckoutExpired {
  kind: 'checkout_expired';
  sessionId: string;
  clientReferenceId: string | null;
  appEnv: string | null;
}

/** Carries the same fields as CheckoutCompleted, so the amount check can run on either. */
export interface AsyncResult extends CheckoutSessionDetails {
  kind: 'async_payment_succeeded' | 'async_payment_failed';
}

/** Fields shared by every event that is attributed through its PaymentIntent. */
export interface PaymentIntentAttribution {
  paymentIntentId: string | null;
  /** From the PaymentIntent's metadata (read from the event, or retrieved when absent). */
  appEnv: string | null;
  paymentId: string | null;
}

export interface RefundUpdated extends PaymentIntentAttribution {
  kind: 'refund_updated';
  refundId: string;
  status: string | null;
  amount: number;
  currency: string;
}

export interface ChargeRefundEntry {
  refundId: string;
  status: string | null;
  amount: number;
  createdAt: Date;
}

/**
 * Backstop for `charge.refunded`.
 * - `amountRefunded` includes refunds that have not succeeded. Never use it for the refunded total:
 *   count only `succeeded` entries of `refunds`.
 * - `refunds` is the charge's embedded refund list. Stripe usually leaves it out of event payloads;
 *   then it is `null` and this event is a trigger only (rely on `refund.*` events for amounts).
 */
export interface ChargeRefunded extends PaymentIntentAttribution {
  kind: 'charge_refunded';
  chargeId: string;
  amountRefunded: number;
  amountCaptured: number;
  currency: string;
  refunds: ChargeRefundEntry[] | null;
}

/**
 * Stripe's dispute statuses; `unknown` stands for a value this SDK version does not list.
 * Task 8 maps: `won` -> won, `lost` -> lost; `warning_closed` and `prevented` end without a
 * chargeback loss; every other value is still open. `unknown` should be logged and left open.
 */
export type DisputeStatus =
  | 'warning_needs_response'
  | 'warning_under_review'
  | 'warning_closed'
  | 'needs_response'
  | 'under_review'
  | 'appeal_needs_response'
  | 'appeal_under_review'
  | 'won'
  | 'lost'
  | 'prevented'
  | 'unknown';

export interface DisputeCreated extends PaymentIntentAttribution {
  kind: 'dispute_created';
  disputeId: string;
  status: DisputeStatus;
  amount: number;
  currency: string;
}

export interface DisputeClosed extends PaymentIntentAttribution {
  kind: 'dispute_closed';
  disputeId: string;
  status: DisputeStatus;
  amount: number;
  currency: string;
}

export interface OtherEvent {
  kind: 'other';
}

export type ProviderEventData =
  | CheckoutCompleted
  | CheckoutExpired
  | AsyncResult
  | RefundUpdated
  | ChargeRefunded
  | DisputeCreated
  | DisputeClosed
  | OtherEvent;

export interface ProviderEvent {
  id: string;
  type: string;
  livemode: boolean;
  data: ProviderEventData;
}

/** Looks up the PaymentIntent's `metadata.appEnv` and `metadata.paymentId`. */
export type PaymentIntentMetadataLookup = (
  paymentIntentId: string,
) => Promise<{ appEnv: string | null; paymentId: string | null }>;
