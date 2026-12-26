import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@rallvo/database';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { createApp } from '../src/app.setup';
import { CLOCK } from '../src/common/clock';
import { EMAIL_PROVIDER } from '../src/integrations/email/email-provider';
import { FakeEmailProvider } from '../src/integrations/email/fake-email.provider';

const FRONTEND_URL = 'https://app.example.test';
const BASE_ENV: Record<string, string> = {
  APP_ENV: 'local',
  ORGANIZER_APP_ENABLED: 'true',
  EMAIL_PROVIDER: 'fake',
  PAYMENTS_PROVIDER: 'fake',
  EMAIL_FROM: 'Rallvo <no-reply@example.test>',
  FRONTEND_URL,
  WEB_URL: FRONTEND_URL,
  TRUST_PROXY: '1',
};
/** The fake "now" every test runs at. */
const T0 = new Date('2030-06-01T12:00:00Z');
const HOUR = 3_600_000;

interface Harness {
  app: INestApplication;
  fake: FakeEmailProvider;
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
  const fake = new FakeEmailProvider();
  const clock = { now: new Date(T0) };
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(EMAIL_PROVIDER)
    .useValue(fake)
    .overrideProvider(CLOCK)
    .useValue(() => new Date(clock.now))
    .compile();
  const app = await createApp(moduleRef);
  await app.init();
  return {
    app,
    fake,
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
const freshIp = () => `10.2.${Math.floor(++ipCounter / 250)}.${(ipCounter % 250) + 1}`;
const freshEmail = () => `person-${randomUUID()}@example.test`;
const local = (date: Date) => date.toISOString().slice(0, 16);
/** A valid UTC schedule `startHours` after T0 lasting `hours`. */
const schedule = (startHours = 48, hours = 6) => ({
  timeZone: 'UTC',
  startLocal: local(new Date(T0.getTime() + startHours * HOUR)),
  endLocal: local(new Date(T0.getTime() + (startHours + hours) * HOUR)),
});
const validBody = (extra: object = {}) => ({ name: 'Park day', ...schedule(), ...extra });

function client(h: Harness) {
  const send = (
    method: 'post' | 'get' | 'patch' | 'delete',
    path: string,
    opts: { body?: object; cookie?: string } = {},
  ) => {
    const req = request(h.app.getHttpServer())[method](path);
    req.set('X-Forwarded-For', freshIp());
    if (method !== 'get') req.set('Origin', FRONTEND_URL);
    if (opts.cookie) req.set('Cookie', `rallvo_session=${opts.cookie}`);
    return opts.body ? req.send(opts.body) : req;
  };
  const signedIn = async () => {
    const email = freshEmail();
    await send('post', '/v1/auth/sign-in', { body: { email } }).expect(202);
    const link = h.fake.lastLinkTo(email) as string;
    const token = new URLSearchParams(new URL(link).hash.slice(1)).get('token');
    const res = await send('post', '/v1/auth/verify', { body: { token, name: 'Test Organizer' } });
    const raw = res.headers['set-cookie'] as unknown as string[];
    const session = /rallvo_session=([^;]+)/.exec(raw[0] ?? '')?.[1] as string;
    return { session, id: (res.body as { organizer: { id: string } }).organizer.id };
  };
  const create = (cookie: string, body: object = validBody()) =>
    send('post', '/v1/outings', { body, cookie });
  return { send, signedIn, create };
}

describe('Outings (integration)', () => {
  const prisma = new PrismaClient();
  let h: Harness;
  let c: ReturnType<typeof client>;

  beforeAll(async () => {
    h = await buildApp({});
    c = client(h);
  });
  afterAll(async () => {
    await h.close();
    await prisma.$disconnect();
  });
  beforeEach(() => {
    h.clock.now = new Date(T0);
  });

  /** Inserts outings straight into the database (bypassing the API) for cap and state setups. */
  const seed = (
    organizerId: string,
    count: number,
    over: { status?: 'draft' | 'scheduled'; startHours?: number } = {},
  ) =>
    prisma.outing.createMany({
      data: Array.from({ length: count }, (_, i) => ({
        organizerId,
        name: `Seed ${i}`,
        timeZone: 'UTC',
        status: over.status ?? 'draft',
        startsAt: new Date(T0.getTime() + ((over.startHours ?? 48) + i) * HOUR),
        endsAt: new Date(T0.getTime() + ((over.startHours ?? 48) + i + 2) * HOUR),
      })),
    });
  const addPayment = (
    outingId: string,
    purchaserId: string,
    status: 'pending' | 'paid',
    extra: { reviewReason?: string } = {},
  ) =>
    prisma.payment.create({
      data: {
        productCode: 'GROUP_PASS_7D',
        livemode: false,
        amountMinor: 1499,
        currency: 'CAD',
        status,
        outingId,
        purchaserId,
        scheduleStartsAt: T0,
        scheduleEndsAt: T0,
        checkoutExpiresAt: status === 'pending' ? new Date(T0.getTime() + HOUR) : null,
        ...extra,
      },
    });

  it('creates a draft outing and returns the full response shape', async () => {
    const { session } = await c.signedIn();
    const res = await c
      .create(
        session,
        validBody({ name: '  Park day  ', destination: 'Riverside Park', venueContact: '555' }),
      )
      .expect(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      name: 'Park day',
      timeZone: 'UTC',
      startsAt: new Date(T0.getTime() + 48 * HOUR).toISOString(),
      endsAt: new Date(T0.getTime() + 54 * HOUR).toISOString(),
      destination: 'Riverside Park',
      venueContact: '555',
      status: 'draft',
      isPaid: false,
      hasEntitlement: false,
      hasOpenCheckout: false,
      underReview: false,
      payments: [],
      endedAt: null,
      closedAt: null,
      reportState: 'none',
      reportAvailableUntil: null,
      reportDeletedAt: null,
    });
    const list = await c.send('get', '/v1/outings', { cookie: session }).expect(200);
    expect(list.body).toHaveLength(1);
  });

  it('rejects bad input with 400', async () => {
    const { session } = await c.signedIn();
    await c.create(session, validBody({ name: '   ' })).expect(400);
    await c.create(session, validBody({ name: 'x'.repeat(81) })).expect(400);
    await c.create(session, validBody({ destination: 'x'.repeat(201) })).expect(400);
    await c.create(session, validBody({ venueContact: 'x'.repeat(201) })).expect(400);
    await c.create(session, validBody({ extra: 1 })).expect(400);
  });

  describe('schedule errors carry their code', () => {
    const cases: Array<[string, object, string, string | undefined]> = [
      ['invalid_time_zone', { timeZone: 'Mars/Base' }, 'invalid_time_zone', undefined],
      ['offset time zone', { timeZone: '+05:00' }, 'invalid_time_zone', undefined],
      [
        'nonexistent_local_time',
        {
          timeZone: 'America/Toronto',
          startLocal: '2030-03-10T02:30',
          endLocal: '2030-03-10T05:00',
        },
        'nonexistent_local_time',
        'start',
      ],
      ['invalid_local_time', { startLocal: 'soon' }, 'invalid_local_time', 'start'],
      [
        'end_not_after_start',
        { endLocal: schedule().startLocal },
        'end_not_after_start',
        undefined,
      ],
      ['too_long', schedule(48, 169), 'too_long', undefined],
      ['start_too_soon', schedule(0.05, 2), 'start_too_soon', undefined],
    ];
    it.each(cases)('%s', async (_label, over, code, field) => {
      const { session } = await c.signedIn();
      const res = await c.create(session, validBody(over)).expect(400);
      expect(res.body.code).toBe(code);
      expect(res.body.field).toBe(field);
    });
  });

  it('requires a session (401) and hides other organizers outings (404)', async () => {
    await c.send('get', '/v1/outings').expect(401);
    await c.send('post', '/v1/outings', { body: validBody() }).expect(401);
    const a = await c.signedIn();
    const b = await c.signedIn();
    const outing = (await c.create(a.session).expect(201)).body;
    const url = `/v1/outings/${outing.id}`;
    await c.send('get', url, { cookie: a.session }).expect(200);
    await c.send('get', url, { cookie: b.session }).expect(404);
    await c.send('patch', url, { cookie: b.session, body: { name: 'Mine now' } }).expect(404);
    await c.send('delete', url, { cookie: b.session }).expect(404);
    const bList = await c.send('get', '/v1/outings', { cookie: b.session }).expect(200);
    expect(bList.body).toEqual([]);
    const still = await c.send('get', url, { cookie: a.session }).expect(200);
    expect(still.body.name).toBe('Park day');
  });

  it('edits a draft, including its schedule', async () => {
    const { session } = await c.signedIn();
    const outing = (await c.create(session).expect(201)).body;
    const res = await c
      .send('patch', `/v1/outings/${outing.id}`, {
        cookie: session,
        body: { name: 'Zoo trip', destination: null, ...schedule(72, 3) },
      })
      .expect(200);
    expect(res.body.name).toBe('Zoo trip');
    expect(res.body.startsAt).toBe(new Date(T0.getTime() + 72 * HOUR).toISOString());
  });

  it('PATCH reports schedule errors with their code', async () => {
    const { session } = await c.signedIn();
    const outing = (await c.create(session).expect(201)).body;
    const res = await c
      .send('patch', `/v1/outings/${outing.id}`, {
        cookie: session,
        body: { ...schedule(), endLocal: schedule().startLocal },
      })
      .expect(400);
    expect(res.body.code).toBe('end_not_after_start');
  });

  it('refuses edits while payment_pending', async () => {
    const { session, id } = await c.signedIn();
    const outing = (await c.create(session).expect(201)).body;
    await prisma.outing.update({ where: { id: outing.id }, data: { status: 'payment_pending' } });
    await addPayment(outing.id, id, 'pending');
    const res = await c
      .send('patch', `/v1/outings/${outing.id}`, { cookie: session, body: { name: 'New' } })
      .expect(409);
    expect(res.body.code).toBe('payment_pending');
    await c.send('delete', `/v1/outings/${outing.id}`, { cookie: session }).expect(409);
    const got = await c.send('get', `/v1/outings/${outing.id}`, { cookie: session }).expect(200);
    expect(got.body.status).toBe('payment_pending');
    expect(got.body.hasOpenCheckout).toBe(true);
    expect(got.body.payments).toEqual([
      expect.objectContaining({ status: 'pending', reviewReason: null }),
    ]);
  });

  it('paid outing: dates are locked, name is editable', async () => {
    const { session, id } = await c.signedIn();
    const outing = (await c.create(session).expect(201)).body;
    await prisma.outing.update({ where: { id: outing.id }, data: { status: 'scheduled' } });
    await addPayment(outing.id, id, 'paid', { reviewReason: 'dispute_check' });
    const url = `/v1/outings/${outing.id}`;
    const locked = await c
      .send('patch', url, { cookie: session, body: schedule(72, 3) })
      .expect(409);
    expect(locked.body.code).toBe('dates_locked');
    const ok = await c
      .send('patch', url, { cookie: session, body: { name: 'Renamed' } })
      .expect(200);
    expect(ok.body).toEqual(
      expect.objectContaining({
        name: 'Renamed',
        status: 'scheduled',
        isPaid: true,
        underReview: true,
      }),
    );
    await c.send('delete', url, { cookie: session }).expect(409);
  });

  it('active outing: only destination and venue contact change', async () => {
    const { session, id } = await c.signedIn();
    const outing = (await c.create(session).expect(201)).body;
    await prisma.outing.update({ where: { id: outing.id }, data: { status: 'scheduled' } });
    await addPayment(outing.id, id, 'paid');
    h.clock.now = new Date(T0.getTime() + 49 * HOUR);
    const url = `/v1/outings/${outing.id}`;
    const res = await c
      .send('patch', url, { cookie: session, body: { destination: 'Lake', venueContact: 'Ana' } })
      .expect(200);
    expect(res.body).toEqual(
      expect.objectContaining({ status: 'active', destination: 'Lake', venueContact: 'Ana' }),
    );
    const name = await c
      .send('patch', url, { cookie: session, body: { name: 'Nope' } })
      .expect(409);
    expect(name.body.code).toBe('field_locked');
    const dates = await c.send('patch', url, { cookie: session, body: schedule() }).expect(409);
    expect(dates.body.code).toBe('dates_locked');
  });

  it('caps future unpaid outings at 10; past drafts do not count; deleting frees a slot', async () => {
    const { session, id } = await c.signedIn();
    await seed(id, 1, { startHours: -10 }); // past draft: not counted
    for (let i = 0; i < 10; i++) await c.create(session).expect(201);
    const res = await c.create(session).expect(429);
    expect(res.body.code).toBe('too_many_unpaid');
    const list = (await c.send('get', '/v1/outings', { cookie: session }).expect(200)).body;
    await c
      .send('delete', `/v1/outings/${list[list.length - 1].id}`, { cookie: session })
      .expect(204);
    await c.create(session).expect(201);
  });

  it('PATCH cannot move a past draft into the future past the cap', async () => {
    const { session, id } = await c.signedIn();
    for (let i = 0; i < 10; i++) await c.create(session).expect(201);
    await seed(id, 1, { startHours: -10 });
    const past = await prisma.outing.findFirstOrThrow({
      where: { organizerId: id, startsAt: { lt: T0 } },
    });
    const res = await c
      .send('patch', `/v1/outings/${past.id}`, { cookie: session, body: schedule(72, 3) })
      .expect(429);
    expect(res.body.code).toBe('too_many_unpaid');
    const after = await prisma.outing.findUniqueOrThrow({ where: { id: past.id } });
    expect(after.startsAt).toEqual(past.startsAt);
    // A name-only edit of the past draft is not a schedule change and still works.
    await c
      .send('patch', `/v1/outings/${past.id}`, { cookie: session, body: { name: 'Old' } })
      .expect(200);
  });

  it('concurrent PATCHes cannot push past drafts over the cap together', async () => {
    const { session, id } = await c.signedIn();
    for (let i = 0; i < 9; i++) await c.create(session).expect(201);
    await seed(id, 2, { startHours: -10 });
    const past = await prisma.outing.findMany({
      where: { organizerId: id, startsAt: { lt: T0 } },
    });
    expect(past).toHaveLength(2);
    const results = await Promise.all(
      past.map((p) =>
        c.send('patch', `/v1/outings/${p.id}`, { cookie: session, body: schedule(72, 3) }),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 429]);
    const future = await prisma.outing.count({
      where: { organizerId: id, status: 'draft', startsAt: { gt: T0 } },
    });
    expect(future).toBe(10);
  });

  it('PATCH of an already-counted future draft still works at the cap', async () => {
    const { session } = await c.signedIn();
    const made = [];
    for (let i = 0; i < 10; i++) made.push((await c.create(session).expect(201)).body);
    await c
      .send('patch', `/v1/outings/${made[0].id}`, { cookie: session, body: schedule(100, 3) })
      .expect(200);
  });

  it('PATCH moving a past draft into the future succeeds under the cap', async () => {
    const { session, id } = await c.signedIn();
    await seed(id, 1, { startHours: -10 });
    const past = await prisma.outing.findFirstOrThrow({ where: { organizerId: id } });
    await c
      .send('patch', `/v1/outings/${past.id}`, { cookie: session, body: schedule(72, 3) })
      .expect(200);
  });

  it('PATCH rejects null for non-nullable fields with 400', async () => {
    const { session } = await c.signedIn();
    const outing = (await c.create(session).expect(201)).body;
    const url = `/v1/outings/${outing.id}`;
    for (const field of ['name', 'timeZone', 'startLocal', 'endLocal']) {
      await c.send('patch', url, { cookie: session, body: { [field]: null } }).expect(400);
    }
    const still = await c.send('get', url, { cookie: session }).expect(200);
    expect(still.body.name).toBe('Park day');
  });

  it('concurrent creates cannot exceed the cap', async () => {
    const { session, id } = await c.signedIn();
    await seed(id, 8);
    const results = await Promise.all(Array.from({ length: 5 }, () => c.create(session)));
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 201, 429, 429, 429]);
    expect(await prisma.outing.count({ where: { organizerId: id } })).toBe(10);
  });

  it('a deleted outing is 404 for its owner and gone from the list', async () => {
    const { session } = await c.signedIn();
    const outing = (await c.create(session).expect(201)).body;
    await c.send('delete', `/v1/outings/${outing.id}`, { cookie: session }).expect(204);
    await c.send('get', `/v1/outings/${outing.id}`, { cookie: session }).expect(404);
    await c
      .send('patch', `/v1/outings/${outing.id}`, { cookie: session, body: { name: 'x' } })
      .expect(404);
    await c.send('delete', `/v1/outings/${outing.id}`, { cookie: session }).expect(404);
    const list = await c.send('get', '/v1/outings', { cookie: session }).expect(200);
    expect(list.body).toEqual([]);
    const row = await prisma.outing.findUnique({ where: { id: outing.id } });
    expect(row?.status).toBe('canceled');
  });

  it('outing creation is rate limited per organizer, even when drafts are deleted', async () => {
    const limited = await buildApp({ OUTING_CREATES_PER_HOUR: '3' });
    try {
      const lc = client(limited);
      const { session } = await lc.signedIn();
      for (let i = 0; i < 3; i++) {
        const made = await lc.create(session).expect(201);
        await lc.send('delete', `/v1/outings/${made.body.id}`, { cookie: session }).expect(204);
      }
      const res = await lc.create(session).expect(429);
      expect(res.body.code).toBe('rate_limited');
      // Another organizer is unaffected; the window moves on with time.
      const other = await lc.signedIn();
      await lc.create(other.session).expect(201);
      limited.clock.now = new Date(T0.getTime() + 61 * 60_000);
      await lc.create(session, validBody(schedule(120))).expect(201);
    } finally {
      await limited.close();
    }
  });

  it('returns 404 when the organizer app flag is off', async () => {
    const off = await buildApp({ ORGANIZER_APP_ENABLED: 'false' });
    try {
      await client(off).send('get', '/v1/outings').expect(404);
      await client(off).send('post', '/v1/outings', { body: validBody() }).expect(404);
    } finally {
      await off.close();
    }
  });
});
