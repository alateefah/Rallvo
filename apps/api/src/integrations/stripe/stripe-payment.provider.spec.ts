import Stripe from 'stripe';
import { InvalidSignatureError, PaymentProviderError } from './payment-provider.errors';
import { isDefiniteFailure } from '../../payments/domain/provider-failure';
import { StripePaymentProvider } from './stripe-payment.provider';

const session = {
  id: 'cs_1',
  status: 'complete',
  payment_status: 'paid',
  client_reference_id: 'pay_1',
  metadata: { appEnv: 'staging', paymentId: 'pay_1' },
  payment_intent: 'pi_1',
  amount_subtotal: 1499,
  amount_total: 1694,
  currency: 'cad',
  livemode: false,
  url: 'https://checkout.stripe.test/c/pay/cs_1',
};
const details = {
  sessionId: 'cs_1',
  status: 'complete',
  paymentStatus: 'paid',
  clientReferenceId: 'pay_1',
  appEnv: 'staging',
  paymentId: 'pay_1',
  paymentIntentId: 'pi_1',
  amountSubtotal: 1499,
  amountTotal: 1694,
  currency: 'cad',
  livemode: false,
  url: 'https://checkout.stripe.test/c/pay/cs_1',
};

const SECRET = 'whsec_test_secret';
const signer = new Stripe('sk_test_unused');

const sign = (event: object, secret = SECRET) => {
  const rawBody = Buffer.from(JSON.stringify(event));
  const signature = signer.webhooks.generateTestHeaderString({
    payload: rawBody.toString(),
    secret,
  });
  return { rawBody, signature };
};

const evt = (type: string, object: object) => ({
  id: 'evt_1',
  object: 'event',
  type,
  livemode: false,
  data: { object },
});

const build = (
  secrets: { key: boolean; webhook: string | null } = { key: true, webhook: SECRET },
) => {
  const client = {
    prices: { retrieve: jest.fn() },
    checkout: {
      sessions: {
        create: jest.fn(),
        expire: jest.fn(),
        list: jest.fn(),
        retrieve: jest.fn(),
      },
    },
    paymentIntents: { retrieve: jest.fn() },
  };
  const provider = new StripePaymentProvider(
    secrets.key ? (client as unknown as Stripe) : null,
    secrets.webhook,
  );
  return { client, provider };
};

const invalidRequest = () =>
  new Stripe.errors.StripeInvalidRequestError({
    type: 'invalid_request_error',
    message: 'secret request detail',
    statusCode: 400,
  });

describe('StripePaymentProvider', () => {
  describe('getPrice', () => {
    it('maps the Stripe price', async () => {
      const { client, provider } = build();
      client.prices.retrieve.mockResolvedValue({
        unit_amount: 1499,
        currency: 'cad',
        type: 'one_time',
        active: true,
        livemode: false,
        tax_behavior: 'exclusive',
      });
      await expect(provider.getPrice('price_1')).resolves.toEqual({
        unitAmount: 1499,
        currency: 'cad',
        type: 'one_time',
        active: true,
        livemode: false,
        taxBehavior: 'exclusive',
      });
      expect(client.prices.retrieve).toHaveBeenCalledWith('price_1');
    });

    it.each(['inclusive', 'unspecified'] as const)('maps tax_behavior %s', async (behavior) => {
      const { client, provider } = build();
      client.prices.retrieve.mockResolvedValue({
        unit_amount: 1499,
        currency: 'cad',
        type: 'one_time',
        active: true,
        livemode: false,
        tax_behavior: behavior,
      });
      await expect(provider.getPrice('price_1')).resolves.toMatchObject({ taxBehavior: behavior });
    });

    it('maps a missing or unknown tax_behavior to null', async () => {
      const { client, provider } = build();
      client.prices.retrieve.mockResolvedValue({
        unit_amount: 1499,
        currency: 'cad',
        type: 'one_time',
        active: true,
        livemode: false,
      });
      await expect(provider.getPrice('price_1')).resolves.toMatchObject({ taxBehavior: null });
    });
  });

  describe('createCheckout', () => {
    it('passes the session params and the idempotency key', async () => {
      const { client, provider } = build();
      client.checkout.sessions.create.mockResolvedValue({ id: 'cs_1', url: 'https://x.test/cs_1' });
      const expiresAt = new Date('2026-12-23T10:30:00Z');
      const out = await provider.createCheckout({
        priceId: 'price_1',
        paymentId: 'pay_1',
        outingId: 'out_1',
        appEnv: 'staging',
        successUrl: 'https://web.test/ok',
        cancelUrl: 'https://web.test/no',
        expiresAt,
        idempotencyKey: 'checkout:pay_1',
        automaticTax: false,
      });
      expect(out).toEqual({ sessionId: 'cs_1', url: 'https://x.test/cs_1' });
      expect(client.checkout.sessions.create).toHaveBeenCalledWith(
        {
          mode: 'payment',
          allowed_payment_method_types: ['card'],
          line_items: [{ price: 'price_1', quantity: 1 }],
          client_reference_id: 'pay_1',
          metadata: { paymentId: 'pay_1', outingId: 'out_1', appEnv: 'staging' },
          payment_intent_data: { metadata: { appEnv: 'staging', paymentId: 'pay_1' } },
          success_url: 'https://web.test/ok',
          cancel_url: 'https://web.test/no',
          expires_at: Math.floor(expiresAt.getTime() / 1000),
        },
        { idempotencyKey: 'checkout:pay_1' },
      );
    });

    it('automatic_tax is sent only when automaticTax is true, and never as enabled: false', async () => {
      const { client, provider } = build();
      client.checkout.sessions.create.mockResolvedValue({ id: 'cs_1', url: 'https://x.test/cs_1' });
      const base = {
        priceId: 'price_1',
        paymentId: 'pay_1',
        outingId: 'out_1',
        appEnv: 'staging',
        successUrl: 'https://web.test/ok',
        cancelUrl: 'https://web.test/no',
        expiresAt: new Date('2026-12-23T10:30:00Z'),
        idempotencyKey: 'checkout:pay_1',
      };
      await provider.createCheckout({ ...base, automaticTax: true });
      await provider.createCheckout({ ...base, automaticTax: false });
      const [on, off] = client.checkout.sessions.create.mock.calls.map((c) => c[0] as object);
      expect(on).toMatchObject({ automatic_tax: { enabled: true } });
      expect(off).not.toHaveProperty('automatic_tax');
    });

    it('throws a message-free error when Stripe fails', async () => {
      const { client, provider } = build();
      client.checkout.sessions.create.mockRejectedValue(invalidRequest());
      const err = await provider
        .createCheckout({
          priceId: 'p',
          paymentId: 'pay_1',
          outingId: 'o',
          appEnv: 'local',
          successUrl: 's',
          cancelUrl: 'c',
          expiresAt: new Date(),
          idempotencyKey: 'k',
          automaticTax: false,
        })
        .catch((e: unknown) => e);
      expect(err).toBeInstanceOf(PaymentProviderError);
      expect((err as Error).message).not.toContain('secret request detail');
    });

    it.each([
      [
        'idempotency_error',
        () =>
          new Stripe.errors.StripeIdempotencyError({
            type: 'idempotency_error',
            message: 'secret request detail',
            statusCode: 400,
          }),
        false,
      ],
      ['invalid_request_error', invalidRequest, true],
    ])(
      'keeps the raw Stripe error type %s, which decides definite failure',
      async (raw, make, definite) => {
        const { client, provider } = build();
        client.checkout.sessions.create.mockRejectedValue(make());
        const err = (await provider
          .createCheckout({
            priceId: 'p',
            paymentId: 'pay_1',
            outingId: 'o',
            appEnv: 'local',
            successUrl: 's',
            cancelUrl: 'c',
            expiresAt: new Date(),
            idempotencyKey: 'k',
            automaticTax: false,
          })
          .catch((e: unknown) => e)) as PaymentProviderError;
        expect(err).toBeInstanceOf(PaymentProviderError);
        expect(err.stripeType).toBe(raw);
        expect(isDefiniteFailure(err)).toBe(definite);
      },
    );

    it('fails when Stripe returns no url', async () => {
      const { client, provider } = build();
      client.checkout.sessions.create.mockResolvedValue({ id: 'cs_1', url: null });
      await expect(
        provider.createCheckout({
          priceId: 'p',
          paymentId: 'pay_1',
          outingId: 'o',
          appEnv: 'local',
          successUrl: 's',
          cancelUrl: 'c',
          expiresAt: new Date(),
          idempotencyKey: 'k',
          automaticTax: false,
        }),
      ).rejects.toBeInstanceOf(PaymentProviderError);
    });
  });

  describe('expireCheckout', () => {
    it('returns expired on success', async () => {
      const { client, provider } = build();
      client.checkout.sessions.expire.mockResolvedValue({ id: 'cs_1', status: 'expired' });
      await expect(provider.expireCheckout('cs_1')).resolves.toBe('expired');
    });

    it('returns already_complete when the invalid-request error hits a complete session', async () => {
      const { client, provider } = build();
      client.checkout.sessions.expire.mockRejectedValue(invalidRequest());
      client.checkout.sessions.retrieve.mockResolvedValue({ id: 'cs_1', status: 'complete' });
      await expect(provider.expireCheckout('cs_1')).resolves.toBe('already_complete');
    });

    it('returns expired when the session had already expired', async () => {
      const { client, provider } = build();
      client.checkout.sessions.expire.mockRejectedValue(invalidRequest());
      client.checkout.sessions.retrieve.mockResolvedValue({ id: 'cs_1', status: 'expired' });
      await expect(provider.expireCheckout('cs_1')).resolves.toBe('expired');
    });

    it('rethrows any other error', async () => {
      const { client, provider } = build();
      client.checkout.sessions.expire.mockRejectedValue(
        new Stripe.errors.StripeAPIError({ type: 'api_error', message: 'boom', statusCode: 500 }),
      );
      await expect(provider.expireCheckout('cs_1')).rejects.toBeInstanceOf(PaymentProviderError);
      expect(client.checkout.sessions.retrieve).not.toHaveBeenCalled();
    });

    it('rethrows an invalid-request error when the session is still open', async () => {
      const { client, provider } = build();
      client.checkout.sessions.expire.mockRejectedValue(invalidRequest());
      client.checkout.sessions.retrieve.mockResolvedValue({ id: 'cs_1', status: 'open' });
      await expect(provider.expireCheckout('cs_1')).rejects.toBeInstanceOf(PaymentProviderError);
    });
  });

  describe('findSessionByPaymentIntent', () => {
    it('lists with limit 1 and maps the session', async () => {
      const { client, provider } = build();
      client.checkout.sessions.list.mockResolvedValue({
        data: [{ id: 'cs_1', client_reference_id: 'pay_1', metadata: { appEnv: 'local' } }],
      });
      await expect(provider.findSessionByPaymentIntent('pi_1')).resolves.toEqual({
        sessionId: 'cs_1',
        clientReferenceId: 'pay_1',
        appEnv: 'local',
      });
      expect(client.checkout.sessions.list).toHaveBeenCalledWith({
        payment_intent: 'pi_1',
        limit: 1,
      });
    });

    it('returns null when there is none', async () => {
      const { client, provider } = build();
      client.checkout.sessions.list.mockResolvedValue({ data: [] });
      await expect(provider.findSessionByPaymentIntent('pi_1')).resolves.toBeNull();
    });
  });

  describe('getChargeCapturedAt', () => {
    it('returns the latest charge creation time', async () => {
      const { client, provider } = build();
      client.paymentIntents.retrieve.mockResolvedValue({
        latest_charge: { created: 1_800_000_000, captured: true, status: 'succeeded' },
      });
      await expect(provider.getChargeCapturedAt('pi_1')).resolves.toEqual(
        new Date(1_800_000_000_000),
      );
      expect(client.paymentIntents.retrieve).toHaveBeenCalledWith('pi_1', {
        expand: ['latest_charge'],
      });
    });

    it.each([
      [{ created: 1, captured: false, status: 'succeeded' }],
      [{ created: 1, captured: true, status: 'failed' }],
    ])('returns null unless the charge succeeded and was captured (%j)', async (charge) => {
      const { client, provider } = build();
      client.paymentIntents.retrieve.mockResolvedValue({ latest_charge: charge });
      await expect(provider.getChargeCapturedAt('pi_1')).resolves.toBeNull();
    });

    it('returns null without a charge', async () => {
      const { client, provider } = build();
      client.paymentIntents.retrieve.mockResolvedValue({ latest_charge: null });
      await expect(provider.getChargeCapturedAt('pi_1')).resolves.toBeNull();
    });
  });

  describe('retrieveCheckout', () => {
    it('returns the same fields as a completed event', async () => {
      const { client, provider } = build();
      client.checkout.sessions.retrieve.mockResolvedValue(session);
      await expect(provider.retrieveCheckout('cs_1')).resolves.toEqual(details);
    });

    it('maps a session without a url to null', async () => {
      const { client, provider } = build();
      client.checkout.sessions.retrieve.mockResolvedValue({ ...session, url: null });
      await expect(provider.retrieveCheckout('cs_1')).resolves.toMatchObject({ url: null });
    });

    it('throws on a null or unknown status instead of reporting open', async () => {
      const { client, provider } = build();
      client.checkout.sessions.retrieve.mockResolvedValue({ ...session, status: null });
      await expect(provider.retrieveCheckout('cs_1')).rejects.toBeInstanceOf(PaymentProviderError);
      client.checkout.sessions.retrieve.mockResolvedValue({ ...session, status: 'weird' });
      await expect(provider.retrieveCheckout('cs_1')).rejects.toBeInstanceOf(PaymentProviderError);
    });
  });

  describe('without Stripe keys', () => {
    it('fails each Stripe call with PaymentProviderError, and every webhook as an invalid signature', async () => {
      const { provider } = build({ key: false, webhook: null });
      await expect(provider.getPrice('p')).rejects.toBeInstanceOf(PaymentProviderError);
      await expect(provider.expireCheckout('cs_1')).rejects.toBeInstanceOf(PaymentProviderError);
      await expect(provider.retrieveCheckout('cs_1')).rejects.toBeInstanceOf(PaymentProviderError);
      const { rawBody, signature } = sign(evt('customer.created', {}));
      await expect(provider.verifyWebhook(rawBody, signature)).rejects.toBeInstanceOf(
        InvalidSignatureError,
      );
    });
  });

  describe('verifyWebhook', () => {
    it('rejects a payload signed with the wrong secret, before any network call', async () => {
      const { client, provider } = build();
      const { rawBody, signature } = sign(
        evt('refund.updated', { id: 're_1', payment_intent: 'pi_1', metadata: {} }),
        'whsec_wrong',
      );
      await expect(provider.verifyWebhook(rawBody, signature)).rejects.toBeInstanceOf(
        InvalidSignatureError,
      );
      expect(client.paymentIntents.retrieve).not.toHaveBeenCalled();
    });

    it('rejects a missing signature and a tampered body', async () => {
      const { provider } = build();
      const { rawBody, signature } = sign(evt('x.y', {}));
      await expect(provider.verifyWebhook(rawBody, '')).rejects.toBeInstanceOf(
        InvalidSignatureError,
      );
      await expect(
        provider.verifyWebhook(Buffer.concat([rawBody, Buffer.from(' ')]), signature),
      ).rejects.toBeInstanceOf(InvalidSignatureError);
    });

    it('normalises checkout.session.completed', async () => {
      const { provider } = build();
      const { rawBody, signature } = sign(evt('checkout.session.completed', session));
      await expect(provider.verifyWebhook(rawBody, signature)).resolves.toEqual({
        id: 'evt_1',
        type: 'checkout.session.completed',
        livemode: false,
        data: { kind: 'checkout_completed', ...details },
      });
    });

    it.each([[null], ['brand_new_status']])(
      'normalises a signed completed or async event whose session status is %p',
      async (status) => {
        const { provider } = build();
        for (const type of [
          'checkout.session.completed',
          'checkout.session.async_payment_succeeded',
          'checkout.session.async_payment_failed',
        ]) {
          const { rawBody, signature } = sign(evt(type, { ...session, status }));
          const out = await provider.verifyWebhook(rawBody, signature);
          expect(out.data).toMatchObject({ status: 'complete', sessionId: 'cs_1' });
        }
      },
    );

    it('normalises expired events', async () => {
      const { provider } = build();
      const expired = sign(evt('checkout.session.expired', { ...session, status: 'expired' }));
      expect((await provider.verifyWebhook(expired.rawBody, expired.signature)).data).toEqual({
        kind: 'checkout_expired',
        sessionId: 'cs_1',
        clientReferenceId: 'pay_1',
        appEnv: 'staging',
      });
    });

    it.each([
      ['checkout.session.async_payment_succeeded', 'async_payment_succeeded', 'paid'],
      ['checkout.session.async_payment_failed', 'async_payment_failed', 'unpaid'],
    ])('%s carries the full amount-check fields', async (type, kind, paymentStatus) => {
      const { provider } = build();
      const { rawBody, signature } = sign(evt(type, { ...session, payment_status: paymentStatus }));
      expect((await provider.verifyWebhook(rawBody, signature)).data).toEqual({
        kind,
        ...details,
        paymentStatus,
      });
    });

    it('uses charge metadata without retrieving the PaymentIntent', async () => {
      const { client, provider } = build();
      const { rawBody, signature } = sign(
        evt('charge.refunded', {
          id: 'ch_1',
          payment_intent: 'pi_1',
          metadata: { appEnv: 'staging', paymentId: 'pay_1' },
          amount_refunded: 500,
          amount_captured: 1499,
          currency: 'cad',
        }),
      );
      const out = await provider.verifyWebhook(rawBody, signature);
      expect(out.data).toMatchObject({
        kind: 'charge_refunded',
        paymentIntentId: 'pi_1',
        appEnv: 'staging',
        paymentId: 'pay_1',
        amountRefunded: 500,
      });
      expect(client.paymentIntents.retrieve).not.toHaveBeenCalled();
    });

    it('retrieves the PaymentIntent for a refund that lacks the metadata', async () => {
      const { client, provider } = build();
      client.paymentIntents.retrieve.mockResolvedValue({
        metadata: { appEnv: 'staging', paymentId: 'pay_1' },
      });
      const { rawBody, signature } = sign(
        evt('refund.updated', {
          id: 're_1',
          payment_intent: 'pi_1',
          status: 'succeeded',
          amount: 1499,
          currency: 'cad',
          metadata: {},
        }),
      );
      const out = await provider.verifyWebhook(rawBody, signature);
      expect(out.data).toEqual({
        kind: 'refund_updated',
        refundId: 're_1',
        status: 'succeeded',
        amount: 1499,
        currency: 'cad',
        paymentIntentId: 'pi_1',
        appEnv: 'staging',
        paymentId: 'pay_1',
      });
      expect(client.paymentIntents.retrieve).toHaveBeenCalledWith('pi_1');
    });

    it('lists the charge refunds when Stripe includes them', async () => {
      const { provider } = build();
      const { rawBody, signature } = sign(
        evt('charge.refunded', {
          id: 'ch_1',
          payment_intent: 'pi_1',
          metadata: { appEnv: 'staging', paymentId: 'pay_1' },
          amount_refunded: 1499,
          amount_captured: 1499,
          currency: 'cad',
          refunds: {
            data: [{ id: 're_1', status: 'pending', amount: 1499, created: 1_800_000_000 }],
          },
        }),
      );
      const out = await provider.verifyWebhook(rawBody, signature);
      expect(out.data).toMatchObject({
        refunds: [
          {
            refundId: 're_1',
            status: 'pending',
            amount: 1499,
            createdAt: new Date(1_800_000_000_000),
          },
        ],
      });
    });

    it('reports refunds as null when the charge payload omits them (trigger only)', async () => {
      const { provider } = build();
      const { rawBody, signature } = sign(
        evt('charge.refunded', {
          id: 'ch_1',
          payment_intent: 'pi_1',
          metadata: { appEnv: 'staging', paymentId: 'pay_1' },
          amount_refunded: 500,
          amount_captured: 1499,
          currency: 'cad',
        }),
      );
      expect((await provider.verifyWebhook(rawBody, signature)).data).toMatchObject({
        kind: 'charge_refunded',
        refunds: null,
      });
    });

    it('takes attribution from the PaymentIntent, never from the refund or dispute metadata', async () => {
      const { client, provider } = build();
      client.paymentIntents.retrieve.mockResolvedValue({
        metadata: { appEnv: 'staging', paymentId: 'pay_1' },
      });
      const own = { appEnv: 'other', paymentId: 'pay_evil' };
      const refund = sign(
        evt('refund.created', {
          id: 're_1',
          payment_intent: 'pi_1',
          status: 'pending',
          amount: 1,
          currency: 'cad',
          metadata: own,
        }),
      );
      const dispute = sign(
        evt('charge.dispute.created', {
          id: 'dp_1',
          status: 'needs_response',
          amount: 1,
          currency: 'cad',
          payment_intent: 'pi_1',
          metadata: own,
        }),
      );
      const r = await provider.verifyWebhook(refund.rawBody, refund.signature);
      const d = await provider.verifyWebhook(dispute.rawBody, dispute.signature);
      expect(r.data).toMatchObject({
        kind: 'refund_updated',
        appEnv: 'staging',
        paymentId: 'pay_1',
      });
      expect(d.data).toMatchObject({
        kind: 'dispute_created',
        appEnv: 'staging',
        paymentId: 'pay_1',
      });
      expect(client.paymentIntents.retrieve).toHaveBeenCalledTimes(2);
    });

    it('maps an unlisted dispute status to unknown', async () => {
      const { client, provider } = build();
      client.paymentIntents.retrieve.mockResolvedValue({ metadata: {} });
      const { rawBody, signature } = sign(
        evt('charge.dispute.closed', {
          id: 'dp_1',
          status: 'brand_new_status',
          amount: 1,
          currency: 'cad',
          payment_intent: 'pi_1',
        }),
      );
      expect((await provider.verifyWebhook(rawBody, signature)).data).toMatchObject({
        status: 'unknown',
      });
    });

    it('rejects with PaymentProviderError, not InvalidSignatureError, when the lookup fails after a valid signature', async () => {
      const { client, provider } = build();
      client.paymentIntents.retrieve.mockRejectedValue(
        new Stripe.errors.StripeAPIError({ type: 'api_error', message: 'x', statusCode: 500 }),
      );
      const { rawBody, signature } = sign(
        evt('refund.updated', {
          id: 're_1',
          payment_intent: 'pi_1',
          amount: 1,
          currency: 'cad',
          metadata: {},
        }),
      );
      const err = await provider.verifyWebhook(rawBody, signature).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(PaymentProviderError);
      expect(err).not.toBeInstanceOf(InvalidSignatureError);
    });

    it('retrieves for a closed dispute and reports a PaymentIntent without our metadata as null', async () => {
      const { client, provider } = build();
      client.paymentIntents.retrieve.mockResolvedValue({ metadata: {} });
      const { rawBody, signature } = sign(
        evt('charge.dispute.closed', {
          id: 'dp_1',
          status: 'won',
          amount: 1499,
          currency: 'cad',
          payment_intent: 'pi_1',
        }),
      );
      const out = await provider.verifyWebhook(rawBody, signature);
      expect(out.data).toMatchObject({
        kind: 'dispute_closed',
        status: 'won',
        appEnv: null,
        paymentId: null,
      });
    });

    it('maps unknown event types to other', async () => {
      const { provider } = build();
      const { rawBody, signature } = sign(evt('customer.created', { id: 'cus_1' }));
      expect((await provider.verifyWebhook(rawBody, signature)).data).toEqual({ kind: 'other' });
    });
  });
});
