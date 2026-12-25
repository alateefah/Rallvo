import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@rallvo/database';
import { randomUUID } from 'node:crypto';
import pino from 'pino';
import { pinoHttp } from 'pino-http';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { createApp } from '../src/app.setup';
import { hashToken, newToken } from '../src/auth/domain/tokens';
import { EMAIL_PROVIDER } from '../src/integrations/email/email-provider';
import { FakeEmailProvider } from '../src/integrations/email/fake-email.provider';
import { buildHttpLoggerOptions } from '../src/logging/logger-options';
import { HTTP_LOGGER } from '../src/logging/logging.constants';

const FRONTEND_URL = 'https://app.example.test';
const EXPIRED_MESSAGE = 'This link has expired. Request a new one.';
const LOCAL_ENV: Record<string, string> = {
  APP_ENV: 'local',
  ORGANIZER_APP_ENABLED: 'true',
  EMAIL_PROVIDER: 'fake',
  PAYMENTS_PROVIDER: 'fake',
  EMAIL_FROM: 'Rallvo <no-reply@example.test>',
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
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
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
const freshIp = () => `10.1.${Math.floor(++ipCounter / 250)}.${(ipCounter % 250) + 1}`;
const freshEmail = () => `person-${randomUUID()}@example.test`;
const tokenFromLink = (link: string) =>
  new URLSearchParams(new URL(link).hash.slice(1)).get('token') as string;
const setCookies = (res: { headers: object }): string[] =>
  [(res.headers as Record<string, string | string[] | undefined>)['set-cookie'] ?? []].flat();
const cookieValue = (res: { headers: object }) =>
  /rallvo_session=([^;]+)/.exec(setCookies(res)[0] ?? '')?.[1] as string;

describe('Auth (integration)', () => {
  const prisma = new PrismaClient();
  let h: Harness;

  beforeAll(async () => {
    h = await buildApp(LOCAL_ENV);
  });
  afterAll(async () => {
    await h.close();
    await prisma.$disconnect();
  });
  beforeEach(() => h.logs.splice(0));

  const send = (
    method: 'post' | 'get',
    path: string,
    opts: { body?: object; ip?: string; origin?: string | null; cookie?: string } = {},
  ) => {
    const req = request(h.app.getHttpServer())[method](path);
    req.set('X-Forwarded-For', opts.ip ?? freshIp());
    if (opts.origin !== null) req.set('Origin', opts.origin ?? FRONTEND_URL);
    if (opts.cookie) req.set('Cookie', `rallvo_session=${opts.cookie}`);
    return opts.body ? req.send(opts.body) : req;
  };
  const signIn = async (email: string, ip?: string) => {
    await send('post', '/v1/auth/sign-in', { body: { email }, ip }).expect(202);
    return tokenFromLink(h.fake.lastLinkTo(email) as string);
  };
  /** Signs a new organizer in; returns the raw session cookie value. */
  const signedIn = async (email = freshEmail()) => {
    const token = await signIn(email);
    const res = await send('post', '/v1/auth/verify', { body: { token, name: 'Test Organizer' } });
    expect(res.status).toBe(200);
    return { email, token, session: cookieValue(res) };
  };

  it('sign-in response is identical for known and unknown emails', async () => {
    const known = freshEmail();
    await signedIn(known);
    const a = await send('post', '/v1/auth/sign-in', { body: { email: known } }).expect(202);
    const b = await send('post', '/v1/auth/sign-in', { body: { email: freshEmail() } }).expect(202);
    expect(a.body).toEqual({ status: 'sent' });
    expect(b.body).toEqual(a.body);
    expect(setCookies(a)).toEqual([]);
    const link = h.fake.lastLinkTo(known) as string;
    expect(link).toMatch(new RegExp(`^${FRONTEND_URL}/sign-in/verify#token=[A-Za-z0-9_-]{43}$`));
  });

  it('rejects a malformed email with 400', async () => {
    await send('post', '/v1/auth/sign-in', { body: { email: 'nope' } }).expect(400);
  });

  it('new organizer: verify without name returns nameRequired and keeps the token usable', async () => {
    const email = freshEmail();
    const token = await signIn(email);
    const first = await send('post', '/v1/auth/verify', { body: { token } }).expect(200);
    expect(first.body).toEqual({ nameRequired: true });
    expect(setCookies(first)).toEqual([]);
    const row = await prisma.signInToken.findUnique({ where: { tokenHash: hashToken(token) } });
    expect(row?.consumedAt).toBeNull();
    expect(await prisma.organizer.findUnique({ where: { email } })).toBeNull();

    await send('post', '/v1/auth/verify', { body: { token, name: 'Mia' } }).expect(200);
  });

  it('verify with name creates the organizer, sets the cookie, and the link cannot be reused', async () => {
    const email = freshEmail();
    await send('post', '/v1/auth/sign-in', { body: { email: `  ${email.toUpperCase()} ` } }).expect(
      202,
    );
    const token = tokenFromLink(h.fake.lastLinkTo(email) as string);
    const res = await send('post', '/v1/auth/verify', {
      body: { token, name: '  Mia Test  ' },
    }).expect(200);
    expect(res.body).toEqual({
      organizer: { id: expect.any(String), name: 'Mia Test', email },
    });
    const session = cookieValue(res);
    expect(session).toBeTruthy();
    const organizer = await prisma.organizer.findUnique({ where: { email } });
    expect(organizer?.emailVerifiedAt).not.toBeNull();

    const me = await send('get', '/v1/auth/me', { cookie: session }).expect(200);
    expect(me.body).toEqual({ organizer: res.body.organizer });

    const reuse = await send('post', '/v1/auth/verify', { body: { token, name: 'Mia' } }).expect(
      400,
    );
    expect(reuse.body.message).toBe(EXPIRED_MESSAGE);
    expect(setCookies(reuse)).toEqual([]);
  });

  it('returning organizer: verify needs no name and ignores one', async () => {
    const { email } = await signedIn();
    const token = await signIn(email);
    const res = await send('post', '/v1/auth/verify', { body: { token } }).expect(200);
    expect(res.body.organizer.name).toBe('Test Organizer');
    expect(cookieValue(res)).toBeTruthy();
  });

  it('rejects an invalid name', async () => {
    const token = await signIn(freshEmail());
    await send('post', '/v1/auth/verify', { body: { token, name: 'x'.repeat(61) } }).expect(400);
    await send('post', '/v1/auth/verify', { body: { token, name: '   ' } }).expect(400);
  });

  it('expired, used and unknown tokens all return the same 400', async () => {
    const used = await signIn(freshEmail());
    await send('post', '/v1/auth/verify', { body: { token: used, name: 'A' } }).expect(200);

    const expired = newToken();
    await prisma.signInToken.create({
      data: {
        tokenHash: expired.hash,
        email: freshEmail(),
        expiresAt: new Date(Date.now() - 1000),
      },
    });

    const bodies = [];
    for (const token of [used, expired.raw, newToken().raw]) {
      const res = await send('post', '/v1/auth/verify', { body: { token, name: 'A' } }).expect(400);
      expect(setCookies(res)).toEqual([]);
      bodies.push({ statusCode: res.body.statusCode, message: res.body.message });
    }
    expect(bodies[0]).toEqual({ statusCode: 400, message: EXPIRED_MESSAGE });
    expect(bodies[1]).toEqual(bodies[0]);
    expect(bodies[2]).toEqual(bodies[0]);
  });

  it('an expired token for an unknown email does not reveal that it is new', async () => {
    const expired = newToken();
    await prisma.signInToken.create({
      data: { tokenHash: expired.hash, email: freshEmail(), expiresAt: new Date(Date.now() - 1) },
    });
    const res = await send('post', '/v1/auth/verify', { body: { token: expired.raw } }).expect(400);
    expect(res.body.message).toBe(EXPIRED_MESSAGE);
  });

  it('concurrent verifies of one token: exactly one succeeds', async () => {
    const token = await signIn(freshEmail());
    const results = await Promise.all(
      [1, 2, 3].map(() => send('post', '/v1/auth/verify', { body: { token, name: 'Race' } })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 400, 400]);
  });

  it('F6: two links for one new email verified at once both sign in, with one organizer', async () => {
    const email = freshEmail();
    const first = await signIn(email);
    const second = await signIn(email);
    const results = await Promise.all([
      send('post', '/v1/auth/verify', { body: { token: first, name: 'Tab One' } }),
      send('post', '/v1/auth/verify', { body: { token: second, name: 'Tab Two' } }),
    ]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    for (const r of results) expect(setCookies(r).join(';')).toContain('rallvo_session=');
    const rows = await prisma.organizer.findMany({ where: { email } });
    expect(rows).toHaveLength(1);
    expect(['Tab One', 'Tab Two']).toContain(rows[0]?.name);
    expect(rows[0]?.emailVerifiedAt).not.toBeNull();
    expect(await prisma.session.count({ where: { organizerId: rows[0]?.id } })).toBe(2);
  });

  it('token and session are stored only as hashes', async () => {
    const { email, token, session } = await signedIn();
    const tokens = await prisma.signInToken.findMany({ where: { email } });
    const sessions = await prisma.session.findMany({ where: { organizer: { email } } });
    expect(tokens).toHaveLength(1);
    expect(sessions).toHaveLength(1);
    expect(tokens[0]?.tokenHash).toBe(hashToken(token));
    expect(sessions[0]?.tokenHash).toBe(hashToken(session));
    expect(JSON.stringify([tokens, sessions])).not.toContain(token);
    expect(JSON.stringify([tokens, sessions])).not.toContain(session);
    expect(session).not.toBe(token);
  });

  it('logs never contain the raw token, the session, or the email', async () => {
    const email = freshEmail();
    const token = await signIn(email);
    const res = await send('post', '/v1/auth/verify', { body: { token, name: 'Logged' } }).expect(
      200,
    );
    const session = cookieValue(res);
    await send('get', '/v1/auth/me', { cookie: session }).expect(200);
    await send('post', '/v1/auth/verify', { body: { token } }).expect(400);
    await send('post', '/v1/auth/sign-out', { cookie: session }).expect(204);

    expect(h.logs.length).toBeGreaterThan(0);
    const all = JSON.stringify(h.logs);
    for (const secret of [token, session, email, email.split('@')[0] as string, 'Logged']) {
      expect(all).not.toContain(secret);
    }
  });

  it('sign-in is rate limited per email (5/15 min), ignoring case and spacing', async () => {
    const email = freshEmail();
    for (let i = 0; i < 5; i++) {
      const variant = i % 2 ? ` ${email.toUpperCase()} ` : email;
      await send('post', '/v1/auth/sign-in', { body: { email: variant } }).expect(202);
    }
    await send('post', '/v1/auth/sign-in', { body: { email } }).expect(429);
    // A different email from a fresh IP is unaffected.
    await send('post', '/v1/auth/sign-in', { body: { email: freshEmail() } }).expect(202);
  });

  it('sign-in is rate limited per IP (20/15 min)', async () => {
    const ip = freshIp();
    for (let i = 0; i < 20; i++) {
      await send('post', '/v1/auth/sign-in', { body: { email: freshEmail() }, ip }).expect(202);
    }
    await send('post', '/v1/auth/sign-in', { body: { email: freshEmail() }, ip }).expect(429);
    await send('post', '/v1/auth/sign-in', { body: { email: freshEmail() } }).expect(202);
  });

  it('requires a session for /me', async () => {
    await send('get', '/v1/auth/me').expect(401);
    await send('get', '/v1/auth/me', { cookie: newToken().raw }).expect(401);
  });

  it('sign-out invalidates the session server-side', async () => {
    const { session } = await signedIn();
    await send('get', '/v1/auth/me', { cookie: session }).expect(200);
    const out = await send('post', '/v1/auth/sign-out', { cookie: session }).expect(204);
    expect(setCookies(out)[0]).toMatch(/^rallvo_session=;/);
    expect(
      await prisma.session.findUnique({ where: { tokenHash: hashToken(session) } }),
    ).toBeNull();
    await send('get', '/v1/auth/me', { cookie: session }).expect(401);
    // Signing out again, or without a session, is harmless.
    await send('post', '/v1/auth/sign-out', { cookie: session }).expect(204);
    await send('post', '/v1/auth/sign-out').expect(204);
  });

  it('an expired session returns 401', async () => {
    const { session } = await signedIn();
    await prisma.session.update({
      where: { tokenHash: hashToken(session) },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await send('get', '/v1/auth/me', { cookie: session }).expect(401);
  });

  it('sliding refresh writes at most once per hour', async () => {
    const { session } = await signedIn();
    const where = { tokenHash: hashToken(session) };
    const stale = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await prisma.session.update({
      where,
      data: { lastSeenAt: stale, expiresAt: new Date(Date.now() + 60 * 60 * 1000) },
    });

    const slid = await send('get', '/v1/auth/me', { cookie: session }).expect(200);
    const refreshCookie = setCookies(slid)[0] as string;
    expect(refreshCookie).toContain(`rallvo_session=${session};`);
    expect(refreshCookie).toContain('HttpOnly');
    expect(refreshCookie).toContain('SameSite=Lax');
    expect(refreshCookie).toContain('Path=/');
    expect(refreshCookie).toContain(`Max-Age=${14 * 24 * 60 * 60}`);
    expect(refreshCookie).not.toMatch(/Secure|Domain/i);
    const first = await prisma.session.findUniqueOrThrow({ where });
    expect(first.lastSeenAt.getTime()).toBeGreaterThan(stale.getTime() + 60 * 60 * 1000);
    const fourteenDays = 14 * 24 * 60 * 60 * 1000;
    expect(first.expiresAt.getTime()).toBeGreaterThan(Date.now() + fourteenDays - 60_000);

    const within = await send('get', '/v1/auth/me', { cookie: session }).expect(200);
    expect(setCookies(within)).toEqual([]);
    const second = await prisma.session.findUniqueOrThrow({ where });
    expect(second.lastSeenAt).toEqual(first.lastSeenAt);
    expect(second.expiresAt).toEqual(first.expiresAt);
  });

  it('cookie flags: HttpOnly, SameSite=Lax, Path=/, no Secure locally, 14 days', async () => {
    const token = await signIn(freshEmail());
    const res = await send('post', '/v1/auth/verify', { body: { token, name: 'C' } }).expect(200);
    const cookie = setCookies(res)[0] as string;
    expect(cookie).toMatch(/^rallvo_session=[A-Za-z0-9_-]{43};/);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/');
    expect(cookie).toContain(`Max-Age=${14 * 24 * 60 * 60}`);
    expect(cookie).not.toMatch(/Secure/i);
    expect(cookie).not.toMatch(/Domain/i);
  });

  it('non-GET without matching Origin returns 403, including sign-in, verify and sign-out', async () => {
    const token = await signIn(freshEmail());
    const calls: [string, object | undefined][] = [
      ['/v1/auth/sign-in', { email: freshEmail() }],
      ['/v1/auth/verify', { token, name: 'X' }],
      ['/v1/auth/sign-out', undefined],
    ];
    for (const [path, body] of calls) {
      await send('post', path, { body, origin: null }).expect(403);
      await send('post', path, { body, origin: 'https://evil.example.test' }).expect(403);
    }
    // The refused verify did not consume the token.
    await send('post', '/v1/auth/verify', { body: { token, name: 'X' } }).expect(200);
    // GET needs no Origin.
    await send('get', '/v1/auth/me', { origin: null }).expect(401);
  });

  it('verify sets the cookie on the verifying request only', async () => {
    const email = freshEmail();
    const signInRes = await send('post', '/v1/auth/sign-in', { body: { email } }).expect(202);
    const token = tokenFromLink(h.fake.lastLinkTo(email) as string);
    const needsName = await send('post', '/v1/auth/verify', { body: { token } }).expect(200);
    const verified = await send('post', '/v1/auth/verify', { body: { token, name: 'O' } });
    const session = cookieValue(verified);
    const me = await send('get', '/v1/auth/me', { cookie: session }).expect(200);

    expect(setCookies(signInRes)).toEqual([]);
    expect(setCookies(needsName)).toEqual([]);
    expect(setCookies(verified)).toHaveLength(1);
    expect(setCookies(me)).toEqual([]);
  });
});

describe('Auth cookie in staging (integration)', () => {
  it('sets Secure when APP_ENV is not local', async () => {
    const h = await buildApp({
      ...LOCAL_ENV,
      APP_ENV: 'staging',
      EMAIL_PROVIDER: 'smtp',
      SMTP_URL: 'smtp://127.0.0.1:1',
      PAYMENTS_PROVIDER: 'stripe',
      STRIPE_SECRET_KEY: 'sk_test_example',
      STRIPE_WEBHOOK_SECRET: 'whsec_example',
      STRIPE_PRICE_GROUP_PASS: 'price_example',
      PUSH_PROVIDER: 'webpush',
      VAPID_PUBLIC_KEY: 'dummy-public-key',
      VAPID_PRIVATE_KEY: 'dummy-private-key',
      VAPID_SUBJECT: 'mailto:ops@example.test',
    });
    const prisma = new PrismaClient();
    try {
      const email = freshEmail();
      const http = () => request(h.app.getHttpServer());
      await http()
        .post('/v1/auth/sign-in')
        .set('Origin', FRONTEND_URL)
        .set('X-Forwarded-For', freshIp())
        .send({ email })
        .expect(202);
      const token = tokenFromLink(h.fake.lastLinkTo(email) as string);
      const res = await http()
        .post('/v1/auth/verify')
        .set('Origin', FRONTEND_URL)
        .send({ token, name: 'S' })
        .expect(200);
      const cookie = setCookies(res)[0] as string;
      expect(cookie).toContain('Secure');
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Lax');
    } finally {
      await prisma.$disconnect();
      await h.close();
    }
  });
});

describe('Auth behind the feature flag (integration)', () => {
  it('returns 404 for /v1/auth/* while ORGANIZER_APP_ENABLED is off', async () => {
    const h = await buildApp({ ...LOCAL_ENV, ORGANIZER_APP_ENABLED: 'false' });
    try {
      await request(h.app.getHttpServer()).get('/v1/auth/me').expect(404);
      await request(h.app.getHttpServer())
        .post('/v1/auth/sign-in')
        .set('Origin', FRONTEND_URL)
        .send({ email: freshEmail() })
        .expect(404);
    } finally {
      await h.close();
    }
  });
});

describe('Auth when the email provider fails (integration)', () => {
  it('returns the same generic 503 for known and unknown emails and logs no address', async () => {
    const failing = {
      send: async (msg: { to: string }) => {
        throw new Error(`550 rejected recipient <${msg.to}>`);
      },
    };
    const h = await buildApp(LOCAL_ENV, failing);
    const prisma = new PrismaClient();
    try {
      const known = freshEmail();
      await prisma.organizer.create({ data: { email: known, name: 'Known' } });
      const unknown = freshEmail();
      const bodies = [];
      for (const email of [known, unknown]) {
        const res = await request(h.app.getHttpServer())
          .post('/v1/auth/sign-in')
          .set('Origin', FRONTEND_URL)
          .set('X-Forwarded-For', freshIp())
          .send({ email })
          .expect(503);
        bodies.push({ statusCode: res.body.statusCode, message: res.body.message });
      }
      expect(bodies[0]).toEqual({
        statusCode: 503,
        // The global filter hides every 5xx message from clients.
        message: 'Internal server error',
      });
      expect(bodies[1]).toEqual(bodies[0]);
      const all = JSON.stringify(h.logs);
      expect(all).toContain('sign_in_email_failed');
      for (const email of [known, unknown]) {
        expect(all).not.toContain(email);
        expect(all).not.toContain(email.split('@')[0] as string);
      }
    } finally {
      await prisma.$disconnect();
      await h.close();
    }
  });
});
