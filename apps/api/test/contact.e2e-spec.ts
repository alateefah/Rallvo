import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@rallvo/database';
import * as Sentry from '@sentry/nestjs';
import { randomUUID } from 'node:crypto';
import pino from 'pino';
import { pinoHttp } from 'pino-http';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { createApp } from '../src/app.setup';
import { CONTACT_TOTAL_CAP } from '../src/contact/contact.constants';
import { WindowCap } from '../src/contact/domain/window-cap';
import { EMAIL_PROVIDER } from '../src/integrations/email/email-provider';
import { FakeEmailProvider } from '../src/integrations/email/fake-email.provider';
import { buildHttpLoggerOptions } from '../src/logging/logger-options';
import { HTTP_LOGGER } from '../src/logging/logging.constants';

jest.mock('@sentry/nestjs', () => ({
  ...jest.requireActual('@sentry/nestjs'),
  captureMessage: jest.fn(),
}));

const FRONTEND_URL = 'https://app.example.test';
const NOTIFY_TO = 'pilots@example.com';
const LIFTED_CAP = () => new WindowCap(1_000_000, 24 * 60 * 60 * 1000, () => new Date());
const BASE_ENV: Record<string, string> = {
  APP_ENV: 'local',
  ORGANIZER_APP_ENABLED: 'false',
  EMAIL_PROVIDER: 'fake',
  PAYMENTS_PROVIDER: 'fake',
  EMAIL_FROM: 'Rallvo <no-reply@example.test>',
  CONTACT_NOTIFY_TO: NOTIFY_TO,
  FRONTEND_URL,
  WEB_URL: FRONTEND_URL,
  TRUST_PROXY: '1',
};

interface Harness {
  app: INestApplication;
  fake: FakeEmailProvider;
  logs: Record<string, unknown>[];
  close: () => Promise<void>;
}

async function buildApp(
  env: Record<string, string>,
  provider?: { send: FakeEmailProvider['send'] },
  /** Replaces the shared daily cap; the main suites lift it so their request count never matters. */
  cap?: WindowCap,
): Promise<Harness> {
  const saved: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(env)) {
    saved[key] = process.env[key];
    process.env[key] = value;
  }
  const fake = new FakeEmailProvider();
  const logs: Record<string, unknown>[] = [];
  const sink = { write: (line: string) => logs.push(JSON.parse(line)) };
  const httpLogger = pinoHttp({
    ...buildHttpLoggerOptions({}),
    logger: pino({ level: 'info' }, sink as never),
  });
  const builder = Test.createTestingModule({ imports: [AppModule] });
  if (cap) builder.overrideProvider(CONTACT_TOTAL_CAP).useValue(cap);
  const moduleRef = await builder
    .overrideProvider(EMAIL_PROVIDER)
    .useValue(provider ?? fake)
    .overrideProvider(HTTP_LOGGER)
    .useValue(httpLogger)
    .compile();
  const app = await createApp(moduleRef);
  await app.init();
  return {
    app,
    fake,
    logs,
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

const validBody = (over: Record<string, unknown> = {}) => ({
  name: 'Test Person',
  email: freshEmail(),
  organisation: 'Splash Bay',
  message: 'We run a lake park.',
  ...over,
});

function poster(h: () => Harness) {
  return (body?: unknown, opts: { ip?: string; origin?: string | null; path?: string } = {}) => {
    const req = request(h().app.getHttpServer()).post(opts.path ?? '/v1/contact');
    req.set('X-Forwarded-For', opts.ip ?? freshIp());
    if (opts.origin !== null) req.set('Origin', opts.origin ?? FRONTEND_URL);
    return body === undefined ? req : req.send(body as object);
  };
}

describe('Contact (integration)', () => {
  const prisma = new PrismaClient();
  let h: Harness;
  const post = poster(() => h);
  const count = () => prisma.contactRequest.count();

  beforeAll(async () => {
    h = await buildApp(BASE_ENV, undefined, LIFTED_CAP());
  });
  afterAll(async () => {
    await h.close();
    await prisma.$disconnect();
  });
  beforeEach(async () => {
    h.logs.splice(0);
    h.fake.sent.splice(0);
    await prisma.contactRequest.deleteMany();
  });
  beforeEach(() => jest.mocked(Sentry.captureMessage).mockClear());
  afterEach(() => jest.restoreAllMocks());

  it('stores one row and sends one plain-text notification, with the organizer app off', async () => {
    const res = await post(validBody({ email: ' Pilot@Example.com ' })).expect(202);
    expect(res.body).toEqual({ status: 'received' });
    const rows = await prisma.contactRequest.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ email: 'pilot@example.com', name: 'Test Person' });
    expect(rows[0]?.notifiedAt).not.toBeNull();
    expect(h.fake.sent).toHaveLength(1);
    const msg = h.fake.sent[0];
    expect(msg).toMatchObject({ to: NOTIFY_TO, replyTo: 'pilot@example.com' });
    expect(msg?.html).toBeUndefined();
  });

  it('markup in name and message arrives as literal text', async () => {
    await post(validBody({ name: '<b>Ann</b>', message: '<script>alert(1)</script>' })).expect(202);
    const msg = h.fake.sent[0];
    expect(msg?.html).toBeUndefined();
    expect(msg?.text).toContain('Name: <b>Ann</b>');
    expect(msg?.text).toContain('<script>alert(1)</script>');
  });

  it('CR/LF in name and organisation become spaces', async () => {
    await post(validBody({ name: 'Ann\r\nBcc: x@example.com', organisation: 'Bay\nPark' })).expect(
      202,
    );
    const text = h.fake.sent[0]?.text ?? '';
    expect(text).toContain('Name: Ann Bcc: x@example.com');
    expect(text).toContain('Organisation: Bay Park');
  });

  it.each([
    [{ name: '' }, 'name', 'Enter your name.'],
    [{ email: '' }, 'email', 'Enter your email so we can reply.'],
    [{ email: 'nope' }, 'email', 'Enter a valid email address.'],
    [{ organisation: '' }, 'organisation', 'Enter your resort or attraction.'],
    [{ name: 'a'.repeat(81) }, 'name', 'Use 80 characters or fewer.'],
    [{ message: 'a'.repeat(2001) }, 'message', 'Use 2000 characters or fewer.'],
  ])('validation 400s carry per-field messages: %j', async (over, field, message) => {
    const res = await post(validBody(over)).expect(400);
    expect(res.body).toMatchObject({
      statusCode: 400,
      message: 'Check the highlighted fields.',
      fields: { [field]: message },
      path: '/v1/contact',
    });
    expect(res.body.requestId).toBeDefined();
    expect(res.body.timestamp).toBeDefined();
    expect(await count()).toBe(0);
    expect(h.fake.sent).toHaveLength(0);
  });

  it('non-object bodies and unknown keys return 400, never 500', async () => {
    for (const raw of ['"x"', 'null', '42', '[]']) {
      await request(h.app.getHttpServer())
        .post('/v1/contact')
        .set('X-Forwarded-For', freshIp())
        .set('Origin', FRONTEND_URL)
        .set('Content-Type', 'application/json')
        .send(raw)
        .expect(400);
    }
    const res = await post(validBody({ extra: 1 })).expect(400);
    expect(res.body.fields).toBeUndefined();
    await post().expect(400);
    expect(await count()).toBe(0);
  });

  it.each(['name', 'email', 'organisation', 'message'])(
    'non-string %s returns 400, never 500',
    async (field) => {
      for (const value of [42, {}, ['a'], null]) {
        const res = await post(validBody({ [field]: value }));
        if (field === 'message' && value === null) expect(res.status).toBe(202);
        else expect(res.status).toBe(400);
      }
    },
  );

  it('honeypot hits send no Sentry event: a structured log line only', async () => {
    const spy = jest.mocked(Sentry.captureMessage);
    await post({ ...validBody(), website: 'http://spam.example.com' }).expect(202);
    expect(spy).not.toHaveBeenCalled();
    const line = h.logs.find((l) => JSON.stringify(l).includes('contact_honeypot'));
    expect(line).toBeDefined();
    expect(JSON.stringify(h.logs)).not.toContain('Test Person');
    expect(JSON.stringify(h.logs)).not.toContain('spam.example.com');
  });

  it('a filled honeypot returns 202 and stores and sends nothing, even with invalid fields', async () => {
    const res = await post({ website: 'x' }).expect(202);
    expect(res.body).toEqual({ status: 'received' });
    expect(await count()).toBe(0);
    expect(h.fake.sent).toHaveLength(0);
    expect(JSON.stringify(h.logs)).toContain('contact_honeypot');
  });

  it('limits: 5 per IP per hour', async () => {
    const ip = freshIp();
    for (let i = 0; i < 5; i++) await post(validBody(), { ip }).expect(202);
    await post(validBody(), { ip }).expect(429);
  });

  it('limits: 3 per email per day', async () => {
    const email = freshEmail();
    for (let i = 0; i < 3; i++) await post(validBody({ email })).expect(202);
    await post(validBody({ email })).expect(429);
  });

  it('wrong or missing Origin returns 403', async () => {
    await post(validBody(), { origin: 'https://evil.example.com' }).expect(403);
    await post(validBody(), { origin: null }).expect(403);
    expect(await count()).toBe(0);
  });

  it('CORS preflight is allowed only for FRONTEND_URL', async () => {
    const preflight = (origin: string) =>
      request(h.app.getHttpServer())
        .options('/v1/contact')
        .set('Origin', origin)
        .set('Access-Control-Request-Method', 'POST')
        .set('Access-Control-Request-Headers', 'content-type');
    const ok = await preflight(FRONTEND_URL);
    expect(ok.status).toBe(204);
    expect(ok.headers['access-control-allow-origin']).toBe(FRONTEND_URL);
    const bad = await preflight('https://evil.example.com');
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('Contact notification failure (integration)', () => {
  const prisma = new PrismaClient();
  let h: Harness;
  const post = poster(() => h);

  beforeAll(async () => {
    h = await buildApp(BASE_ENV, {
      send: async () => {
        throw new Error('550 <pilot@example.com> rejected');
      },
    });
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => {
    await h.close();
    await prisma.$disconnect();
  });

  it('still answers 202, keeps the row with notifiedAt null, and logs no name or email', async () => {
    await prisma.contactRequest.deleteMany();
    const spy = jest.mocked(Sentry.captureMessage);
    spy.mockClear();
    const out: string[] = [];
    jest.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      out.push(String(chunk));
      return true;
    });
    await post(
      validBody({ name: 'Zed Zebra', email: 'zed@example.com', organisation: 'Zebra Falls' }),
    ).expect(202);
    const [row] = await prisma.contactRequest.findMany();
    expect(row?.notifiedAt).toBeNull();
    expect(spy).toHaveBeenCalledWith('Contact notification failed', {
      level: 'error',
      extra: { contactRequestId: row?.id },
    });
    const logs = JSON.stringify(h.logs) + out.join('');
    for (const secret of ['Zed Zebra', 'zed@example.com', 'Zebra Falls', 'We run a lake park']) {
      expect(logs).not.toContain(secret);
    }
  });
});

describe('Contact overall cap (integration)', () => {
  const prisma = new PrismaClient();
  let h: Harness;
  const post = poster(() => h);

  beforeAll(async () => {
    h = await buildApp(BASE_ENV); // the real 50 per day cap
    await prisma.contactRequest.deleteMany();
  });
  afterAll(async () => {
    await h.close();
    await prisma.$disconnect();
  });

  it('honeypot hits and invalid bodies never use the cap; the 51st stored enquiry gets 429', async () => {
    for (let i = 0; i < 55; i++) {
      await post({ ...validBody(), website: 'http://spam.example.com' }).expect(202);
    }
    for (let i = 0; i < 55; i++) await post(validBody({ name: '' })).expect(400);
    // Fresh IP and email each time: only the shared cap can stop these.
    for (let i = 0; i < 50; i++) await post(validBody()).expect(202);
    const res = await post(validBody()).expect(429);
    expect(res.body).toMatchObject({ statusCode: 429, path: '/v1/contact' });
    expect(await prisma.contactRequest.count()).toBe(50);
  });

  it('does not touch sign-in', async () => {
    await request(h.app.getHttpServer())
      .post('/v1/auth/sign-in')
      .set('X-Forwarded-For', freshIp())
      .set('Origin', FRONTEND_URL)
      .send({ email: freshEmail() })
      .expect((res) => expect(res.status).not.toBe(429));
  });
});

describe('Contact limits do not change sign-in limits (integration)', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await buildApp({ ...BASE_ENV, ORGANIZER_APP_ENABLED: 'true' });
  });
  afterAll(() => h.close());

  it('a contact-limited IP can still request a sign-in link', async () => {
    const ip = freshIp();
    const contact = poster(() => h);
    for (let i = 0; i < 5; i++) await contact(validBody(), { ip }).expect(202);
    await contact(validBody(), { ip }).expect(429);
    await request(h.app.getHttpServer())
      .post('/v1/auth/sign-in')
      .set('X-Forwarded-For', ip)
      .set('Origin', FRONTEND_URL)
      .send({ email: freshEmail() })
      .expect(202);
  });
});
