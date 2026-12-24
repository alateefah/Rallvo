import type Stripe from 'stripe';
import type { CreateCheckoutInput } from './create-checkout.dto';

/** A signed webhook delivery, as the fake provider's `event()` builds it. */
export interface SignedEvent {
  rawBody: Buffer;
  signature: string;
}

export interface FakeEventOptions {
  id?: string;
  livemode?: boolean;
}

/** Webhook payloads are never expanded, so a PaymentIntent is only ever an id. */
type Unexpanded<T extends { payment_intent: unknown }> = Partial<Omit<T, 'payment_intent'>> & {
  payment_intent?: string | null;
};

type SessionObject = Partial<Stripe.Checkout.Session>;

/** The object each fake event type carries, so tests cannot emit shapes Stripe never sends. */
export interface FakeEventObjects {
  'checkout.session.completed': SessionObject;
  'checkout.session.expired': SessionObject;
  'checkout.session.async_payment_succeeded': SessionObject;
  'checkout.session.async_payment_failed': SessionObject;
  'refund.created': Unexpanded<Stripe.Refund>;
  'refund.updated': Unexpanded<Stripe.Refund>;
  'charge.refunded': Unexpanded<Stripe.Charge>;
  'charge.dispute.created': Unexpanded<Stripe.Dispute>;
  'charge.dispute.closed': Unexpanded<Stripe.Dispute>;
  'customer.created': { id?: string };
}

/** The recorded calls, keyed by method name. */
export interface FakeCalls {
  getPrice: string[];
  createCheckout: CreateCheckoutInput[];
  expireCheckout: string[];
  retrieveCheckout: string[];
  findSessionByPaymentIntent: string[];
  getChargeCapturedAt: string[];
  retrievePaymentIntent: string[];
}
