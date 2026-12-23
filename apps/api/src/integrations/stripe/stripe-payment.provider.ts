import { Injectable, Logger } from '@nestjs/common';
import Stripe from 'stripe';
import type {
  CheckoutSession,
  CheckoutSessionDetails,
  ExpireResult,
  PriceInfo,
  SessionLookup,
} from './dto/checkout-session.dto';
import type { CreateCheckoutInput } from './dto/create-checkout.dto';
import type { ProviderEvent } from './dto/provider-event.dto';
import { normalizeEvent } from './normalize-event';
import { toSessionDetails } from './session-details';
import type { PaymentProvider } from './payment-provider';
import { PaymentProviderError } from './payment-provider.errors';
import { CHECKOUT_PAYMENT_METHODS } from './stripe.constants';
import { verifySignature } from './verify-signature';

const TAX_BEHAVIORS = ['exclusive', 'inclusive', 'unspecified'];

/** Turns any failure into a PaymentProviderError that keeps no Stripe message or request data. */
const wrap = async <T>(operation: string, call: () => Promise<T>): Promise<T> => {
  try {
    return await call();
  } catch (err) {
    if (err instanceof PaymentProviderError) throw err;
    const e = err as Partial<Stripe.errors.StripeError> | null;
    throw new PaymentProviderError(
      operation,
      // rawType is Stripe's API value (e.g. 'idempotency_error'); `type` is the class name.
      e?.rawType ?? e?.type ?? null,
      e?.code ?? null,
      e?.statusCode ?? null,
    );
  }
};

@Injectable()
export class StripePaymentProvider implements PaymentProvider {
  private readonly logger = new Logger(StripePaymentProvider.name);

  constructor(
    /** Null when no secret key is configured: each call then fails with PaymentProviderError. */
    private readonly stripe: Stripe | null,
    /** Null when no webhook secret is configured: every webhook then fails verification. */
    private readonly webhookSecret: string | null,
  ) {}

  private client(operation: string): Stripe {
    if (!this.stripe) throw new PaymentProviderError(operation, 'unconfigured', null, null);
    return this.stripe;
  }

  getPrice(priceId: string): Promise<PriceInfo> {
    return wrap('getPrice', async () => {
      const p = await this.client('getPrice').prices.retrieve(priceId);
      return {
        unitAmount: p.unit_amount ?? 0,
        currency: p.currency,
        type: p.type === 'recurring' ? 'recurring' : 'one_time',
        active: p.active,
        livemode: p.livemode,
        taxBehavior: TAX_BEHAVIORS.includes(p.tax_behavior as never)
          ? (p.tax_behavior as PriceInfo['taxBehavior'])
          : null,
      };
    });
  }

  createCheckout(input: CreateCheckoutInput): Promise<CheckoutSession> {
    return wrap('createCheckout', async () => {
      const session = await this.client('createCheckout').checkout.sessions.create(
        {
          mode: 'payment',
          allowed_payment_method_types: CHECKOUT_PAYMENT_METHODS,
          line_items: [{ price: input.priceId, quantity: 1 }],
          client_reference_id: input.paymentId,
          metadata: {
            paymentId: input.paymentId,
            outingId: input.outingId,
            appEnv: input.appEnv,
          },
          payment_intent_data: {
            metadata: { appEnv: input.appEnv, paymentId: input.paymentId },
          },
          success_url: input.successUrl,
          cancel_url: input.cancelUrl,
          expires_at: Math.floor(input.expiresAt.getTime() / 1000),
          ...(input.automaticTax ? { automatic_tax: { enabled: true } } : {}),
        },
        { idempotencyKey: input.idempotencyKey },
      );
      if (!session.url) throw new PaymentProviderError('createCheckout', null, null, null);
      return { sessionId: session.id, url: session.url };
    });
  }

  async expireCheckout(sessionId: string): Promise<ExpireResult> {
    try {
      await this.client('expireCheckout').checkout.sessions.expire(sessionId);
      return 'expired';
    } catch (err) {
      // Stripe rejects expiring a session that is not open with an invalid-request error. Decide
      // from the session's own status, never from the error message text.
      if (err instanceof Stripe.errors.StripeInvalidRequestError) {
        const session = await wrap('expireCheckout', () =>
          this.client('expireCheckout').checkout.sessions.retrieve(sessionId),
        );
        if (session.status === 'complete') return 'already_complete';
        if (session.status === 'expired') return 'expired';
      }
      return wrap('expireCheckout', () => Promise.reject(err));
    }
  }

  async verifyWebhook(rawBody: Buffer, signature: string): Promise<ProviderEvent> {
    const event = verifySignature(rawBody, signature, this.webhookSecret ?? '');
    this.logger.log(`webhook verified id=${event.id} type=${event.type}`);
    return normalizeEvent(event, (paymentIntentId) =>
      wrap('retrievePaymentIntent', async () => {
        const pi =
          await this.client('retrievePaymentIntent').paymentIntents.retrieve(paymentIntentId);
        return {
          appEnv: pi.metadata?.appEnv ?? null,
          paymentId: pi.metadata?.paymentId ?? null,
        };
      }),
    );
  }

  findSessionByPaymentIntent(paymentIntentId: string): Promise<SessionLookup | null> {
    return wrap('findSessionByPaymentIntent', async () => {
      const list = await this.client('findSessionByPaymentIntent').checkout.sessions.list({
        payment_intent: paymentIntentId,
        limit: 1,
      });
      const s = list.data[0];
      if (!s) return null;
      return {
        sessionId: s.id,
        clientReferenceId: s.client_reference_id ?? null,
        appEnv: s.metadata?.appEnv ?? null,
      };
    });
  }

  getChargeCapturedAt(paymentIntentId: string): Promise<Date | null> {
    return wrap('getChargeCapturedAt', async () => {
      const pi = await this.client('getChargeCapturedAt').paymentIntents.retrieve(paymentIntentId, {
        expand: ['latest_charge'],
      });
      const charge = pi.latest_charge;
      if (charge === null || typeof charge === 'string') return null;
      // Stripe has no captured_at; creation time stands in, but only for a captured, successful charge.
      if (!charge.captured || charge.status !== 'succeeded') return null;
      return new Date(charge.created * 1000);
    });
  }

  retrieveCheckout(sessionId: string): Promise<CheckoutSessionDetails> {
    return wrap('retrieveCheckout', async () =>
      toSessionDetails(await this.client('retrieveCheckout').checkout.sessions.retrieve(sessionId)),
    );
  }
}
