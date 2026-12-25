import { Injectable } from '@nestjs/common';
import Stripe from 'stripe';
import type {
  CheckoutSession,
  CheckoutSessionDetails,
  ExpireResult,
  PriceInfo,
  SessionLookup,
} from './dto/checkout-session.dto';
import type { CreateCheckoutInput } from './dto/create-checkout.dto';
import type { FakeProviderOptions } from './dto/fake-provider-options.dto';
import type {
  FakeCalls,
  FakeEventObjects,
  FakeEventOptions,
  SignedEvent,
} from './dto/fake-event.dto';
import type { PaymentIntentMetadataLookup, ProviderEvent } from './dto/provider-event.dto';
import { normalizeEvent } from './normalize-event';
import type { PaymentProvider } from './payment-provider';
import { PaymentProviderError } from './payment-provider.errors';
import { verifySignature } from './verify-signature';

/** A throwaway secret for signing fake events. It is not a credential. */
export const FAKE_WEBHOOK_SECRET = 'whsec_fake_test_secret';

/**
 * In-memory provider for tests and local runs. It records calls, returns configurable values, and
 * signs events for real, so webhook tests exercise the same signature check as production.
 */
@Injectable()
export class FakePaymentProvider implements PaymentProvider {
  price: PriceInfo = {
    unitAmount: 1499,
    currency: 'cad',
    type: 'one_time',
    active: true,
    livemode: false,
    taxBehavior: 'exclusive',
  };
  expireResult: ExpireResult = 'expired';
  retrieveResult: CheckoutSessionDetails = {
    sessionId: 'cs_test_fake_1',
    status: 'open',
    paymentStatus: 'unpaid',
    clientReferenceId: null,
    appEnv: null,
    paymentId: null,
    paymentIntentId: null,
    amountSubtotal: 1499,
    amountTotal: 1499,
    currency: 'cad',
    livemode: false,
    url: null,
  };
  /** Per PaymentIntent; an id with no entry returns null. */
  readonly chargeCapturedAt = new Map<string, Date | null>();
  createCheckoutError: PaymentProviderError | null = null;
  readonly sessionByPaymentIntent = new Map<string, SessionLookup>();
  /** An id with no entry throws PaymentProviderError, like Stripe's resource_missing. */
  readonly paymentIntentMetadata = new Map<
    string,
    Awaited<ReturnType<PaymentIntentMetadataLookup>>
  >();

  private readonly recorded: FakeCalls = {
    getPrice: [],
    createCheckout: [],
    expireCheckout: [],
    retrieveCheckout: [],
    findSessionByPaymentIntent: [],
    getChargeCapturedAt: [],
    retrievePaymentIntent: [],
  };
  private readonly sessionsByKey = new Map<string, { params: string; session: CheckoutSession }>();
  private readonly urlBySession = new Map<string, string>();
  private sessionCount = 0;
  private eventCount = 0;

  constructor(private readonly options: FakeProviderOptions = {}) {}

  calls<K extends keyof FakeCalls>(method: K): FakeCalls[K] {
    return this.recorded[method];
  }

  /** Builds a signed delivery of a Stripe event of `type` whose object is `data`. */
  event<T extends keyof FakeEventObjects>(
    type: T,
    data: FakeEventObjects[T],
    options: FakeEventOptions = {},
  ): SignedEvent {
    const payload = JSON.stringify({
      id: options.id ?? `evt_fake_${++this.eventCount}`,
      object: 'event',
      type,
      livemode: options.livemode ?? false,
      created: Math.floor(Date.now() / 1000),
      data: { object: data },
    });
    return {
      rawBody: Buffer.from(payload),
      signature: Stripe.webhooks.generateTestHeaderString({
        payload,
        secret: FAKE_WEBHOOK_SECRET,
      }),
    };
  }

  async getPrice(priceId: string): Promise<PriceInfo> {
    this.recorded.getPrice.push(priceId);
    return this.price;
  }

  async createCheckout(input: CreateCheckoutInput): Promise<CheckoutSession> {
    this.recorded.createCheckout.push(input);
    if (this.createCheckoutError) throw this.createCheckoutError;
    // Stripe replays the first response for a repeated idempotency key.
    const params = JSON.stringify(input);
    const replay = this.sessionsByKey.get(input.idempotencyKey);
    if (replay) {
      // ...and refuses a repeated key whose parameters changed.
      if (replay.params !== params) {
        throw new PaymentProviderError('createCheckout', 'idempotency_error', null, 400);
      }
      return replay.session;
    }
    const sessionId = `${this.options.sessionPrefix ?? 'cs_test_fake_'}${++this.sessionCount}`;
    const url =
      this.options.checkoutUrl?.(sessionId) ?? `https://checkout.stripe.test/c/pay/${sessionId}`;
    const session = { sessionId, url };
    this.urlBySession.set(sessionId, url);
    this.sessionsByKey.set(input.idempotencyKey, { params, session });
    return session;
  }

  async expireCheckout(sessionId: string): Promise<ExpireResult> {
    this.recorded.expireCheckout.push(sessionId);
    return this.expireResult;
  }

  async retrieveCheckout(sessionId: string): Promise<CheckoutSessionDetails> {
    this.recorded.retrieveCheckout.push(sessionId);
    // Like Stripe, an open session comes back with the url it was created with.
    const url = this.urlBySession.get(sessionId);
    return url === undefined ? this.retrieveResult : { ...this.retrieveResult, url };
  }

  async verifyWebhook(rawBody: Buffer, signature: string): Promise<ProviderEvent> {
    const event = verifySignature(rawBody, signature, FAKE_WEBHOOK_SECRET);
    return normalizeEvent(event, async (paymentIntentId) => {
      this.recorded.retrievePaymentIntent.push(paymentIntentId);
      const found = this.paymentIntentMetadata.get(paymentIntentId);
      if (!found)
        throw new PaymentProviderError(
          'retrievePaymentIntent',
          'invalid_request_error',
          'resource_missing',
          404,
        );
      return found;
    });
  }

  async findSessionByPaymentIntent(paymentIntentId: string): Promise<SessionLookup | null> {
    this.recorded.findSessionByPaymentIntent.push(paymentIntentId);
    return this.sessionByPaymentIntent.get(paymentIntentId) ?? null;
  }

  async getChargeCapturedAt(paymentIntentId: string): Promise<Date | null> {
    this.recorded.getChargeCapturedAt.push(paymentIntentId);
    return this.chargeCapturedAt.get(paymentIntentId) ?? null;
  }
}
