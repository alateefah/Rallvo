import { FakePaymentProvider } from './fake-payment.provider';
import { InvalidSignatureError, PaymentProviderError } from './payment-provider.errors';

const input = {
  priceId: 'price_fake',
  paymentId: 'pay_1',
  outingId: 'out_1',
  appEnv: 'local',
  successUrl: 'https://web.test/ok',
  cancelUrl: 'https://web.test/no',
  expiresAt: new Date('2026-12-23T10:30:00Z'),
  idempotencyKey: 'checkout:pay_1',
  automaticTax: false,
};

describe('FakePaymentProvider', () => {
  it('records calls and returns configured values', async () => {
    const fake = new FakePaymentProvider();
    fake.price = {
      unitAmount: 100,
      currency: 'usd',
      type: 'one_time',
      active: true,
      livemode: false,
      taxBehavior: 'exclusive',
    };
    await expect(fake.getPrice('price_x')).resolves.toMatchObject({ unitAmount: 100 });
    const a = await fake.createCheckout(input);
    expect(a.url).toContain(a.sessionId);
    expect(fake.calls('createCheckout')).toEqual([input]);
    fake.retrieveResult = { ...fake.retrieveResult, status: 'complete', paymentIntentId: 'pi_1' };
    await expect(fake.retrieveCheckout(a.sessionId)).resolves.toMatchObject({
      status: 'complete',
      paymentIntentId: 'pi_1',
      amountSubtotal: 1499,
    });
    expect(fake.calls('retrieveCheckout')).toEqual([a.sessionId]);
    fake.expireResult = 'already_complete';
    await expect(fake.expireCheckout('cs_1')).resolves.toBe('already_complete');
    expect(fake.calls('expireCheckout')).toEqual(['cs_1']);
  });

  it('retrieve returns the url it handed out at create for that session', async () => {
    const fake = new FakePaymentProvider();
    const a = await fake.createCheckout(input);
    const b = await fake.createCheckout({ ...input, idempotencyKey: 'checkout:pay_2' });
    await expect(fake.retrieveCheckout(a.sessionId)).resolves.toMatchObject({ url: a.url });
    await expect(fake.retrieveCheckout(b.sessionId)).resolves.toMatchObject({ url: b.url });
  });

  it('replays the same session for the same idempotency key, like Stripe', async () => {
    const fake = new FakePaymentProvider();
    const a = await fake.createCheckout(input);
    const b = await fake.createCheckout(input);
    const c = await fake.createCheckout({ ...input, idempotencyKey: 'checkout:pay_2' });
    expect(b).toEqual(a);
    expect(c.sessionId).not.toBe(a.sessionId);
    expect(fake.calls('createCheckout')).toHaveLength(3);
  });

  it('rejects a same-key replay whose params differ, like Stripe', async () => {
    const fake = new FakePaymentProvider();
    await fake.createCheckout(input);
    await expect(
      fake.createCheckout({ ...input, expiresAt: new Date('2026-12-23T10:31:00Z') }),
    ).rejects.toMatchObject({ stripeType: 'idempotency_error', statusCode: 400 });
  });

  it('can be told to fail createCheckout', async () => {
    const fake = new FakePaymentProvider();
    fake.createCheckoutError = new PaymentProviderError('createCheckout', 'api_error', null, 500);
    await expect(fake.createCheckout(input)).rejects.toBe(fake.createCheckoutError);
  });

  it('signs events that verifyWebhook accepts and normalises', async () => {
    const fake = new FakePaymentProvider();
    const { rawBody, signature } = fake.event('checkout.session.expired', {
      id: 'cs_1',
      status: 'expired',
      client_reference_id: 'pay_1',
      metadata: { appEnv: 'local' },
    });
    const out = await fake.verifyWebhook(rawBody, signature);
    expect(out.type).toBe('checkout.session.expired');
    expect(out.data).toMatchObject({ kind: 'checkout_expired', clientReferenceId: 'pay_1' });
  });

  it('gives each event a distinct id, or the one you pass', () => {
    const fake = new FakePaymentProvider();
    const a = JSON.parse(fake.event('customer.created', {}).rawBody.toString());
    const b = JSON.parse(fake.event('customer.created', {}).rawBody.toString());
    const c = JSON.parse(
      fake.event('customer.created', {}, { id: 'evt_fixed', livemode: true }).rawBody.toString(),
    );
    expect(a.id).not.toBe(b.id);
    expect(c).toMatchObject({ id: 'evt_fixed', livemode: true });
  });

  it('rejects a bad signature and a tampered body', async () => {
    const fake = new FakePaymentProvider();
    const { rawBody, signature } = fake.event('customer.created', {});
    await expect(fake.verifyWebhook(rawBody, 't=1,v1=bad')).rejects.toBeInstanceOf(
      InvalidSignatureError,
    );
    await expect(
      fake.verifyWebhook(Buffer.from(rawBody.toString() + ' '), signature),
    ).rejects.toBeInstanceOf(InvalidSignatureError);
  });

  it('looks up PaymentIntent metadata for events that lack it, and records the call', async () => {
    const fake = new FakePaymentProvider();
    fake.paymentIntentMetadata.set('pi_1', { appEnv: 'local', paymentId: 'pay_1' });
    const { rawBody, signature } = fake.event('refund.updated', {
      id: 're_1',
      payment_intent: 'pi_1',
      status: 'succeeded',
      amount: 1499,
      currency: 'cad',
      metadata: {},
    });
    const out = await fake.verifyWebhook(rawBody, signature);
    expect(out.data).toMatchObject({ appEnv: 'local', paymentId: 'pay_1' });
    expect(fake.calls('retrievePaymentIntent')).toEqual(['pi_1']);
  });

  it('throws PaymentProviderError for an unknown PaymentIntent, like the real provider', async () => {
    const fake = new FakePaymentProvider();
    const { rawBody, signature } = fake.event('refund.updated', {
      id: 're_1',
      payment_intent: 'pi_missing',
      metadata: {},
    });
    await expect(fake.verifyWebhook(rawBody, signature)).rejects.toBeInstanceOf(
      PaymentProviderError,
    );
  });

  it('serves session lookup and charge time from configured values', async () => {
    const fake = new FakePaymentProvider();
    await expect(fake.findSessionByPaymentIntent('pi_1')).resolves.toBeNull();
    fake.sessionByPaymentIntent.set('pi_1', {
      sessionId: 'cs_1',
      clientReferenceId: 'pay_1',
      appEnv: 'local',
    });
    await expect(fake.findSessionByPaymentIntent('pi_1')).resolves.toMatchObject({
      sessionId: 'cs_1',
    });
    const when = new Date('2026-12-23T00:00:00Z');
    fake.chargeCapturedAt.set('pi_1', when);
    await expect(fake.getChargeCapturedAt('pi_1')).resolves.toBe(when);
    await expect(fake.getChargeCapturedAt('pi_2')).resolves.toBeNull();
  });

  it('can point checkout at a local page and prefix session ids', async () => {
    const fake = new FakePaymentProvider({
      checkoutUrl: (id) => `https://web.test/pay/${id}`,
      sessionPrefix: 'cs_run_',
    });
    await expect(fake.createCheckout(input)).resolves.toEqual({
      sessionId: 'cs_run_1',
      url: 'https://web.test/pay/cs_run_1',
    });
  });
});
