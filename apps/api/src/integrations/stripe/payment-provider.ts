import type {
  CheckoutSession,
  CheckoutSessionDetails,
  ExpireResult,
  PriceInfo,
  SessionLookup,
} from './dto/checkout-session.dto';
import type { CreateCheckoutInput } from './dto/create-checkout.dto';
import type { ProviderEvent } from './dto/provider-event.dto';

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

export interface PaymentProvider {
  getPrice(priceId: string): Promise<PriceInfo>;
  createCheckout(input: CreateCheckoutInput): Promise<CheckoutSession>;
  expireCheckout(sessionId: string): Promise<ExpireResult>;
  /**
   * Verifies the signature first (throws InvalidSignatureError, before any network call), then
   * normalises the event. It can also throw PaymentProviderError after a valid signature, when a
   * PaymentIntent lookup fails: the caller should answer 500 so Stripe retries, not 400.
   */
  verifyWebhook(rawBody: Buffer, signature: string): Promise<ProviderEvent>;
  findSessionByPaymentIntent(paymentIntentId: string): Promise<SessionLookup | null>;
  getChargeCapturedAt(paymentIntentId: string): Promise<Date | null>;
  /** Same field set as a `checkout.session.completed` event, so a complete session can be reconciled. */
  retrieveCheckout(sessionId: string): Promise<CheckoutSessionDetails>;
}

export { InvalidSignatureError, PaymentProviderError } from './payment-provider.errors';
