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
import { FakePushProvider } from '../src/integrations/push/fake-push.provider';
import { PUSH_PROVIDER } from '../src/integrations/push/push-provider';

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
const T0 = new Date('2030-06-01T12:00:00Z');
const HOUR = 3_600_000;

/** A fake push provider that can run something while a send is in flight (after tx 1 committed). */
class HookPushProvider extends FakePushProvider {
  onSend: (() => Promise<void>) | null = null;
  override async send(...args: Parameters<FakePushProvider['send']>) {
    const hook = this.onSend;
    this.onSend = null;
    if (hook) await hook();
    return super.send(...args);
  }
}

interface Harness {
  app: INestApplication;
  fake: FakeEmailProvider;
  push: HookPushProvider;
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
  const push = new HookPushProvider();
  const clock = { now: new Date(T0) };
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(EMAIL_PROVIDER)
    .useValue(fake)
    .overrideProvider(PUSH_PROVIDER)
    .useValue(push)
    .overrideProvider(CLOCK)
    .useValue(() => new Date(clock.now))
    .compile();
  const app = await createApp(moduleRef);
  await app.init();
  return {
    app,
    fake,
    push,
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
  startLocal: local(new Date(T0.getTime() + startHours * HOUR)),
  endLocal: local(new Date(T0.getTime() + (startHours + hours) * HOUR)),
});

type Method = 'post' | 'get' | 'patch' | 'delete' | 'put';
interface Auth {
  session?: string;
  guest?: { outingId: string; raw: string };
}

const cookieOf = (res: request.Response, outingId: string): string | null => {
  const raw = (res.headers['set-cookie'] ?? []) as unknown as string[];
  const hit = raw.find((c) => c.startsWith(`rallvo_guest_${outingId}=`));
  return hit ?? null;
};
const rawOf = (setCookie: string) => /=([^;]*)/.exec(setCookie)?.[1] as string;

const P256DH = 'B'.repeat(87);
const AUTH = 'a_-0'.repeat(5) + 'xy';
const endpointN = (n: number) => `https://fcm.googleapis.com/fcm/send/${n}`;
const subBody = (endpoint: string) => ({ endpoint, keys: { p256dh: P256DH, auth: AUTH } });

describe('Notifications (integration)', () => {
  const prisma = new PrismaClient();
  let h: Harness;

  beforeAll(async () => {
    h = await buildApp({});
  });
  afterAll(async () => {
    await h.close();
    await prisma.$disconnect();
  });
  beforeEach(() => {
    h.clock.now = new Date(T0);
    h.push.sent.length = 0;
    h.push.onSend = null;
  });

  const sendTo = (
    app: INestApplication,
    method: Method,
    path: string,
    auth: Auth = {},
    body?: object,
    ip: string = freshIp(),
  ) => {
    const req = request(app.getHttpServer())[method](path);
    req.set('X-Forwarded-For', ip);
    if (method !== 'get') req.set('Origin', FRONTEND_URL);
    const cookies: string[] = [];
    if (auth.session) cookies.push(`rallvo_session=${auth.session}`);
    if (auth.guest) cookies.push(`rallvo_guest_${auth.guest.outingId}=${auth.guest.raw}`);
    if (cookies.length) req.set('Cookie', cookies.join('; '));
    return body ? req.send(body) : req;
  };
  const send = (method: Method, path: string, auth: Auth = {}, body?: object) =>
    sendTo(h.app, method, path, auth, body);

  const signedIn = async () => {
    const email = `person-${randomUUID()}@example.test`;
    await send('post', '/v1/auth/sign-in', {}, { email }).expect(202);
    const link = h.fake.lastLinkTo(email) as string;
    const token = new URLSearchParams(new URL(link).hash.slice(1)).get('token');
    const res = await send('post', '/v1/auth/verify', {}, { token, name: 'Test Organizer' });
    const raw = res.headers['set-cookie'] as unknown as string[];
    return { session: /rallvo_session=([^;]+)/.exec(raw[0] ?? '')?.[1] as string };
  };

  const setup = async (paid = true) => {
    const { session } = await signedIn();
    const res = await send(
      'post',
      '/v1/outings',
      { session },
      { name: 'Secret party', ...schedule() },
    ).expect(201);
    const outingId = (res.body as { id: string }).id;
    let token = '';
    if (paid) {
      await prisma.entitlement.create({
        data: {
          outingId,
          productCode: 'GROUP_PASS_7D',
          source: 'complimentary',
          sourceRef: randomUUID(),
          startsAt: T0,
          endsAt: new Date(T0.getTime() + 7 * 24 * HOUR),
        },
      });
      const inv = await send('post', `/v1/outings/${outingId}/invitation`, { session }).expect(201);
      token = (inv.body as { invitation: { token: string } }).invitation.token;
    }
    return { session, outingId, org: { session } as Auth, token };
  };

  const joinAs = async (
    outingId: string,
    token: string,
    org: Auth,
    approve = true,
    name = 'Sam',
  ) => {
    const res = await send('post', '/v1/invitations/join', {}, { token, displayName: name }).expect(
      201,
    );
    const guest: Auth = { guest: { outingId, raw: rawOf(cookieOf(res, outingId) as string) } };
    const member = await prisma.member.findFirstOrThrow({
      where: { outingId, displayName: name },
      orderBy: { requestedAt: 'desc' },
    });
    if (approve) {
      await send('post', `/v1/outings/${outingId}/members/${member.id}/approve`, org).expect(201);
    }
    return { guest, memberId: member.id };
  };

  const gPath = (id: string, leaf: string) => `/v1/guest/outings/${id}/notifications/${leaf}`;
  const oPath = (id: string, leaf: string) => `/v1/outings/${id}/notifications/${leaf}`;
  const code = (res: request.Response) => (res.body as { code: string }).code;
  const subRows = (outingId: string) => prisma.pushSubscription.findMany({ where: { outingId } });
  const orgStatus = async (outingId: string) =>
    (await prisma.outing.findUniqueOrThrow({ where: { id: outingId } })).organizerNotifyStatus;
  const memberRow = (id: string) => prisma.member.findUniqueOrThrow({ where: { id } });

  /** The organizer's subscription made ready via the real routes. */
  const organizerReady = async (outingId: string, org: Auth, n = 1) => {
    await send('put', oPath(outingId, 'subscription'), org, subBody(endpointN(n))).expect(204);
    await send('post', oPath(outingId, 'test'), org).expect(204);
    await send('post', oPath(outingId, 'confirm'), org).expect(204);
  };

  describe.each([
    ['organizer', oPath],
    ['guest', gPath],
  ] as const)('%s happy path', (who, path) => {
    it('saves, tests, confirms and marks unavailable', async () => {
      const { outingId, org, token } = await setup();
      const { guest, memberId } = await joinAs(outingId, token, org);
      const auth = who === 'organizer' ? org : guest;
      const status = async () =>
        who === 'organizer' ? await orgStatus(outingId) : (await memberRow(memberId)).notifyStatus;

      await send('put', path(outingId, 'subscription'), auth, subBody(endpointN(1))).expect(204);
      expect(await status()).toBe('not_confirmed');
      await send('post', path(outingId, 'test'), auth).expect(204);
      expect(h.push.sent).toHaveLength(1);
      expect(JSON.parse(h.push.sent[0]?.payload as string)).toEqual({
        kind: 'test',
        url: who === 'organizer' ? `/outings/${outingId}` : `/g/${outingId}`,
      });
      expect(h.push.sent[0]?.target.endpoint).toBe(endpointN(1));
      const [row] = await subRows(outingId);
      expect(row?.testSentAt?.toISOString()).toBe(T0.toISOString());

      await send('post', path(outingId, 'confirm'), auth).expect(204);
      expect(await status()).toBe('ready');

      await send('post', path(outingId, 'unavailable'), auth).expect(204);
      expect(await status()).toBe('unavailable');
      expect(await subRows(outingId)).toHaveLength(0);
    });

    it('keeps ready when the same endpoint is saved again, with new keys', async () => {
      const { outingId, org, token } = await setup();
      const { guest } = await joinAs(outingId, token, org);
      const auth = who === 'organizer' ? org : guest;
      await send('put', path(outingId, 'subscription'), auth, subBody(endpointN(1))).expect(204);
      await send('post', path(outingId, 'test'), auth).expect(204);
      await send('post', path(outingId, 'confirm'), auth).expect(204);
      const keys = { p256dh: 'C'.repeat(87), auth: 'd'.repeat(22) };
      await send('put', path(outingId, 'subscription'), auth, {
        endpoint: endpointN(1),
        keys,
      }).expect(204);
      const [row] = await subRows(outingId);
      expect(row?.p256dh).toBe(keys.p256dh);
      expect(row?.testSentAt).not.toBeNull();
      await send('post', path(outingId, 'confirm'), auth).expect(204);
      const self =
        who === 'organizer'
          ? (await send('get', `/v1/outings/${outingId}/group`, org)).body.self
          : (await send('get', `/v1/guest/outings/${outingId}`, auth)).body.notifications;
      expect(self).toMatchObject({ status: 'ready', testSent: true, endpoint: endpointN(1) });
    });

    it('resets on a new endpoint', async () => {
      const { outingId, org, token } = await setup();
      const { guest } = await joinAs(outingId, token, org);
      const auth = who === 'organizer' ? org : guest;
      await send('put', path(outingId, 'subscription'), auth, subBody(endpointN(1))).expect(204);
      await send('post', path(outingId, 'test'), auth).expect(204);
      await send('post', path(outingId, 'confirm'), auth).expect(204);
      await send('put', path(outingId, 'subscription'), auth, subBody(endpointN(2))).expect(204);
      const rows = await subRows(outingId);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ endpoint: endpointN(2), testSentAt: null });
      const self =
        who === 'organizer'
          ? (await send('get', `/v1/outings/${outingId}/group`, org)).body.self
          : (await send('get', `/v1/guest/outings/${outingId}`, auth)).body.notifications;
      expect(self).toMatchObject({ status: 'not_confirmed', confirmedAt: null, testSent: false });
    });

    it('rejects invalid subscriptions with 400', async () => {
      const { outingId, org, token } = await setup();
      const { guest } = await joinAs(outingId, token, org);
      const auth = who === 'organizer' ? org : guest;
      const bad = [
        subBody('https://evil.example.test/x'),
        subBody('https://fcm.googleapis.com.evil.test/x'),
        subBody('https://fcm.googleapis.com:8443/x'),
        { endpoint: endpointN(1), keys: { p256dh: 'short', auth: AUTH } },
        { endpoint: 42, keys: { p256dh: P256DH, auth: AUTH } },
        { endpoint: endpointN(1) },
      ];
      for (const b of bad) {
        await send('put', path(outingId, 'subscription'), auth, b).expect(400);
      }
      expect(await subRows(outingId)).toHaveLength(0);
    });

    it('confirm before a test is 409 test_not_sent', async () => {
      const { outingId, org, token } = await setup();
      const { guest } = await joinAs(outingId, token, org);
      const auth = who === 'organizer' ? org : guest;
      const none = await send('post', path(outingId, 'confirm'), auth).expect(409);
      expect(code(none)).toBe('test_not_sent');
      await send('put', path(outingId, 'subscription'), auth, subBody(endpointN(1))).expect(204);
      const res = await send('post', path(outingId, 'confirm'), auth).expect(409);
      expect(code(res)).toBe('test_not_sent');
    });

    it('test without a subscription is 409 no_subscription', async () => {
      const { outingId, org, token } = await setup();
      const { guest } = await joinAs(outingId, token, org);
      const auth = who === 'organizer' ? org : guest;
      const res = await send('post', path(outingId, 'test'), auth).expect(409);
      expect(code(res)).toBe('no_subscription');
      expect(h.push.sent).toHaveLength(0);
    });

    it('gone deletes the subscription, resets the status and is 409 subscription_gone', async () => {
      const { outingId, org, token } = await setup();
      const { guest, memberId } = await joinAs(outingId, token, org);
      const auth = who === 'organizer' ? org : guest;
      await send('put', path(outingId, 'subscription'), auth, subBody(endpointN(1))).expect(204);
      await send('post', path(outingId, 'test'), auth).expect(204);
      await send('post', path(outingId, 'confirm'), auth).expect(204);
      h.push.nextResult({ kind: 'gone' });
      const res = await send('post', path(outingId, 'test'), auth).expect(409);
      expect(code(res)).toBe('subscription_gone');
      expect(await subRows(outingId)).toHaveLength(0);
      const status =
        who === 'organizer' ? await orgStatus(outingId) : (await memberRow(memberId)).notifyStatus;
      expect(status).toBe('not_confirmed');
    });

    it('failed is 502 push_failed and changes nothing', async () => {
      const { outingId, org, token } = await setup();
      const { guest } = await joinAs(outingId, token, org);
      const auth = who === 'organizer' ? org : guest;
      await send('put', path(outingId, 'subscription'), auth, subBody(endpointN(1))).expect(204);
      h.push.nextResult({ kind: 'failed', statusCode: 500 });
      const res = await send('post', path(outingId, 'test'), auth).expect(502);
      expect(code(res)).toBe('push_failed');
      const [row] = await subRows(outingId);
      expect(row?.testSentAt).toBeNull();
    });

    it('allows 5 tests in 15 minutes, refuses the 6th, and replacing the subscription does not reset it', async () => {
      const { outingId, org, token } = await setup();
      const { guest } = await joinAs(outingId, token, org);
      const auth = who === 'organizer' ? org : guest;
      // Five calls with no subscription do not use the allowance.
      for (let i = 0; i < 5; i++) {
        await send('post', path(outingId, 'test'), auth).expect(409);
      }
      await send('put', path(outingId, 'subscription'), auth, subBody(endpointN(1))).expect(204);
      for (let i = 0; i < 5; i++) {
        await send('post', path(outingId, 'test'), auth).expect(204);
      }
      await send('put', path(outingId, 'subscription'), auth, subBody(endpointN(2))).expect(204);
      const res = await send('post', path(outingId, 'test'), auth).expect(429);
      expect(code(res)).toBe('too_many_tests');
      expect(h.push.sent).toHaveLength(5);
      h.clock.now = new Date(T0.getTime() + 16 * 60_000);
      await send('post', path(outingId, 'test'), auth).expect(204);
    });

    it('is closed for an unpaid outing and for an ended one', async () => {
      const unpaid = await setup(false);
      if (who === 'organizer') {
        const res = await send(
          'put',
          path(unpaid.outingId, 'subscription'),
          unpaid.org,
          subBody(endpointN(1)),
        ).expect(409);
        expect(code(res)).toBe('group_closed');
      }
      const { outingId, org, token } = await setup();
      const { guest } = await joinAs(outingId, token, org);
      const auth = who === 'organizer' ? org : guest;
      h.clock.now = new Date(T0.getTime() + 60 * HOUR);
      for (const [method, leaf, body] of [
        ['put', 'subscription', subBody(endpointN(1))],
        ['post', 'test', undefined],
        ['post', 'confirm', undefined],
        ['post', 'unavailable', undefined],
      ] as const) {
        // An ended outing is group_closed for the organizer; a guest's session has expired (2a: no access).
        const res = await send(method, path(outingId, leaf), auth, body).expect(
          who === 'organizer' ? 409 : 404,
        );
        expect(code(res)).toBe(who === 'organizer' ? 'group_closed' : 'not_a_member');
      }
    });

    it('does not throttle the 6th call from one IP (both throttlers overridden)', async () => {
      const { outingId, org, token } = await setup();
      const { guest } = await joinAs(outingId, token, org);
      const auth = who === 'organizer' ? org : guest;
      const ip = freshIp();
      for (let i = 0; i < 8; i++) {
        const res = await sendTo(h.app, 'post', path(outingId, 'confirm'), auth, undefined, ip);
        expect(res.status).toBe(409);
      }
    });
  });

  describe('organizer routes: who is acting', () => {
    it('401s with no session and 404s for another outing owner', async () => {
      const a = await setup();
      const b = await setup();
      await send('put', oPath(a.outingId, 'subscription'), {}, subBody(endpointN(1))).expect(401);
      await send('put', oPath(a.outingId, 'subscription'), b.org, subBody(endpointN(1))).expect(
        404,
      );
      await send('post', oPath(a.outingId, 'unavailable'), b.org).expect(404);
      expect(await orgStatus(a.outingId)).toBe('not_confirmed');
    });

    it('never lets a co-organizer cookie act as the organizer', async () => {
      const { outingId, org, token } = await setup();
      await organizerReady(outingId, org);
      const { guest, memberId } = await joinAs(outingId, token, org);
      await send('put', `/v1/outings/${outingId}/co-organizer`, org, { memberId }).expect(200);
      for (const [method, leaf, body] of [
        ['put', 'subscription', subBody(endpointN(9))],
        ['post', 'test', undefined],
        ['post', 'confirm', undefined],
        ['post', 'unavailable', undefined],
      ] as const) {
        await send(method, oPath(outingId, leaf), guest, body).expect(401);
      }
      expect(await orgStatus(outingId)).toBe('ready');
      const [row] = await subRows(outingId);
      expect(row?.endpoint).toBe(endpointN(1));
    });

    it('404s for a canceled outing', async () => {
      const { outingId, org } = await setup();
      await prisma.outing.update({ where: { id: outingId }, data: { status: 'canceled' } });
      await send('put', oPath(outingId, 'subscription'), org, subBody(endpointN(1))).expect(404);
    });
  });

  describe('guest routes: who is acting', () => {
    it('applies the 2a errors to pending, declined, removed, left and unknown devices', async () => {
      const { outingId, org, token } = await setup();
      const body = subBody(endpointN(1));
      await send('put', gPath(outingId, 'subscription'), {}, body).expect(404);

      const pending = await joinAs(outingId, token, org, false, 'Pat');
      const p = await send('put', gPath(outingId, 'subscription'), pending.guest, body).expect(403);
      expect(code(p)).toBe('not_a_member');

      const declined = await joinAs(outingId, token, org, false, 'Dee');
      await send(
        'post',
        `/v1/outings/${outingId}/members/${declined.memberId}/decline`,
        org,
      ).expect(201);
      await send('put', gPath(outingId, 'subscription'), declined.guest, body).expect(403);

      const removed = await joinAs(outingId, token, org, true, 'Rob');
      await send('put', gPath(outingId, 'subscription'), removed.guest, body).expect(204);
      await send('delete', `/v1/outings/${outingId}/members/${removed.memberId}`, org).expect(200);
      await send('put', gPath(outingId, 'subscription'), removed.guest, body).expect(403);

      const left = await joinAs(outingId, token, org, true, 'Lee');
      await send('post', `/v1/guest/outings/${outingId}/leave`, left.guest).expect(204);
      await send('put', gPath(outingId, 'subscription'), left.guest, body).expect(404);

      expect(await subRows(outingId)).toHaveLength(0);
    });

    it('treats an expired session as no access even while setup is still open', async () => {
      const { outingId, org, token } = await setup();
      const { guest } = await joinAs(outingId, token, org);
      // The organizer moves the end later; the guest's session still expires at the old end.
      await prisma.outing.update({
        where: { id: outingId },
        data: { endsAt: new Date(T0.getTime() + 100 * HOUR) },
      });
      h.clock.now = new Date(T0.getTime() + 60 * HOUR);
      for (const [method, leaf, body] of [
        ['put', 'subscription', subBody(endpointN(1))],
        ['post', 'test', undefined],
        ['post', 'confirm', undefined],
        ['post', 'unavailable', undefined],
      ] as const) {
        const res = await send(method, gPath(outingId, leaf), guest, body).expect(404);
        expect(code(res)).toBe('not_a_member');
      }
      expect(await subRows(outingId)).toHaveLength(0);
    });

    it('rejects a cookie for another outing', async () => {
      const a = await setup();
      const b = await setup();
      const { guest } = await joinAs(a.outingId, a.token, a.org);
      const crossed: Auth = { guest: { outingId: b.outingId, raw: guest.guest?.raw as string } };
      await send('put', gPath(b.outingId, 'subscription'), crossed, subBody(endpointN(1))).expect(
        404,
      );
    });

    it('removing or leaving deletes the subscription and keeps the status as is', async () => {
      const { outingId, org, token } = await setup();
      const one = await joinAs(outingId, token, org, true, 'One');
      const two = await joinAs(outingId, token, org, true, 'Two');
      for (const [i, who] of [one, two].entries()) {
        await send(
          'put',
          gPath(outingId, 'subscription'),
          who.guest,
          subBody(endpointN(i + 1)),
        ).expect(204);
        await send('post', gPath(outingId, 'test'), who.guest).expect(204);
        await send('post', gPath(outingId, 'confirm'), who.guest).expect(204);
      }
      expect(await subRows(outingId)).toHaveLength(2);
      await send('delete', `/v1/outings/${outingId}/members/${one.memberId}`, org).expect(200);
      expect(await subRows(outingId)).toHaveLength(1);
      await send('post', `/v1/guest/outings/${outingId}/leave`, two.guest).expect(204);
      expect(await subRows(outingId)).toHaveLength(0);
      expect((await memberRow(one.memberId)).notifyStatus).toBe('ready');
    });

    it('a co-organizer with a guest cookie sets up their own device via the guest routes', async () => {
      const { outingId, org, token } = await setup();
      const { guest, memberId } = await joinAs(outingId, token, org);
      await send('put', `/v1/outings/${outingId}/co-organizer`, org, { memberId }).expect(200);
      await send('put', gPath(outingId, 'subscription'), guest, subBody(endpointN(3))).expect(204);
      expect(await orgStatus(outingId)).toBe('not_confirmed');
      const rows = await subRows(outingId);
      expect(rows[0]?.memberId).toBe(memberId);
    });
  });

  describe('races: the post-send write', () => {
    it('does not resurrect a subscription removed while the push was in flight', async () => {
      const { outingId, org, token } = await setup();
      const { guest, memberId } = await joinAs(outingId, token, org);
      await send('put', gPath(outingId, 'subscription'), guest, subBody(endpointN(1))).expect(204);
      h.push.onSend = async () => {
        await send('delete', `/v1/outings/${outingId}/members/${memberId}`, org).expect(200);
      };
      h.push.nextResult({ kind: 'gone' });
      await send('post', gPath(outingId, 'test'), guest);
      expect(await subRows(outingId)).toHaveLength(0);
      expect((await memberRow(memberId)).notifyStatus).toBe('not_confirmed');
    });

    it('does not mark a replaced subscription as tested', async () => {
      const { outingId, org } = await setup();
      await send('put', oPath(outingId, 'subscription'), org, subBody(endpointN(1))).expect(204);
      h.push.onSend = async () => {
        await send('put', oPath(outingId, 'subscription'), org, subBody(endpointN(2))).expect(204);
      };
      await send('post', oPath(outingId, 'test'), org).expect(204);
      const rows = await subRows(outingId);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ endpoint: endpointN(2), testSentAt: null });
    });

    it('does not undo a person who marked themselves unavailable during the send', async () => {
      const { outingId, org } = await setup();
      await send('put', oPath(outingId, 'subscription'), org, subBody(endpointN(1))).expect(204);
      h.push.onSend = async () => {
        await send('post', oPath(outingId, 'unavailable'), org).expect(204);
      };
      h.push.nextResult({ kind: 'gone' });
      await send('post', oPath(outingId, 'test'), org);
      expect(await orgStatus(outingId)).toBe('unavailable');
      expect(await subRows(outingId)).toHaveLength(0);
    });
  });

  describe('who sees whose status', () => {
    it('never puts notifyStatus anywhere in a plain guest response', async () => {
      const { outingId, org, token } = await setup();
      await organizerReady(outingId, org);
      const one = await joinAs(outingId, token, org, true, 'One');
      const two = await joinAs(outingId, token, org, true, 'Two');
      await send('put', gPath(outingId, 'subscription'), two.guest, subBody(endpointN(5))).expect(
        204,
      );
      const res = await send('get', `/v1/guest/outings/${outingId}`, one.guest).expect(200);
      const text = JSON.stringify(res.body);
      expect(text).not.toContain('notifyStatus');
      expect(text).not.toContain('NotifyStatus');
      const body = res.body as {
        adults: object[];
        notifications: { status: string; publicKey: string; endpoint: string | null };
        manage: unknown;
      };
      expect(
        body.adults.every((a) => Object.keys(a).sort().join() === 'approvedAt,displayName,id,role'),
      ).toBe(true);
      expect(body.manage).toBeNull();
      expect(body.notifications).toMatchObject({ status: 'not_confirmed', endpoint: null });
      expect(body.notifications.publicKey.length).toBeGreaterThan(40);
    });

    it('hides notifications from a pending guest', async () => {
      const { outingId, org, token } = await setup();
      const pending = await joinAs(outingId, token, org, false);
      const res = await send('get', `/v1/guest/outings/${outingId}`, pending.guest).expect(200);
      expect((res.body as { notifications: unknown }).notifications).toBeNull();
    });

    it('gives the organizer every status, and self; co-organizers get statuses, not self', async () => {
      const { outingId, org, token } = await setup();
      await organizerReady(outingId, org);
      const one = await joinAs(outingId, token, org, true, 'One');
      const two = await joinAs(outingId, token, org, true, 'Two');
      await send('put', gPath(outingId, 'subscription'), two.guest, subBody(endpointN(5))).expect(
        204,
      );
      await send('post', gPath(outingId, 'test'), two.guest).expect(204);
      await send('post', gPath(outingId, 'confirm'), two.guest).expect(204);
      await send('post', gPath(outingId, 'unavailable'), one.guest).expect(204);

      const g = (await send('get', `/v1/outings/${outingId}/group`, org).expect(200)).body as {
        adults: { id: string; notifyStatus: string }[];
        organizerNotifyStatus: string;
        self: { status: string; endpoint: string; publicKey: string };
      };
      expect(g.organizerNotifyStatus).toBe('ready');
      expect(g.self).toMatchObject({ status: 'ready', endpoint: endpointN(1) });
      expect(g.self.publicKey.length).toBeGreaterThan(40);
      expect(Object.fromEntries(g.adults.map((a) => [a.id, a.notifyStatus]))).toEqual({
        [one.memberId]: 'unavailable',
        [two.memberId]: 'ready',
      });

      await send('put', `/v1/outings/${outingId}/co-organizer`, org, {
        memberId: two.memberId,
      }).expect(200);
      const c = (await send('get', `/v1/guest/outings/${outingId}`, two.guest).expect(200))
        .body as {
        notifications: { status: string };
        manage: {
          adults: { id: string; notifyStatus: string }[];
          organizerNotifyStatus: string;
          self: unknown;
        };
      };
      expect(c.notifications.status).toBe('ready');
      expect(c.manage.self).toBeNull();
      expect(c.manage.organizerNotifyStatus).toBe('ready');
      expect(c.manage.adults.find((a) => a.id === one.memberId)?.notifyStatus).toBe('unavailable');
    });
  });
});
