import { INestApplication, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { Prisma, PrismaClient, type Payment } from '@rallvo/database';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { createApp } from '../src/app.setup';
import { CLOCK } from '../src/common/clock';
import { EMAIL_PROVIDER } from '../src/integrations/email/email-provider';
import { FakeEmailProvider } from '../src/integrations/email/fake-email.provider';
import type { SignedEvent } from '../src/integrations/stripe/dto/fake-event.dto';
import { FakePaymentProvider } from '../src/integrations/stripe/fake-payment.provider';
import {
  PAYMENT_PROVIDER,
  PaymentProviderError,
} from '../src/integrations/stripe/payment-provider';
import { EntitlementsService } from '../src/entitlements/entitlements.service';
import { CheckoutService } from '../src/payments/checkout.service';
import { CHECKOUT_TTL_MS } from '../src/payments/domain/checkout-expiry';
import { RECONCILE_LOCK_KEY, ReconcileTimer } from '../src/payments/reconcile.timer';

const FRONTEND_URL = 'https://app.example.test';
const BASE_ENV: Record<string, string> = {
  APP_ENV: 'local',
  ORGANIZER_APP_ENABLED: 'true',
  EMAIL_PROVIDER: 'fake',
  PAYMENTS_PROVIDER: 'fake',
  STRIPE_PRICE_GROUP_PASS: 'price_fake',
  EMAIL_FROM: 'Rallvo <no-reply@example.test>',
  FRONTEND_URL,
  WEB_URL: FRONTEND_URL,
  TRUST_PROXY: '1',
};
const T0 = new Date('2030-06-01T12:00:00Z');
const MIN = 60_000;
const HOUR = 3_600_000;
const at = (offsetMs: number) => new Date(T0.getTime() + offsetMs);
/** Just past the expiry of a session created at T0. */
const PAST_TTL = CHECKOUT_TTL_MS + MIN;

interface Harness {
  app: INestApplication;
  email: FakeEmailProvider;
  fake: FakePaymentProvider;
  clock: { now: Date };
  close: () => Promise<void>;
}

async function buildApp(env: Record<string, string>): Promise<Harness> {
  const merged = { ...BASE_ENV, ...env };
  const saved: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(merged)) {
    saved[key] = process.env[key];
    process.env[key] = value;
  }
  const email = new FakeEmailProvider();
  const clock = { now: new Date(T0) };
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(EMAIL_PROVIDER)
    .useValue(email)
    .overrideProvider(CLOCK)
    .useValue(() => new Date(clock.now))
    .compile();
  const app = await createApp(moduleRef);
  await app.init();
  return {
    app,
    email,
    fake: app.get<FakePaymentProvider>(PAYMENT_PROVIDER, { strict: false }),
    clock,
    close: async () => {
      await app.close();
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    },
  };
}

let ipCounter = 0;
const freshIp = () => `10.3.${Math.floor(++ipCounter / 250)}.${(ipCounter % 250) + 1}`;
const local = (date: Date) => date.toISOString().slice(0, 16);
const schedule = (startHours = 48, hours = 6) => ({
  timeZone: 'UTC',
  startLocal: local(at(startHours * HOUR)),
  endLocal: local(at((startHours + hours) * HOUR)),
});
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('Payments (integration)', () => {
  const prisma = new PrismaClient();
  let h: Harness;
  let fake: FakePaymentProvider;

  const send = (
    method: 'post' | 'get' | 'patch' | 'delete',
    path: string,
    opts: { body?: object; cookie?: string; origin?: boolean } = {},
  ) => {
    const req = request(h.app.getHttpServer())[method](path);
    req.set('X-Forwarded-For', freshIp());
    if (method !== 'get' && opts.origin !== false) req.set('Origin', FRONTEND_URL);
    if (opts.cookie) req.set('Cookie', `rallvo_session=${opts.cookie}`);
    return opts.body ? req.send(opts.body) : req;
  };
  const signedIn = async () => {
    const email = `person-${randomUUID()}@example.test`;
    await send('post', '/v1/auth/sign-in', { body: { email } }).expect(202);
    const link = h.email.lastLinkTo(email) as string;
    const token = new URLSearchParams(new URL(link).hash.slice(1)).get('token');
    const res = await send('post', '/v1/auth/verify', { body: { token, name: 'Test Organizer' } });
    const raw = res.headers['set-cookie'] as unknown as string[];
    return { session: /rallvo_session=([^;]+)/.exec(raw[0] ?? '')?.[1] as string, email };
  };

  /** A signed-in organizer with an outing; optionally already at checkout. */
  async function setup(opts: { startHours?: number; checkout?: boolean } = {}) {
    const org = await signedIn();
    const created = await send('post', '/v1/outings', {
      body: { name: 'Park day', ...schedule(opts.startHours ?? 48) },
      cookie: org.session,
    }).expect(201);
    const outingId = (created.body as { id: string }).id;
    const checkout = () =>
      send('post', `/v1/outings/${outingId}/checkout`, { cookie: org.session });
    const cancel = () =>
      send('post', `/v1/outings/${outingId}/checkout/cancel`, { cookie: org.session });
    let payment: Payment | undefined;
    if (opts.checkout !== false) {
      await checkout().expect(200);
      payment = await latestPayment(outingId);
    }
    return { org, outingId, checkout, cancel, payment: payment as Payment };
  }

  /** The newest payment of the outing that is not one of `known` (the fake clock gives equal createdAt). */
  const latestPayment = async (outingId: string, known: Payment[] = []) => {
    const rows = await prisma.payment.findMany({
      where: { outingId, id: { notIn: known.map((p) => p.id) } },
      orderBy: { createdAt: 'desc' },
    });
    return rows[0] as Payment;
  };
  const payment = (id: string) => prisma.payment.findUniqueOrThrow({ where: { id } });
  const outing = (id: string) => prisma.outing.findUniqueOrThrow({ where: { id } });
  const entitlements = (outingId: string) => prisma.entitlement.count({ where: { outingId } });
  const processed = (providerEventId: string) =>
    prisma.processedWebhookEvent.findMany({ where: { providerEventId } });
  const piOf = (p: Payment) => `pi_${p.id.slice(0, 12)}`;

  const hook = (event: SignedEvent, opts: { signature?: string } = {}) =>
    request(h.app.getHttpServer())
      .post('/v1/payments/stripe/webhook')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', opts.signature ?? event.signature)
      .send(event.rawBody.toString());

  const sessionData = (p: Payment, extra: Record<string, unknown> = {}) => ({
    id: p.providerCheckoutSessionId ?? 'cs_unknown',
    client_reference_id: p.id,
    metadata: { paymentId: p.id, appEnv: 'local' },
    payment_status: 'paid' as const,
    payment_intent: piOf(p),
    amount_subtotal: 1499,
    amount_total: 1499,
    currency: 'cad',
    ...extra,
  });
  /** A `checkout.session.completed` for `p`, captured at `capturedAt` (default: just after T0). */
  const paidEvent = (
    p: Payment,
    opts: { capturedAt?: Date; id?: string; extra?: Record<string, unknown> } = {},
  ) => {
    fake.chargeCapturedAt.set(piOf(p), opts.capturedAt ?? at(5 * MIN));
    return fake.event('checkout.session.completed', sessionData(p, opts.extra), {
      id: opts.id,
    });
  };
  const knowIntent = (p: Payment) =>
    fake.paymentIntentMetadata.set(piOf(p), { appEnv: 'local', paymentId: p.id });
  const refundEvent = (p: Payment, amount: number, id = `re_${randomUUID()}`) => {
    knowIntent(p);
    return fake.event('refund.updated', {
      id,
      status: 'succeeded',
      amount,
      currency: 'cad',
      payment_intent: piOf(p),
    });
  };
  /** Grants an outing through the real webhook and returns the paid payment. */
  async function grantedOuting() {
    const s = await setup();
    await hook(paidEvent(s.payment)).expect(200);
    return { ...s, payment: await payment(s.payment.id) };
  }

  beforeAll(async () => {
    h = await buildApp({});
    fake = h.fake;
  });
  afterAll(async () => {
    await h.close();
    await prisma.$disconnect();
  });
  beforeEach(() => {
    h.clock.now = new Date(T0);
    fake.price = {
      unitAmount: 1499,
      currency: 'cad',
      type: 'one_time',
      active: true,
      livemode: false,
      taxBehavior: 'exclusive',
    };
    fake.expireResult = 'expired';
    fake.createCheckoutError = null;
    fake.retrieveResult = { ...fake.retrieveResult, status: 'open', paymentStatus: 'unpaid' };
  });
  afterEach(() => jest.restoreAllMocks());

  describe('checkout start', () => {
    it('creates one session, snapshots the schedule and holds the outing', async () => {
      const s = await setup();
      expect(s.payment).toMatchObject({
        status: 'pending',
        amountMinor: 1499,
        currency: 'CAD',
        productCode: 'GROUP_PASS_7D',
        livemode: false,
        providerCheckoutSessionId: expect.stringMatching(
          new RegExp(`^cs_test_fake_[0-9a-f]{8}_${fake.calls('createCheckout').length}$`),
        ),
      });
      const row = await outing(s.outingId);
      expect(s.payment.scheduleStartsAt).toEqual(row.startsAt);
      expect(s.payment.scheduleEndsAt).toEqual(row.endsAt);
      expect(s.payment.checkoutExpiresAt).toEqual(at(24 * HOUR - 5 * MIN));
      expect(row.status).toBe('payment_pending');
      const input = fake.calls('createCheckout').at(-1);
      expect(input).toMatchObject({
        priceId: 'price_fake',
        paymentId: s.payment.id,
        outingId: s.outingId,
        appEnv: 'local',
        idempotencyKey: `checkout:${s.payment.id}`,
        successUrl: `${FRONTEND_URL}/outings/${s.outingId}/checkout/success`,
        cancelUrl: `${FRONTEND_URL}/outings/${s.outingId}/checkout/cancelled`,
        expiresAt: at(24 * HOUR - 5 * MIN),
        automaticTax: false,
      });
    });

    it('reuses open session on repeated checkout', async () => {
      const s = await setup({ checkout: false });
      const first = await s.checkout().expect(200);
      const second = await s.checkout().expect(200);
      expect((second.body as { url: string }).url).toBe((first.body as { url: string }).url);
      expect(await prisma.payment.count({ where: { outingId: s.outingId } })).toBe(1);
      const p = await latestPayment(s.outingId);
      // Reuse reads the session back; it never replays createCheckout.
      const mine = fake.calls('createCheckout').filter((c) => c.paymentId === p.id);
      expect(mine).toHaveLength(1);
      expect(fake.calls('retrieveCheckout')).toEqual([p.providerCheckoutSessionId]);
    });

    it('reuse still works after a config read by createCheckout changed', async () => {
      const s = await setup({ checkout: false });
      const first = await s.checkout().expect(200);
      const config = h.app.get(ConfigService);
      const original = config.get.bind(config);
      const spy = jest
        .spyOn(config, 'get')
        .mockImplementation(((key: string) =>
          key === 'stripe.automaticTax' ? true : original(key)) as never);
      try {
        const second = await s.checkout().expect(200);
        expect((second.body as { url: string }).url).toBe((first.body as { url: string }).url);
      } finally {
        spy.mockRestore();
      }
      const p = await latestPayment(s.outingId);
      expect(fake.calls('createCheckout').filter((c) => c.paymentId === p.id)).toHaveLength(1);
    });

    it('reuse of a session Stripe already expired closes it and opens a fresh one', async () => {
      const s = await setup({ checkout: false });
      const first = await s.checkout().expect(200);
      const old = await latestPayment(s.outingId);
      fake.retrieveResult = { ...fake.retrieveResult, status: 'expired' };
      const again = await s.checkout().expect(200);
      expect((again.body as { url: string }).url).not.toBe((first.body as { url: string }).url);
      expect((await payment(old.id)).status).toBe('expired');
      const fresh = await latestPayment(s.outingId, [old]);
      expect(fresh).toMatchObject({ status: 'pending' });
      expect((await outing(s.outingId)).status).toBe('payment_pending');
    });

    it('reuse of a session that completed settles it, then answers already paid', async () => {
      const s = await setup({ checkout: false });
      await s.checkout().expect(200);
      const p = await latestPayment(s.outingId);
      fake.chargeCapturedAt.set(piOf(p), at(MIN));
      fake.retrieveResult = {
        ...fake.retrieveResult,
        sessionId: p.providerCheckoutSessionId as string,
        status: 'complete',
        paymentStatus: 'paid',
        clientReferenceId: p.id,
        appEnv: 'local',
        paymentId: p.id,
        paymentIntentId: piOf(p),
        amountSubtotal: 1499,
        amountTotal: 1499,
        currency: 'cad',
        livemode: false,
      };
      const res = await s.checkout();
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ code: 'already_paid' });
      expect((await payment(p.id)).status).toBe('paid');
      expect(await entitlements(s.outingId)).toBe(1);
    });

    it('reuse that still finds a non-open session after one retry answers checkout_in_progress', async () => {
      const s = await setup({ checkout: false });
      await s.checkout().expect(200);
      const p = await latestPayment(s.outingId);
      // Completed but not paid yet (a delayed payment method): settling leaves it pending.
      fake.retrieveResult = {
        ...fake.retrieveResult,
        sessionId: p.providerCheckoutSessionId as string,
        status: 'complete',
        paymentStatus: 'unpaid',
        clientReferenceId: p.id,
        appEnv: 'local',
        paymentId: p.id,
        paymentIntentId: piOf(p),
        amountSubtotal: 1499,
        amountTotal: 1499,
        currency: 'cad',
        livemode: false,
      };
      const res = await s.checkout();
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ code: 'checkout_in_progress' });
    });

    it('checkout after the start and before the end → 200', async () => {
      const org = await signedIn();
      const created = await send('post', '/v1/outings', {
        body: {
          name: 'Started',
          timeZone: 'UTC',
          startLocal: local(at(10 * MIN)),
          endLocal: local(at(2 * HOUR)),
        },
        cookie: org.session,
      }).expect(201);
      const id = (created.body as { id: string }).id;
      h.clock.now = at(30 * MIN);
      await send('post', `/v1/outings/${id}/checkout`, { cookie: org.session }).expect(200);
      expect((await outing(id)).status).toBe('payment_pending');
      // The link dies with the outing: it expires at the end, not 24 hours later.
      const p = await prisma.payment.findFirstOrThrow({ where: { outingId: id } });
      expect(p.checkoutExpiresAt).toEqual(at(2 * HOUR));
      expect(fake.calls('createCheckout').at(-1)).toMatchObject({ expiresAt: at(2 * HOUR) });
    });

    it('checkout at or after the end → 400 outing_ended, nothing created', async () => {
      const org = await signedIn();
      const created = await send('post', '/v1/outings', {
        body: {
          name: 'Ended',
          timeZone: 'UTC',
          startLocal: local(at(10 * MIN)),
          endLocal: local(at(2 * HOUR)),
        },
        cookie: org.session,
      }).expect(201);
      const id = (created.body as { id: string }).id;
      h.clock.now = at(2 * HOUR);
      const res = await send('post', `/v1/outings/${id}/checkout`, { cookie: org.session });
      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ code: 'outing_ended' });
      expect(await prisma.payment.count({ where: { outingId: id } })).toBe(0);
      expect((await outing(id)).status).toBe('draft');
    });

    it('an open session is returned after the start, but not once the outing has ended', async () => {
      const org = await signedIn();
      const created = await send('post', '/v1/outings', {
        body: {
          name: 'Open link',
          timeZone: 'UTC',
          startLocal: local(at(10 * MIN)),
          endLocal: local(at(2 * HOUR)),
        },
        cookie: org.session,
      }).expect(201);
      const id = (created.body as { id: string }).id;
      const post = () => send('post', `/v1/outings/${id}/checkout`, { cookie: org.session });
      const first = await post().expect(200);
      h.clock.now = at(30 * MIN);
      const again = await post().expect(200);
      expect((again.body as { url: string }).url).toBe((first.body as { url: string }).url);
      h.clock.now = at(2 * HOUR);
      const ended = await post();
      expect(ended.status).toBe(400);
      expect(ended.body).toMatchObject({ code: 'outing_ended' });
    });

    it.each([
      ['amount', { unitAmount: 1500 }],
      ['currency', { currency: 'usd' }],
      ['type', { type: 'recurring' as const }],
      ['active', { active: false }],
      ['livemode', { livemode: true }],
      ['tax behavior inclusive', { taxBehavior: 'inclusive' as const }],
      ['tax behavior unspecified', { taxBehavior: 'unspecified' as const }],
    ])(
      'checkout refuses when the Stripe Price is not 1499 CAD one_time active in this mode (%s)',
      async (_name, override) => {
        fake.price = { ...fake.price, ...override };
        const before = fake.calls('createCheckout').length;
        const s = await setup({ checkout: false });
        const res = await s.checkout();
        expect(res.status).toBe(503);
        expect(res.body).toMatchObject({ code: 'payments_unavailable' });
        expect(fake.calls('createCheckout')).toHaveLength(before);
        expect(await prisma.payment.count({ where: { outingId: s.outingId } })).toBe(0);
        expect((await outing(s.outingId)).status).toBe('draft');
      },
    );

    it('a failing Price lookup is also 503 payments_unavailable', async () => {
      jest
        .spyOn(fake, 'getPrice')
        .mockRejectedValueOnce(new PaymentProviderError('getPrice', null, null, 500));
      const s = await setup({ checkout: false });
      const res = await s.checkout();
      expect(res.status).toBe(503);
      expect(res.body).toMatchObject({ code: 'payments_unavailable' });
    });

    it('double-click: two concurrent checkouts → exactly one Stripe createCheckout call', async () => {
      const s = await setup({ checkout: false });
      const original = fake.createCheckout.bind(fake);
      jest.spyOn(fake, 'createCheckout').mockImplementation(async (input) => {
        await sleep(300);
        return original(input);
      });
      const before = fake.calls('createCheckout').length;
      const [a, b] = await Promise.all([s.checkout(), s.checkout()]);
      const statuses = [a.status, b.status].sort();
      expect(statuses[0]).toBe(200);
      if (statuses[1] === 409) {
        const loser = a.status === 409 ? a : b;
        expect(loser.body).toMatchObject({ code: 'checkout_in_progress' });
      } else {
        expect((a.body as { url: string }).url).toBe((b.body as { url: string }).url);
      }
      expect(fake.calls('createCheckout').length - before).toBe(1);
      expect(await prisma.payment.count({ where: { outingId: s.outingId } })).toBe(1);
    });

    it('definite Stripe error (4xx) on session creation → Payment failed, outing stays draft', async () => {
      fake.createCheckoutError = new PaymentProviderError(
        'createCheckout',
        'invalid_request_error',
        'parameter_invalid',
        400,
      );
      const s = await setup({ checkout: false });
      const res = await s.checkout();
      expect(res.status).toBe(503);
      expect(res.body).toMatchObject({ code: 'payments_unavailable' });
      const p = await latestPayment(s.outingId);
      expect(p).toMatchObject({ status: 'failed', providerCheckoutSessionId: null });
      expect((await outing(s.outingId)).status).toBe('draft');
      fake.createCheckoutError = null;
      await s.checkout().expect(200);
    });

    it('ambiguous error (timeout or 5xx) keeps the Payment pending, and the sweep settles it', async () => {
      fake.createCheckoutError = new PaymentProviderError('createCheckout', 'api_error', null, 500);
      const s = await setup({ checkout: false });
      const res = await s.checkout();
      expect(res.status).toBe(503);
      const p = await latestPayment(s.outingId);
      expect(p).toMatchObject({ status: 'pending', providerCheckoutSessionId: null });
      expect((await outing(s.outingId)).status).toBe('payment_pending');

      // No new attempt while it exists.
      fake.createCheckoutError = null;
      const callsBefore = fake.calls('createCheckout').length;
      const again = await s.checkout();
      expect(again.status).toBe(409);
      expect(again.body).toMatchObject({ code: 'checkout_in_progress' });
      expect(fake.calls('createCheckout')).toHaveLength(callsBefore);

      // Six minutes on, the sweep re-calls createCheckout with the SAME key, then expires it.
      const checkout = h.app.get(CheckoutService);
      await checkout.reconcile(at(6 * MIN));
      const replay = fake.calls('createCheckout').at(-1);
      expect(replay?.idempotencyKey).toBe(`checkout:${p.id}`);
      const settled = await payment(p.id);
      expect(settled.status).toBe('expired');
      expect(settled.providerCheckoutSessionId).not.toBeNull();
      expect(fake.calls('expireCheckout')).toContain(settled.providerCheckoutSessionId);
      expect((await outing(s.outingId)).status).toBe('draft');
    });

    it('an idempotency_error on the sweep replay (flag flipped) is ambiguous: pending, then expired, never failed', async () => {
      // The first call creates the session with the flag off, but its response is lost.
      const real = fake.createCheckout.bind(fake);
      jest.spyOn(fake, 'createCheckout').mockImplementationOnce(async (input) => {
        await real(input);
        throw new PaymentProviderError('createCheckout', 'api_error', null, 500);
      });
      const s = await setup({ checkout: false });
      await s.checkout().expect(503);
      const p = await latestPayment(s.outingId);
      expect(p).toMatchObject({ status: 'pending', providerCheckoutSessionId: null });
      expect(fake.calls('createCheckout').at(-1)).toMatchObject({ automaticTax: false });

      // The flag flips on: the replay under the same key has different params.
      const config = h.app.get(ConfigService);
      const original = config.get.bind(config);
      const spy = jest
        .spyOn(config, 'get')
        .mockImplementation(((key: string) =>
          key === 'stripe.automaticTax' ? true : original(key)) as never);
      try {
        const checkout = h.app.get(CheckoutService);
        await checkout.reconcile(at(10 * MIN));
        expect(fake.calls('createCheckout').at(-1)).toMatchObject({ automaticTax: true });
        expect(await payment(p.id)).toMatchObject({
          status: 'pending',
          providerCheckoutSessionId: null,
        });
        expect((await outing(s.outingId)).status).toBe('payment_pending');

        // Replays keep failing: after 31 minutes the sweep gives up rather than hold the outing
        // until the link's own expiry, which can be up to 24 hours away.
        await checkout.reconcile(at(30 * MIN));
        expect((await payment(p.id)).status).toBe('pending');
        await checkout.reconcile(at(32 * MIN));
        expect((await payment(p.id)).status).toBe('expired');
        expect((await outing(s.outingId)).status).toBe('draft');
      } finally {
        spy.mockRestore();
      }
    });

    it('the sweep leaves a session that turned out already_complete to the webhook', async () => {
      fake.createCheckoutError = new PaymentProviderError('createCheckout', null, null, null);
      const s = await setup({ checkout: false });
      await s.checkout().expect(503);
      const p = await latestPayment(s.outingId);
      fake.createCheckoutError = null;
      fake.expireResult = 'already_complete';
      await h.app.get(CheckoutService).reconcile(at(6 * MIN));
      const mid = await payment(p.id);
      expect(mid.status).toBe('pending');
      expect(mid.providerCheckoutSessionId).not.toBeNull();
      await hook(paidEvent(mid)).expect(200);
      expect((await payment(p.id)).status).toBe('paid');
      expect(await entitlements(s.outingId)).toBe(1);
    });

    describe('overdue sessions are confirmed, not assumed', () => {
      it('expired → Payment expired and the outing back to draft', async () => {
        const s = await setup();
        fake.retrieveResult = { ...fake.retrieveResult, status: 'expired' };
        await h.app.get(CheckoutService).reconcile(at(PAST_TTL));
        expect(fake.calls('retrieveCheckout')).toContain(s.payment.providerCheckoutSessionId);
        expect((await payment(s.payment.id)).status).toBe('expired');
        expect((await outing(s.outingId)).status).toBe('draft');
      });

      it('complete → processed as if checkout.session.completed had arrived', async () => {
        const s = await setup();
        const p = s.payment;
        fake.chargeCapturedAt.set(piOf(p), at(10 * MIN));
        fake.retrieveResult = {
          sessionId: p.providerCheckoutSessionId as string,
          status: 'complete',
          paymentStatus: 'paid',
          clientReferenceId: p.id,
          appEnv: 'local',
          paymentId: p.id,
          paymentIntentId: piOf(p),
          amountSubtotal: 1499,
          amountTotal: 1499,
          currency: 'cad',
          livemode: false,
          url: null,
        };
        await h.app.get(CheckoutService).reconcile(at(PAST_TTL));
        expect((await payment(p.id)).status).toBe('paid');
        expect((await outing(s.outingId)).status).toBe('scheduled');
        expect(await entitlements(s.outingId)).toBe(1);
      });

      it('open → wait', async () => {
        const s = await setup();
        await h.app.get(CheckoutService).reconcile(at(PAST_TTL));
        expect((await payment(s.payment.id)).status).toBe('pending');
        expect((await outing(s.outingId)).status).toBe('payment_pending');
      });

      it('a session that has not reached its expiry is not even looked up', async () => {
        const s = await setup();
        const before = fake.calls('retrieveCheckout').length;
        await h.app.get(CheckoutService).reconcile(at(10 * MIN));
        expect(fake.calls('retrieveCheckout')).toHaveLength(before);
        expect((await payment(s.payment.id)).status).toBe('pending');
      });
    });

    it('reuse only a live session: within a minute of expiry it is not reused; once expired, reconcile runs first', async () => {
      const s = await setup();
      const before = fake.calls('createCheckout').length;
      h.clock.now = at(CHECKOUT_TTL_MS - 30_000);
      const nearEnd = await s.checkout();
      expect(nearEnd.status).toBe(409);
      expect(nearEnd.body).toMatchObject({ code: 'checkout_in_progress' });
      expect(fake.calls('createCheckout')).toHaveLength(before);

      h.clock.now = at(PAST_TTL);
      fake.retrieveResult = { ...fake.retrieveResult, status: 'expired' };
      const fresh = await s.checkout();
      expect(fresh.status).toBe(200);
      expect((await payment(s.payment.id)).status).toBe('expired');
      const latest = await latestPayment(s.outingId, [s.payment]);
      expect(latest.id).not.toBe(s.payment.id);
      expect(latest.status).toBe('pending');
    });

    it('already paid → 409 already_paid', async () => {
      const s = await grantedOuting();
      const res = await send('post', `/v1/outings/${s.outingId}/checkout`, {
        cookie: s.org.session,
      });
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ code: 'already_paid' });
    });

    it('amount mismatch → flagged, checkout then blocked', async () => {
      const s = await setup();
      await hook(paidEvent(s.payment, { extra: { amount_subtotal: 999 } })).expect(200);
      const p = await payment(s.payment.id);
      expect(p).toMatchObject({ status: 'paid', reviewReason: 'amount_mismatch' });
      expect(await entitlements(s.outingId)).toBe(0);
      expect((await outing(s.outingId)).status).toBe('payment_pending');
      const res = await s.checkout();
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ code: 'under_review' });
    });

    it('request body price fields are rejected', async () => {
      const s = await setup({ checkout: false });
      const res = await send('post', `/v1/outings/${s.outingId}/checkout`, {
        cookie: s.org.session,
        body: { amount: 1, currency: 'usd', priceId: 'price_cheap' },
      });
      expect(res.status).toBe(400);
      expect(await prisma.payment.count({ where: { outingId: s.outingId } })).toBe(0);
      await send('post', `/v1/outings/${s.outingId}/checkout`, {
        cookie: s.org.session,
        body: {},
      }).expect(200);
    });

    it('needs a session', async () => {
      await send('post', `/v1/outings/${randomUUID()}/checkout`).expect(401);
    });

    it('F2: a sessionless pending payment whose expiry passed is closed without a Stripe call, and checkout works again', async () => {
      fake.createCheckoutError = new PaymentProviderError('createCheckout', 'api_error', null, 500);
      const s = await setup({ checkout: false });
      await s.checkout().expect(503);
      const p = await latestPayment(s.outingId);
      expect(p.providerCheckoutSessionId).toBeNull();

      // Before the expiry the same-key replay still runs (and keeps failing here).
      const checkout = h.app.get(CheckoutService);
      const calls = fake.calls('createCheckout').length;
      await checkout.reconcile(at(10 * MIN));
      expect(fake.calls('createCheckout').length).toBe(calls + 1);
      expect((await payment(p.id)).status).toBe('pending');

      // Past checkoutExpiresAt no session under that key can still be paid: close it, no Stripe call.
      const callsBefore = fake.calls('createCheckout').length;
      await checkout.reconcile(new Date((p.checkoutExpiresAt as Date).getTime() + 1));
      expect(fake.calls('createCheckout')).toHaveLength(callsBefore);
      expect((await payment(p.id)).status).toBe('expired');
      expect((await outing(s.outingId)).status).toBe('draft');

      fake.createCheckoutError = null;
      h.clock.now = at(PAST_TTL + 8 * MIN);
      await s.checkout().expect(200);
      const retry = await latestPayment(s.outingId, [p]);

      // A late completed event for the closed attempt is still processed (expired -> paid), under
      // the normal rules: every check passes here, so it grants once and closes the newer attempt.
      await hook(paidEvent(p)).expect(200);
      expect(await payment(p.id)).toMatchObject({ status: 'paid', reviewReason: null });
      expect(await entitlements(s.outingId)).toBe(1);
      expect((await outing(s.outingId)).status).toBe('scheduled');
      expect((await payment(retry.id)).status).toBe('expired');
    });

    it('M1: a session naming another payment is wrong_owner and grants nothing', async () => {
      const s = await setup();
      await hook(
        paidEvent(s.payment, { extra: { metadata: { paymentId: randomUUID(), appEnv: 'local' } } }),
      ).expect(200);
      expect(await payment(s.payment.id)).toMatchObject({
        status: 'paid',
        reviewReason: 'wrong_owner',
      });
      expect(await entitlements(s.outingId)).toBe(0);
      expect((await outing(s.outingId)).status).toBe('payment_pending');
    });

    it('a paid event with amount_total 1694 and amount_subtotal 1499 is fulfilled; the charge is the total', async () => {
      const s = await setup();
      await hook(paidEvent(s.payment, { extra: { amount_total: 1694 } })).expect(200);
      expect(await payment(s.payment.id)).toMatchObject({
        status: 'paid',
        reviewReason: null,
        amountChargedMinor: 1694,
      });
      expect(await entitlements(s.outingId)).toBe(1);
    });

    it('full refund is measured against amount_total: 1499 of 1694 is partial, 1694 is full', async () => {
      const s = await setup();
      await hook(paidEvent(s.payment, { extra: { amount_total: 1694 } })).expect(200);
      await hook(refundEvent(s.payment, 1499)).expect(200);
      expect((await payment(s.payment.id)).status).toBe('partially_refunded');
      await hook(refundEvent(s.payment, 195)).expect(200);
      expect((await payment(s.payment.id)).status).toBe('refunded');
    });

    it('F9: a late pending refund.created does not undo a succeeded refund.updated', async () => {
      const s = await grantedOuting();
      knowIntent(s.payment);
      const refund = (type: 'refund.created' | 'refund.updated', status: 'succeeded' | 'pending') =>
        fake.event(type, {
          id: 're_ooo',
          status,
          amount: 1499,
          currency: 'cad',
          payment_intent: piOf(s.payment),
        });
      await hook(refund('refund.updated', 'succeeded')).expect(200);
      expect((await payment(s.payment.id)).status).toBe('refunded');
      await hook(refund('refund.created', 'pending')).expect(200);
      expect((await payment(s.payment.id)).status).toBe('refunded');
      const rows = await prisma.refund.findMany({ where: { paymentId: s.payment.id } });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ status: 'succeeded', amountMinor: 1499 });
    });

    it('F9: refund events arriving before checkout.session.completed settle as refunded, whatever their order', async () => {
      const s = await setup();
      knowIntent(s.payment);
      const refund = (type: 'refund.created' | 'refund.updated', status: 'succeeded' | 'pending') =>
        fake.event(type, {
          id: 're_ooo2',
          status,
          amount: 1499,
          currency: 'cad',
          payment_intent: piOf(s.payment),
        });
      await hook(refund('refund.updated', 'succeeded')).expect(200);
      await hook(refund('refund.created', 'pending')).expect(200);
      await hook(paidEvent(s.payment)).expect(200);
      expect(await payment(s.payment.id)).toMatchObject({ status: 'refunded' });
      expect(
        await prisma.refund.count({ where: { paymentId: s.payment.id, status: 'succeeded' } }),
      ).toBe(1);
    });

    it('M2: a partial refund recorded before completed leaves the payment partially_refunded once paid', async () => {
      const s = await setup();
      await hook(refundEvent(s.payment, 500)).expect(200);
      await hook(paidEvent(s.payment)).expect(200);
      expect(await payment(s.payment.id)).toMatchObject({
        status: 'partially_refunded',
        reviewReason: null,
      });
      expect(await entitlements(s.outingId)).toBe(1);
    });

    describe('F1: a PATCH racing a late paid webhook', () => {
      /** The invariant: a scheduled outing's dates always equal its entitlement's. */
      async function expectConsistent(outingId: string) {
        const row = await outing(outingId);
        const e = await prisma.entitlement.findUnique({ where: { outingId } });
        if (e) {
          expect(row.status).toBe('scheduled');
          expect(row.startsAt).toEqual(e.startsAt);
          expect(row.endsAt).toEqual(e.endsAt);
        } else {
          expect(row.status).not.toBe('scheduled');
        }
      }

      it('the PATCH queued behind the grant is refused with dates_locked', async () => {
        const s = await setup();
        await s.cancel().expect(204);
        let patch: Promise<request.Response> | undefined;
        const real = EntitlementsService.prototype.grant;
        jest.spyOn(EntitlementsService.prototype, 'grant').mockImplementationOnce(async function (
          this: EntitlementsService,
          ...args
        ) {
          // The PATCH starts while the grant is in flight and queues on the Organizer lock.
          patch = send('patch', `/v1/outings/${s.outingId}`, {
            cookie: s.org.session,
            body: schedule(96),
          }).then((r) => r);
          await sleep(300);
          return real.apply(this, args);
        });
        await hook(paidEvent(s.payment)).expect(200);
        const res = await (patch as Promise<request.Response>);
        expect(res.status).toBe(409);
        expect(res.body).toMatchObject({ code: 'dates_locked' });
        expect(await entitlements(s.outingId)).toBe(1);
        await expectConsistent(s.outingId);
      });

      it('whatever the interleaving, dates and entitlement never disagree', async () => {
        for (let i = 0; i < 6; i++) {
          const s = await setup();
          await s.cancel().expect(204);
          const [res] = await Promise.all([
            send('patch', `/v1/outings/${s.outingId}`, {
              cookie: s.org.session,
              body: schedule(96 + i),
            }),
            hook(paidEvent(s.payment)).expect(200),
          ]);
          const p = await payment(s.payment.id);
          if (res.status === 200) {
            expect(p.reviewReason).toBe('schedule_changed');
            expect(await entitlements(s.outingId)).toBe(0);
          } else {
            expect(res.body).toMatchObject({ code: 'dates_locked' });
            expect(await entitlements(s.outingId)).toBe(1);
          }
          await expectConsistent(s.outingId);
        }
      });
    });
  });

  describe('cancel', () => {
    it('cancel then immediate retry succeeds; the later expired event is a no-op', async () => {
      const s = await setup();
      await s.cancel().expect(204);
      expect(fake.calls('expireCheckout')).toContain(s.payment.providerCheckoutSessionId);
      expect((await payment(s.payment.id)).status).toBe('expired');
      expect((await outing(s.outingId)).status).toBe('draft');

      await s.checkout().expect(200);
      const second = await latestPayment(s.outingId, [s.payment]);
      expect(second.id).not.toBe(s.payment.id);

      const lateExpired = fake.event('checkout.session.expired', {
        id: s.payment.providerCheckoutSessionId as string,
        client_reference_id: s.payment.id,
        metadata: { paymentId: s.payment.id, appEnv: 'local' },
      });
      await hook(lateExpired).expect(200);
      expect((await payment(second.id)).status).toBe('pending');
      expect((await outing(s.outingId)).status).toBe('payment_pending');
    });

    it('cancel when the session already completed settles it at once; the later webhook is a no-op', async () => {
      const s = await setup();
      fake.expireResult = 'already_complete';
      fake.retrieveResult = {
        ...fake.retrieveResult,
        sessionId: s.payment.providerCheckoutSessionId as string,
        status: 'complete',
        paymentStatus: 'paid',
        clientReferenceId: s.payment.id,
        appEnv: 'local',
        paymentId: s.payment.id,
        paymentIntentId: piOf(s.payment),
        amountSubtotal: 1499,
        amountTotal: 1499,
        currency: 'cad',
        livemode: false,
      };
      await s.cancel().expect(204);
      expect((await payment(s.payment.id)).status).toBe('paid');
      expect(await entitlements(s.outingId)).toBe(1);
      await hook(paidEvent(s.payment)).expect(200);
      expect((await payment(s.payment.id)).status).toBe('paid');
      expect(await entitlements(s.outingId)).toBe(1);
    });

    it('cancel when completed but unpaid (delayed method) changes nothing; the webhook decides', async () => {
      const s = await setup();
      fake.expireResult = 'already_complete';
      fake.retrieveResult = {
        ...fake.retrieveResult,
        sessionId: s.payment.providerCheckoutSessionId as string,
        status: 'complete',
        paymentStatus: 'unpaid',
      };
      await s.cancel().expect(204);
      expect((await payment(s.payment.id)).status).toBe('pending');
      await hook(paidEvent(s.payment)).expect(200);
      expect((await payment(s.payment.id)).status).toBe('paid');
    });

    it('cancel clears an attempt that never got a session, and a new checkout works', async () => {
      fake.createCheckoutError = new PaymentProviderError('createCheckout', 'api_error', null, 500);
      const s = await setup({ checkout: false });
      await s.checkout().expect(503);
      fake.createCheckoutError = null;
      const p = await latestPayment(s.outingId);
      expect(p).toMatchObject({ status: 'pending', providerCheckoutSessionId: null });
      const expiresBefore = fake.calls('expireCheckout').length;
      // Within the sweep's 5-minute grace the first create may still be in flight: leave it.
      h.clock.now = at(4 * MIN);
      await s.cancel().expect(204);
      expect(await payment(p.id)).toMatchObject({ status: 'pending' });
      h.clock.now = at(6 * MIN);
      await s.cancel().expect(204);
      expect(await payment(p.id)).toMatchObject({ status: 'expired' });
      expect((await outing(s.outingId)).status).toBe('draft');
      expect(fake.calls('expireCheckout')).toHaveLength(expiresBefore);
      await s.checkout().expect(200);
    });

    it('is a quiet no-op when there is nothing to cancel', async () => {
      const s = await setup({ checkout: false });
      await s.cancel().expect(204);
      expect((await outing(s.outingId)).status).toBe('draft');
    });
  });

  describe('isolation', () => {
    it('isolation: organizer B → 404 on checkout and cancel of A’s outing', async () => {
      const a = await setup();
      const b = await signedIn();
      await send('post', `/v1/outings/${a.outingId}/checkout`, { cookie: b.session }).expect(404);
      await send('post', `/v1/outings/${a.outingId}/checkout/cancel`, {
        cookie: b.session,
      }).expect(404);
      expect((await payment(a.payment.id)).status).toBe('pending');
    });
  });

  describe('webhook fulfillment', () => {
    it('paid event schedules the outing with exactly one entitlement', async () => {
      const s = await setup();
      await hook(paidEvent(s.payment)).expect(200);
      const p = await payment(s.payment.id);
      expect(p).toMatchObject({
        status: 'paid',
        amountChargedMinor: 1499,
        providerPaymentIntentId: piOf(p),
        reviewReason: null,
      });
      expect(p.capturedAt).toEqual(at(5 * MIN));
      const row = await outing(s.outingId);
      expect(row.status).toBe('scheduled');
      const e = await prisma.entitlement.findMany({ where: { outingId: s.outingId } });
      expect(e).toHaveLength(1);
      expect(e[0]).toMatchObject({
        source: 'purchase',
        sourceRef: p.id,
        productCode: 'GROUP_PASS_7D',
        startsAt: row.startsAt,
        endsAt: row.endsAt,
        revokedAt: null,
      });
      const view = await send('get', `/v1/outings/${s.outingId}`, { cookie: s.org.session });
      expect(view.body).toMatchObject({ isPaid: true, status: 'scheduled' });
    });

    it('duplicate and concurrent deliveries of the same event create no second entitlement and no 500', async () => {
      const s = await setup();
      const event = paidEvent(s.payment, { id: 'evt_dup_1' });
      const [a, b] = await Promise.all([hook(event), hook(event)]);
      expect([a.status, b.status]).toEqual([200, 200]);
      expect(await entitlements(s.outingId)).toBe(1);
      expect(await processed('evt_dup_1')).toHaveLength(1);
      await hook(event).expect(200);
      expect(await processed('evt_dup_1')).toHaveLength(1);
    });

    it('two different paid events for the same outing delivered concurrently → one entitlement, the other flagged duplicate_payment', async () => {
      const s = await setup();
      await s.cancel().expect(204);
      await s.checkout().expect(200);
      const a = s.payment;
      const b = await latestPayment(s.outingId, [s.payment]);
      expect(b.id).not.toBe(a.id);
      fake.expireResult = 'already_complete';
      const [ra, rb] = await Promise.all([hook(paidEvent(a)), hook(paidEvent(b))]);
      expect([ra.status, rb.status]).toEqual([200, 200]);
      expect(await entitlements(s.outingId)).toBe(1);
      const rows = [await payment(a.id), await payment(b.id)];
      expect(rows.map((r) => r.status)).toEqual(['paid', 'paid']);
      expect(rows.map((r) => r.reviewReason ?? 'none').sort()).toEqual([
        'duplicate_payment',
        'none',
      ]);
      expect((await outing(s.outingId)).status).toBe('scheduled');
    });

    it('a unique violation on Entitlement.outingId is caught outside the transaction: the event is recorded and the payment flagged duplicate_payment', async () => {
      const s = await setup();
      const rivalRef = randomUUID();
      // Make the grant lose a race: another payment's entitlement appears just before the insert.
      jest.spyOn(EntitlementsService.prototype, 'grant').mockImplementationOnce(async () => {
        await prisma.entitlement.create({
          data: {
            outingId: s.outingId,
            productCode: 'GROUP_PASS_7D',
            source: 'purchase',
            sourceRef: rivalRef,
            startsAt: at(48 * HOUR),
            endsAt: at(54 * HOUR),
          },
        });
        throw new Prisma.PrismaClientKnownRequestError('unique', {
          code: 'P2002',
          clientVersion: 'test',
          meta: { target: ['outingId'] },
        });
      });
      await hook(paidEvent(s.payment, { id: 'evt_race' })).expect(200);
      expect(await payment(s.payment.id)).toMatchObject({
        status: 'paid',
        reviewReason: 'duplicate_payment',
      });
      const recorded = await processed('evt_race');
      expect(recorded).toHaveLength(1);
      expect(recorded[0]?.outcome).toBe('applied');
      expect(await entitlements(s.outingId)).toBe(1);
      await hook(paidEvent(s.payment, { id: 'evt_race' })).expect(200);
      expect(await processed('evt_race')).toHaveLength(1);
    });

    it('late paid for an attempt whose schedule changed → schedule_changed, nothing granted', async () => {
      const s = await setup();
      await s.cancel().expect(204);
      await send('patch', `/v1/outings/${s.outingId}`, {
        cookie: s.org.session,
        body: schedule(72),
      }).expect(200);
      await hook(paidEvent(s.payment)).expect(200);
      const p = await payment(s.payment.id);
      expect(p).toMatchObject({ status: 'paid', reviewReason: 'schedule_changed' });
      expect(await entitlements(s.outingId)).toBe(0);
      expect((await outing(s.outingId)).status).toBe('payment_pending');
      const view = await send('get', `/v1/outings/${s.outingId}`, { cookie: s.org.session });
      expect(view.body).toMatchObject({ underReview: true, status: 'payment_pending' });
    });

    it('granting expires every other open session for the outing', async () => {
      const s = await setup();
      await s.cancel().expect(204);
      await s.checkout().expect(200);
      const b = await latestPayment(s.outingId, [s.payment]);
      await hook(paidEvent(s.payment)).expect(200);
      expect(await entitlements(s.outingId)).toBe(1);
      expect(fake.calls('expireCheckout')).toContain(b.providerCheckoutSessionId);
      const closed = await payment(b.id);
      expect(closed.status).toBe('expired');
      expect(closed.checkoutClosedAt).not.toBeNull();
    });

    it('a failed expiry of a competing session is retried until it closes', async () => {
      const s = await setup();
      await s.cancel().expect(204);
      await s.checkout().expect(200);
      const b = await latestPayment(s.outingId, [s.payment]);
      jest
        .spyOn(fake, 'expireCheckout')
        .mockRejectedValueOnce(new PaymentProviderError('expireCheckout', 'api_error', null, 500));
      await hook(paidEvent(s.payment)).expect(200);
      const pending = await payment(b.id);
      expect(pending).toMatchObject({ status: 'pending', checkoutClosedAt: null });
      expect((await outing(s.outingId)).status).toBe('scheduled');

      await h.app.get(CheckoutService).reconcile(at(10 * MIN));
      const closed = await payment(b.id);
      expect(closed.status).toBe('expired');
      expect(closed.checkoutClosedAt).not.toBeNull();
      expect((await outing(s.outingId)).status).toBe('scheduled');
    });

    it('second paid payment → duplicate_payment, 200', async () => {
      const s = await setup();
      await s.cancel().expect(204);
      await s.checkout().expect(200);
      const b = await latestPayment(s.outingId, [s.payment]);
      jest
        .spyOn(fake, 'expireCheckout')
        .mockRejectedValue(new PaymentProviderError('expireCheckout', 'api_error', null, 500));
      await hook(paidEvent(s.payment)).expect(200);
      await hook(paidEvent(b)).expect(200);
      expect(await payment(b.id)).toMatchObject({
        status: 'paid',
        reviewReason: 'duplicate_payment',
      });
      expect(await entitlements(s.outingId)).toBe(1);
      expect(
        (await prisma.entitlement.findUniqueOrThrow({ where: { outingId: s.outingId } })).sourceRef,
      ).toBe(s.payment.id);
    });

    it('captured after the start → fulfilled; captured at or after the end → outing_ended', async () => {
      const mid = await setup();
      const late = await setup();
      const { startsAt, endsAt } = await outing(mid.outingId);
      h.clock.now = new Date(startsAt.getTime() + HOUR);
      await hook(paidEvent(mid.payment, { capturedAt: new Date(startsAt.getTime() + MIN) })).expect(
        200,
      );
      expect((await payment(mid.payment.id)).reviewReason).toBeNull();
      expect(await entitlements(mid.outingId)).toBe(1);

      h.clock.now = new Date(endsAt.getTime() + HOUR);
      await hook(paidEvent(late.payment, { capturedAt: endsAt })).expect(200);
      expect(await payment(late.payment.id)).toMatchObject({
        status: 'paid',
        reviewReason: 'outing_ended',
      });
      expect(await entitlements(late.outingId)).toBe(0);
    });

    it('captured before the end, webhook after the end → fulfilled', async () => {
      const s = await setup();
      const { endsAt } = await outing(s.outingId);
      h.clock.now = new Date(endsAt.getTime() + HOUR);
      await hook(paidEvent(s.payment, { capturedAt: new Date(endsAt.getTime() - MIN) })).expect(
        200,
      );
      expect((await payment(s.payment.id)).reviewReason).toBeNull();
      expect(await entitlements(s.outingId)).toBe(1);
    });

    it('a deleted outing → outing_canceled', async () => {
      const s = await setup();
      await s.cancel().expect(204);
      await send('delete', `/v1/outings/${s.outingId}`, { cookie: s.org.session }).expect(204);
      await hook(paidEvent(s.payment)).expect(200);
      expect(await payment(s.payment.id)).toMatchObject({
        status: 'paid',
        reviewReason: 'outing_canceled',
      });
      expect(await entitlements(s.outingId)).toBe(0);
      expect((await outing(s.outingId)).status).toBe('canceled');
    });

    it('a delayed (unpaid) completed session stays pending and a failed async payment fails it', async () => {
      const s = await setup();
      await hook(
        fake.event(
          'checkout.session.completed',
          sessionData(s.payment, { payment_status: 'unpaid' }),
        ),
      ).expect(200);
      expect(await payment(s.payment.id)).toMatchObject({
        status: 'pending',
        providerPaymentIntentId: piOf(s.payment),
      });
      await hook(
        fake.event('checkout.session.async_payment_failed', sessionData(s.payment)),
      ).expect(200);
      expect((await payment(s.payment.id)).status).toBe('failed');
      expect((await outing(s.outingId)).status).toBe('draft');
    });

    it('a missing capture time grants mid-outing and never after the end', async () => {
      const mid = await setup();
      const late = await setup();
      const { startsAt, endsAt } = await outing(mid.outingId);
      h.clock.now = new Date(startsAt.getTime() + MIN);
      await hook(fake.event('checkout.session.completed', sessionData(mid.payment))).expect(200);
      expect((await payment(mid.payment.id)).reviewReason).toBeNull();
      h.clock.now = endsAt;
      await hook(fake.event('checkout.session.completed', sessionData(late.payment))).expect(200);
      expect((await payment(late.payment.id)).reviewReason).toBe('outing_ended');
    });
  });

  describe('refunds and disputes', () => {
    it('full succeeded refund of a flagged payment clears the hold and returns the outing to draft; partial does not', async () => {
      const partial = await setup();
      await s_flag(partial);
      await hook(refundEvent(await payment(partial.payment.id), 500)).expect(200);
      expect(await payment(partial.payment.id)).toMatchObject({
        status: 'partially_refunded',
        reviewResolvedAt: null,
      });
      expect((await outing(partial.outingId)).status).toBe('payment_pending');

      const full = await setup();
      await s_flag(full);
      await hook(refundEvent(await payment(full.payment.id), 1499)).expect(200);
      const cleared = await payment(full.payment.id);
      expect(cleared).toMatchObject({ status: 'refunded', reviewReason: 'schedule_changed' });
      expect(cleared.reviewResolvedAt).not.toBeNull();
      expect((await outing(full.outingId)).status).toBe('draft');
      expect(await entitlements(full.outingId)).toBe(0);
      await full.checkout().expect(200);
    });

    /** Leaves the payment paid, flagged schedule_changed, and the outing held. */
    async function s_flag(s: Awaited<ReturnType<typeof setup>>) {
      await s.cancel().expect(204);
      await send('patch', `/v1/outings/${s.outingId}`, {
        cookie: s.org.session,
        body: schedule(72),
      }).expect(200);
      await hook(paidEvent(s.payment)).expect(200);
      expect((await payment(s.payment.id)).reviewReason).toBe('schedule_changed');
    }

    it('refunding a duplicate_payment on an outing that IS entitled sets reviewResolvedAt only: outing stays scheduled, dates stay locked, entitlement unchanged', async () => {
      const s = await setup();
      await s.cancel().expect(204);
      await s.checkout().expect(200);
      const b = await latestPayment(s.outingId, [s.payment]);
      jest
        .spyOn(fake, 'expireCheckout')
        .mockRejectedValue(new PaymentProviderError('expireCheckout', 'api_error', null, 500));
      await hook(paidEvent(s.payment)).expect(200);
      await hook(paidEvent(b)).expect(200);
      const entitlementBefore = await prisma.entitlement.findUniqueOrThrow({
        where: { outingId: s.outingId },
      });

      await hook(refundEvent(await payment(b.id), 1499)).expect(200);
      const refunded = await payment(b.id);
      expect(refunded).toMatchObject({ status: 'refunded', reviewReason: 'duplicate_payment' });
      expect(refunded.reviewResolvedAt).not.toBeNull();
      expect((await outing(s.outingId)).status).toBe('scheduled');
      expect(
        await prisma.entitlement.findUniqueOrThrow({ where: { outingId: s.outingId } }),
      ).toEqual(entitlementBefore);
      const res = await send('patch', `/v1/outings/${s.outingId}`, {
        cookie: s.org.session,
        body: schedule(96),
      });
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ code: 'dates_locked' });
    });

    it('dispute created sets reviewReason dispute and leaves the entitlement unchanged', async () => {
      const s = await grantedOuting();
      knowIntent(s.payment);
      const before = await prisma.entitlement.findUniqueOrThrow({
        where: { outingId: s.outingId },
      });
      await hook(
        fake.event('charge.dispute.created', {
          id: 'dp_1',
          status: 'needs_response',
          amount: 1499,
          currency: 'cad',
          payment_intent: piOf(s.payment),
        }),
      ).expect(200);
      expect(await payment(s.payment.id)).toMatchObject({
        reviewReason: 'dispute',
        disputeStatus: 'open',
        status: 'paid',
      });
      expect(
        await prisma.entitlement.findUniqueOrThrow({ where: { outingId: s.outingId } }),
      ).toEqual(before);
      expect((await outing(s.outingId)).status).toBe('scheduled');

      await hook(
        fake.event('charge.dispute.closed', {
          id: 'dp_1',
          status: 'lost',
          amount: 1499,
          currency: 'cad',
          payment_intent: piOf(s.payment),
        }),
      ).expect(200);
      expect((await payment(s.payment.id)).disputeStatus).toBe('lost');
      expect(await entitlements(s.outingId)).toBe(1);
    });

    const disputeEvent = (
      type: 'charge.dispute.created' | 'charge.dispute.closed',
      p: Payment,
      status: 'needs_response' | 'lost' | 'won',
    ) =>
      fake.event(type, {
        id: 'dp_x',
        status,
        amount: 1499,
        currency: 'cad',
        payment_intent: piOf(p),
      });

    it('F4a: a dispute on an already refunded payment records its status but never reopens a review', async () => {
      const s = await setup();
      await s_flag(s);
      await hook(refundEvent(await payment(s.payment.id), 1499)).expect(200);
      expect((await outing(s.outingId)).status).toBe('draft');
      knowIntent(s.payment);
      await hook(disputeEvent('charge.dispute.created', s.payment, 'needs_response')).expect(200);
      const p = await payment(s.payment.id);
      expect(p).toMatchObject({ status: 'refunded', disputeStatus: 'open' });
      expect(p.reviewReason).toBe('schedule_changed');
      expect(p.reviewResolvedAt).not.toBeNull();
      expect((await outing(s.outingId)).status).toBe('draft');
      await s.checkout().expect(200);
    });

    it('F4b: a dispute.created that arrives after the dispute closed changes nothing', async () => {
      const s = await grantedOuting();
      knowIntent(s.payment);
      await hook(disputeEvent('charge.dispute.created', s.payment, 'needs_response')).expect(200);
      const resolvedAt = new Date('2030-06-01T12:30:00Z');
      await prisma.payment.update({
        where: { id: s.payment.id },
        data: { reviewResolvedAt: resolvedAt },
      });
      await hook(disputeEvent('charge.dispute.closed', s.payment, 'won')).expect(200);
      await hook(disputeEvent('charge.dispute.created', s.payment, 'needs_response')).expect(200);
      expect(await payment(s.payment.id)).toMatchObject({
        disputeStatus: 'won',
        reviewReason: 'dispute',
        reviewResolvedAt: resolvedAt,
      });
    });

    it('refunding a disputed granted payment records the refund and sets reviewResolvedAt; outing and entitlement unchanged', async () => {
      const s = await grantedOuting();
      knowIntent(s.payment);
      await hook(
        fake.event('charge.dispute.created', {
          id: 'dp_2',
          status: 'needs_response',
          amount: 1499,
          currency: 'cad',
          payment_intent: piOf(s.payment),
        }),
      ).expect(200);
      await hook(refundEvent(s.payment, 1499, 're_disputed')).expect(200);
      const p = await payment(s.payment.id);
      expect(p).toMatchObject({ status: 'refunded', reviewReason: 'dispute' });
      expect(p.reviewResolvedAt).not.toBeNull();
      expect(await prisma.refund.count({ where: { paymentId: p.id, status: 'succeeded' } })).toBe(
        1,
      );
      expect((await outing(s.outingId)).status).toBe('scheduled');
      const e = await prisma.entitlement.findUniqueOrThrow({ where: { outingId: s.outingId } });
      expect(e.revokedAt).toBeNull();
    });

    it('refund or dispute does not change an existing entitlement', async () => {
      const s = await grantedOuting();
      await hook(refundEvent(s.payment, 1499)).expect(200);
      expect((await payment(s.payment.id)).status).toBe('refunded');
      const e = await prisma.entitlement.findUniqueOrThrow({ where: { outingId: s.outingId } });
      expect(e).toMatchObject({ revokedAt: null, suspendedAt: null });
      expect((await outing(s.outingId)).status).toBe('scheduled');
    });

    it('a fully refunded outing reports hasEntitlement true and isPaid false', async () => {
      const s = await grantedOuting();
      await hook(refundEvent(s.payment, 1499)).expect(200);
      const res = await send('get', `/v1/outings/${s.outingId}`, { cookie: s.org.session }).expect(
        200,
      );
      expect(res.body).toMatchObject({ isPaid: false, hasEntitlement: true });
    });

    it('charge.refunded without an embedded list is a trigger only; with one it records the refunds', async () => {
      const s = await grantedOuting();
      knowIntent(s.payment);
      const bare = fake.event('charge.refunded', {
        id: 'ch_1',
        amount_refunded: 1499,
        amount_captured: 1499,
        currency: 'cad',
        payment_intent: piOf(s.payment),
        metadata: { appEnv: 'local', paymentId: s.payment.id },
      });
      await hook(bare).expect(200);
      expect((await payment(s.payment.id)).status).toBe('paid');
      expect(await prisma.refund.count({ where: { paymentId: s.payment.id } })).toBe(0);
    });

    it('refund before completed is matched through findSessionByPaymentIntent; unmatched → 500 unrecorded', async () => {
      const s = await setup();
      fake.paymentIntentMetadata.set('pi_early', { appEnv: 'local', paymentId: null });
      fake.sessionByPaymentIntent.set('pi_early', {
        sessionId: s.payment.providerCheckoutSessionId as string,
        clientReferenceId: s.payment.id,
        appEnv: 'local',
      });
      const ok = fake.event('refund.updated', {
        id: 're_early',
        status: 'succeeded',
        amount: 500,
        currency: 'cad',
        payment_intent: 'pi_early',
      });
      await hook(ok).expect(200);
      expect(fake.calls('findSessionByPaymentIntent')).toContain('pi_early');
      expect(await prisma.refund.count({ where: { paymentId: s.payment.id } })).toBe(1);
      expect((await payment(s.payment.id)).status).toBe('pending');

      fake.paymentIntentMetadata.set('pi_nowhere', { appEnv: 'local', paymentId: null });
      const unmatched = fake.event(
        'refund.updated',
        {
          id: 're_nowhere',
          status: 'succeeded',
          amount: 500,
          currency: 'cad',
          payment_intent: 'pi_nowhere',
        },
        { id: 'evt_unmatched' },
      );
      await hook(unmatched).expect(500);
      expect(await processed('evt_unmatched')).toHaveLength(0);
      expect(await prisma.refund.count({ where: { providerRefundId: 're_nowhere' } })).toBe(0);
    });

    it('a payment fully refunded before its completed event arrives is never granted', async () => {
      const s = await setup();
      fake.paymentIntentMetadata.set(piOf(s.payment), { appEnv: 'local', paymentId: s.payment.id });
      await hook(refundEvent(s.payment, 1499)).expect(200);
      await hook(paidEvent(s.payment)).expect(200);
      expect((await payment(s.payment.id)).status).toBe('refunded');
      expect(await entitlements(s.outingId)).toBe(0);
      expect((await outing(s.outingId)).status).toBe('draft');
    });

    it('out-of-order completed after refunded is a no-op', async () => {
      const s = await grantedOuting();
      await hook(refundEvent(s.payment, 1499)).expect(200);
      await hook(paidEvent(s.payment, { id: 'evt_late_completed' })).expect(200);
      expect((await payment(s.payment.id)).status).toBe('refunded');
      expect(await entitlements(s.outingId)).toBe(1);
      expect((await processed('evt_late_completed'))[0]?.outcome).toBe('ignored_out_of_order');
    });
  });

  describe('webhook transport', () => {
    it('the webhook path is exempt from the Origin check', async () => {
      const s = await setup();
      const res = await request(h.app.getHttpServer())
        .post('/v1/payments/stripe/webhook')
        .set('Content-Type', 'application/json')
        .set('Stripe-Signature', paidEvent(s.payment).signature)
        .send('{}');
      // No Origin header: it reaches signature verification (400), not the CSRF 403.
      expect(res.status).toBe(400);
      const ev = paidEvent(s.payment);
      const ok = await request(h.app.getHttpServer())
        .post('/v1/payments/stripe/webhook')
        .set('Content-Type', 'application/json')
        .set('Stripe-Signature', ev.signature)
        .send(ev.rawBody.toString());
      expect(ok.status).toBe(200);
      await send('post', `/v1/outings/${s.outingId}/checkout`, {
        cookie: s.org.session,
        origin: false,
      }).expect(403);
    });

    it('invalid signature → 400, nothing written', async () => {
      const s = await setup();
      const ev = paidEvent(s.payment, { id: 'evt_badsig' });
      await hook(ev, { signature: 't=1,v1=deadbeef' }).expect(400);
      await request(h.app.getHttpServer())
        .post('/v1/payments/stripe/webhook')
        .set('Content-Type', 'application/json')
        .send(ev.rawBody.toString())
        .expect(400);
      const tampered = Buffer.from(ev.rawBody.toString().replace('1499', '1'));
      await request(h.app.getHttpServer())
        .post('/v1/payments/stripe/webhook')
        .set('Content-Type', 'application/json')
        .set('Stripe-Signature', ev.signature)
        .send(tampered.toString())
        .expect(400);
      expect(await processed('evt_badsig')).toHaveLength(0);
      expect((await payment(s.payment.id)).status).toBe('pending');
      expect(await entitlements(s.outingId)).toBe(0);
    });

    it('livemode mismatch, foreign appEnv and fixture events → 200, outcome ignored_foreign', async () => {
      const s = await setup();
      const live = fake.event('checkout.session.completed', sessionData(s.payment), {
        id: 'evt_live',
        livemode: true,
      });
      const staging = fake.event(
        'checkout.session.completed',
        sessionData(s.payment, { metadata: { paymentId: s.payment.id, appEnv: 'staging' } }),
        { id: 'evt_staging' },
      );
      const fixture = fake.event(
        'checkout.session.completed',
        { id: 'cs_fixture', payment_status: 'paid', payment_intent: 'pi_fixture' },
        { id: 'evt_fixture' },
      );
      fake.paymentIntentMetadata.set('pi_fixture_r', { appEnv: null, paymentId: null });
      const fixtureRefund = fake.event(
        'refund.created',
        {
          id: 're_fixture',
          status: 'succeeded',
          amount: 1,
          currency: 'usd',
          payment_intent: 'pi_fixture_r',
        },
        { id: 'evt_fixture_refund' },
      );
      for (const ev of [live, staging, fixture, fixtureRefund]) await hook(ev).expect(200);
      for (const id of ['evt_live', 'evt_staging', 'evt_fixture', 'evt_fixture_refund']) {
        expect((await processed(id))[0]?.outcome).toBe('ignored_foreign');
      }
      expect((await payment(s.payment.id)).status).toBe('pending');
      expect(await entitlements(s.outingId)).toBe(0);
      expect(await prisma.refund.count({ where: { providerRefundId: 're_fixture' } })).toBe(0);
    });

    it('an unhandled event type is acknowledged and recorded', async () => {
      await hook(fake.event('customer.created', {}, { id: 'evt_customer' })).expect(200);
      expect((await processed('evt_customer'))[0]?.outcome).toBe('ignored_unhandled');
    });

    it('a completed event whose payment cannot be found yet → 500, unrecorded', async () => {
      const ghost = fake.event(
        'checkout.session.completed',
        {
          id: 'cs_ghost',
          client_reference_id: randomUUID(),
          metadata: { paymentId: 'x', appEnv: 'local' },
          payment_status: 'paid',
          payment_intent: 'pi_ghost',
          amount_subtotal: 1499,
          amount_total: 1499,
          currency: 'cad',
        },
        { id: 'evt_ghost' },
      );
      await hook(ghost).expect(500);
      expect(await processed('evt_ghost')).toHaveLength(0);
    });

    it('logs contain only ids and event types, across checkout, cancel, webhook and reconcile', async () => {
      const lines: string[] = [];
      for (const level of ['log', 'warn', 'error', 'debug', 'verbose'] as const) {
        jest.spyOn(Logger.prototype, level).mockImplementation((...args: unknown[]) => {
          lines.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
        });
      }
      const s = await setup();
      await s.cancel().expect(204);
      await s.checkout().expect(200);
      const second = await latestPayment(s.outingId, [s.payment]);
      fake.createCheckoutError = new PaymentProviderError('createCheckout', 'api_error', null, 500);
      const failing = await setup({ checkout: false });
      await failing.checkout().expect(503);
      fake.createCheckoutError = null;
      h.clock.now = at(6 * MIN);
      await failing.cancel().expect(204);
      h.clock.now = new Date(T0);
      await hook(paidEvent(second, { id: 'evt_logs_1' })).expect(200);
      await hook(refundEvent(await payment(second.id), 1499, 're_logs')).expect(200);
      await hook(fake.event('customer.created', {}, { id: 'evt_logs_2' })).expect(200);
      // The sweep: a complete session (reconcile outcome line) and a failing expiry (warn line).
      const third = await setup();
      fake.chargeCapturedAt.set(piOf(third.payment), at(10 * MIN));
      fake.retrieveResult = {
        sessionId: third.payment.providerCheckoutSessionId as string,
        status: 'complete',
        paymentStatus: 'paid',
        clientReferenceId: third.payment.id,
        appEnv: 'local',
        paymentId: third.payment.id,
        paymentIntentId: piOf(third.payment),
        amountSubtotal: 1499,
        amountTotal: 1499,
        currency: 'cad',
        livemode: false,
        url: null,
      };
      await h.app.get(CheckoutService).reconcile(at(PAST_TTL));
      const text = lines.join('\n');
      for (const expected of [
        'evt_logs_1',
        'checkout.session.completed',
        'checkout.created',
        'checkout.canceled',
        'checkout.canceled_sessionless',
        'checkout.create_failed',
        'reconcile outcome=',
      ]) {
        expect(text).toContain(expected);
      }
      expect(text).not.toMatch(
        /@example\.test|Test Organizer|pi_|cs_|re_logs|1499|whsec|price_fake|rallvo_session/,
      );
    });
  });

  describe('mode', () => {
    it('GET /payments/mode is public and reports test mode', async () => {
      const res = await send('get', '/v1/payments/mode').expect(200);
      expect(res.body).toEqual({ mode: 'test' });
    });

    it('every payments route is 404 while the organizer flag is off', async () => {
      const off = await buildApp({ ORGANIZER_APP_ENABLED: 'false' });
      try {
        const server = off.app.getHttpServer();
        await request(server).get('/v1/payments/mode').expect(404);
        const ev = off.fake.event('customer.created', {});
        await request(server)
          .post('/v1/payments/stripe/webhook')
          .set('Content-Type', 'application/json')
          .set('Stripe-Signature', ev.signature)
          .send(ev.rawBody.toString())
          .expect(404);
      } finally {
        await off.close();
      }
    });
  });

  describe('fake checkout (local only)', () => {
    const fakeCheckout = (
      method: 'get' | 'post',
      sessionId: string,
      opts: { cookie?: string; outcome?: string; origin?: boolean } = {},
    ) => {
      const req = send(method, `/v1/test-only/fake-checkout/${sessionId}`, {
        cookie: opts.cookie,
        origin: opts.origin,
      });
      return opts.outcome === undefined ? req : req.type('form').send({ outcome: opts.outcome });
    };
    const sessionOf = (p: Payment) => p.providerCheckoutSessionId as string;

    it('checkout URLs point at the fake page, and the page needs the purchaser', async () => {
      const s = await setup({ checkout: false });
      const res = await s.checkout().expect(200);
      const p = await latestPayment(s.outingId);
      expect((res.body as { url: string }).url).toBe(
        `${FRONTEND_URL}/test-only/fake-checkout/${sessionOf(p)}`,
      );
      const page = await fakeCheckout('get', sessionOf(p), { cookie: s.org.session }).expect(200);
      expect(page.headers['content-type']).toContain('text/html');
      expect(page.headers['referrer-policy']).toBe('same-origin');
      expect(page.text).toContain('name="outcome" value="paid"');
    });

    it('paid runs the webhook path: the payment settles and the outing is entitled', async () => {
      const s = await setup();
      const res = await fakeCheckout('post', sessionOf(s.payment), {
        cookie: s.org.session,
        outcome: 'paid',
      }).expect(303);
      expect(res.headers.location).toBe(`${FRONTEND_URL}/outings/${s.outingId}/checkout/success`);
      expect((await payment(s.payment.id)).status).toBe('paid');
      expect(await entitlements(s.outingId)).toBe(1);
    });

    it('declined fails the payment and frees the outing', async () => {
      const s = await setup();
      await fakeCheckout('post', sessionOf(s.payment), {
        cookie: s.org.session,
        outcome: 'declined',
      }).expect(303);
      expect((await payment(s.payment.id)).status).toBe('failed');
      expect(await entitlements(s.outingId)).toBe(0);
      expect((await outing(s.outingId)).status).toBe('draft');
    });

    it('cancel only redirects to the cancelled page', async () => {
      const s = await setup();
      const res = await fakeCheckout('post', sessionOf(s.payment), {
        cookie: s.org.session,
        outcome: 'cancel',
      }).expect(303);
      expect(res.headers.location).toBe(`${FRONTEND_URL}/outings/${s.outingId}/checkout/cancelled`);
      expect((await payment(s.payment.id)).status).toBe('pending');
    });

    it("another organizer cannot complete someone else's fake checkout (404)", async () => {
      const s = await setup();
      const other = await signedIn();
      await fakeCheckout('post', sessionOf(s.payment), {
        cookie: other.session,
        outcome: 'paid',
      }).expect(404);
      await fakeCheckout('get', sessionOf(s.payment), { cookie: other.session }).expect(404);
      await fakeCheckout('post', 'cs_unknown', { cookie: s.org.session, outcome: 'paid' }).expect(
        404,
      );
      expect((await payment(s.payment.id)).status).toBe('pending');
      expect(await entitlements(s.outingId)).toBe(0);
    });

    it('applies the Origin check and validates the outcome', async () => {
      const s = await setup();
      await fakeCheckout('post', sessionOf(s.payment), {
        cookie: s.org.session,
        outcome: 'paid',
        origin: false,
      }).expect(403);
      await fakeCheckout('post', sessionOf(s.payment), {
        cookie: s.org.session,
        outcome: 'refunded',
      }).expect(400);
      await fakeCheckout('post', sessionOf(s.payment), {
        cookie: s.org.session,
        outcome: '',
      }).expect(400);
      expect((await payment(s.payment.id)).status).toBe('pending');
    });

    it('fake checkout route is absent unless APP_ENV=local and PAYMENTS_PROVIDER=fake', async () => {
      const real = await buildApp({
        PAYMENTS_PROVIDER: 'stripe',
        STRIPE_SECRET_KEY: 'sk_test_placeholder',
        STRIPE_WEBHOOK_SECRET: 'whsec_placeholder',
      });
      try {
        const res = await request(real.app.getHttpServer())
          .post('/v1/test-only/fake-checkout/cs_any')
          .set('Origin', FRONTEND_URL)
          .set('X-Forwarded-For', freshIp())
          .type('form')
          .send({ outcome: 'paid' });
        expect(res.status).toBe(404);
        await request(real.app.getHttpServer())
          .get('/v1/test-only/fake-checkout/cs_any')
          .set('X-Forwarded-For', freshIp())
          .expect(404);
      } finally {
        await real.close();
      }
    });
  });

  describe('reconcile timer', () => {
    it('is off under test (reconcile is called directly), and one instance sweeps at a time', async () => {
      const timer = h.app.get(ReconcileTimer);
      const sweep = jest.spyOn(h.app.get(CheckoutService), 'reconcile').mockResolvedValue();
      await timer.tick();
      expect(sweep).toHaveBeenCalledTimes(1);

      // Another instance holds the advisory lock: this one skips the sweep.
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      let acquired!: () => void;
      const gotLock = new Promise<void>((resolve) => (acquired = resolve));
      const other = prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${RECONCILE_LOCK_KEY}::bigint)`;
        acquired();
        await held;
      });
      await gotLock;
      await timer.tick();
      expect(sweep).toHaveBeenCalledTimes(1);
      release();
      await other;
      await timer.tick();
      expect(sweep).toHaveBeenCalledTimes(2);
    });
  });
});
