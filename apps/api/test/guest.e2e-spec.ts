import { INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@rallvo/database';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { createApp } from '../src/app.setup';
import { newToken } from '../src/auth/domain/tokens';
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

describe('Guest (integration)', () => {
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
  });

  const sendTo = (
    app: INestApplication,
    method: Method,
    path: string,
    auth: Auth = {},
    body?: object,
  ) => {
    const req = request(app.getHttpServer())[method](path);
    req.set('X-Forwarded-For', freshIp());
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

  const makeOuting = async (session: string, paid = true) => {
    const res = await send(
      'post',
      '/v1/outings',
      { session },
      { name: 'Secret party', ...schedule() },
    ).expect(201);
    const outingId = (res.body as { id: string }).id;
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
    }
    return outingId;
  };

  const setup = async (paid = true) => {
    const { session } = await signedIn();
    const outingId = await makeOuting(session, paid);
    const org: Auth = { session };
    let token = '';
    if (paid) {
      const res = await send('post', `/v1/outings/${outingId}/invitation`, org).expect(201);
      token = (res.body as { invitation: { token: string } }).invitation.token;
    }
    return { session, outingId, org, token };
  };

  const join = (token: string, displayName = 'Sam', auth: Auth = {}) =>
    send('post', '/v1/invitations/join', auth, { token, displayName });

  /** Joins and returns the guest auth + member id; optionally approves. */
  const joinAs = async (
    outingId: string,
    token: string,
    org: Auth,
    approve = false,
    name = 'Sam',
  ) => {
    const res = await join(token, name).expect(201);
    const guest = { outingId, raw: rawOf(cookieOf(res, outingId) as string) };
    const member = await prisma.member.findFirstOrThrow({
      where: { outingId, displayName: name },
      orderBy: { requestedAt: 'desc' },
    });
    if (approve) {
      await send('post', `/v1/outings/${outingId}/members/${member.id}/approve`, org).expect(201);
    }
    return { guest: { guest } as Auth, memberId: member.id };
  };

  describe('POST /invitations/preview', () => {
    it('returns exactly the organizer name and schedule, never the outing name', async () => {
      const { token } = await setup();
      const res = await send('post', '/v1/invitations/preview', {}, { token }).expect(201);
      expect(Object.keys(res.body as object).sort()).toEqual([
        'endsAt',
        'organizerName',
        'startsAt',
        'timeZone',
      ]);
      expect(JSON.stringify(res.body)).not.toContain('Secret party');
    });

    it('404s for unknown, revoked, expired and unpaid', async () => {
      const a = await setup();
      await send('post', '/v1/invitations/preview', {}, { token: 'nope' }).expect(404);
      await send('delete', `/v1/outings/${a.outingId}/invitation`, a.org).expect(200);
      const res = await send('post', '/v1/invitations/preview', {}, { token: a.token }).expect(404);
      expect((res.body as { code: string }).code).toBe('invite_unavailable');

      const b = await setup();
      h.clock.now = new Date(T0.getTime() + 60 * HOUR);
      await send('post', '/v1/invitations/preview', {}, { token: b.token }).expect(404);
      h.clock.now = new Date(T0);

      const c = await setup(false);
      const inv = await prisma.invitation.create({
        data: {
          outingId: c.outingId,
          token: newToken().raw,
          expiresAt: new Date(T0.getTime() + 54 * HOUR),
        },
      });
      await send('post', '/v1/invitations/preview', {}, { token: inv.token }).expect(404);
    });

    it('adds existing.outingId when this device has a pending cookie', async () => {
      const { outingId, org, token } = await setup();
      const { guest } = await joinAs(outingId, token, org);
      const res = await send('post', '/v1/invitations/preview', guest, { token }).expect(201);
      expect((res.body as { existing: unknown }).existing).toEqual({ outingId });
    });
  });

  describe('preview with this device cookie', () => {
    it('returns existing for an approved device even after the link is rotated or off', async () => {
      const { outingId, org, token } = await setup();
      const { guest } = await joinAs(outingId, token, org, true);
      await send('post', `/v1/outings/${outingId}/invitation`, org).expect(201);
      const res = await send('post', '/v1/invitations/preview', guest, { token }).expect(201);
      expect((res.body as { existing: unknown }).existing).toEqual({ outingId });
      await send('delete', `/v1/outings/${outingId}/invitation`, org).expect(200);
      await send('post', '/v1/invitations/preview', guest, { token }).expect(201);
      // Without the cookie the revoked token is still unavailable.
      await send('post', '/v1/invitations/preview', {}, { token }).expect(404);
    });

    it('does not reveal anything for a token that is not this outing', async () => {
      const a = await setup();
      const b = await setup();
      const { guest } = await joinAs(a.outingId, a.token, a.org, true);
      await send('delete', `/v1/outings/${b.outingId}/invitation`, b.org).expect(200);
      await send('post', '/v1/invitations/preview', guest, { token: b.token }).expect(404);
      await send('post', '/v1/invitations/preview', guest, { token: 'nope' }).expect(404);
    });
  });

  describe('POST /invitations/join', () => {
    it('creates a pending member and sets an httpOnly cookie with Max-Age to endsAt + 24h', async () => {
      const { outingId, token } = await setup();
      const res = await join(token).expect(201);
      expect(res.body).toEqual({ outingId, status: 'pending' });
      const cookie = cookieOf(res, outingId) as string;
      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/SameSite=Lax/i);
      expect(cookie).toMatch(/Path=\//);
      const endsAt = T0.getTime() + 54 * HOUR;
      const maxAge = Number(/Max-Age=(\d+)/i.exec(cookie)?.[1]);
      expect(maxAge).toBe(Math.floor((endsAt - T0.getTime() + 24 * HOUR) / 1000));
      const session = await prisma.guestSession.findFirstOrThrow({
        where: { member: { outingId } },
      });
      expect(session.expiresAt.getTime()).toBe(endsAt);
    });

    it('gives a second device its own pending member that cannot read the first group', async () => {
      const { outingId, org, token } = await setup();
      const first = await joinAs(outingId, token, org, true, 'First');
      const second = await joinAs(outingId, token, org, false, 'Second');
      expect(second.memberId).not.toBe(first.memberId);
      const mine = await send('get', `/v1/guest/outings/${outingId}`, second.guest).expect(200);
      expect(mine.body).toMatchObject({
        me: { displayName: 'Second', status: 'pending' },
        outing: null,
        adults: null,
        children: null,
        manage: null,
      });
    });

    it('returns the same member for a device with a live pending cookie', async () => {
      const { outingId, org, token } = await setup();
      const first = await joinAs(outingId, token, org);
      const again = await join(token, 'Other', first.guest).expect(201);
      expect(again.body).toEqual({ outingId, status: 'pending' });
      expect(await prisma.member.count({ where: { outingId } })).toBe(1);
    });

    it('still creates a pending member when an organizer session cookie is present', async () => {
      const { outingId, org, token } = await setup();
      await join(token, 'Org Device', org).expect(201);
      expect(await prisma.member.count({ where: { outingId, status: 'pending' } })).toBe(1);
    });

    it('400 invalid_name for a blank name', async () => {
      const { token } = await setup();
      const res = await join(token, '   ').expect(400);
      expect((res.body as { code: string }).code).toBe('invalid_name');
    });

    it('404 invite_unavailable for a revoked link', async () => {
      const { outingId, org, token } = await setup();
      await send('delete', `/v1/outings/${outingId}/invitation`, org).expect(200);
      const res = await join(token).expect(404);
      expect((res.body as { code: string }).code).toBe('invite_unavailable');
    });

    it('429 too_many_requests at the pending cap', async () => {
      const { outingId, token } = await setup();
      const inv = await prisma.invitation.findFirstOrThrow({ where: { outingId } });
      await prisma.member.createMany({
        data: Array.from({ length: 20 }, (_, i) => ({
          outingId,
          invitationId: inv.id,
          displayName: `P${i}`,
        })),
      });
      const res = await join(token).expect(429);
      expect((res.body as { code: string }).code).toBe('too_many_requests');
    });

    it('409 group_full at the adult cap', async () => {
      const { outingId, token } = await setup();
      const inv = await prisma.invitation.findFirstOrThrow({ where: { outingId } });
      await prisma.member.createMany({
        data: Array.from({ length: 50 }, (_, i) => ({
          outingId,
          invitationId: inv.id,
          displayName: `A${i}`,
          status: 'approved' as const,
          decidedAt: T0,
        })),
      });
      const res = await join(token).expect(409);
      expect((res.body as { code: string }).code).toBe('group_full');
    });

    it('ends declined or invite_unavailable when a join races a rotate, never pending on the revoked link', async () => {
      const { outingId, org, token } = await setup();
      const [joined] = await Promise.all([
        join(token, 'Racer'),
        send('post', `/v1/outings/${outingId}/invitation`, org),
      ]);
      const member = await prisma.member.findFirst({ where: { outingId, displayName: 'Racer' } });
      if (joined.status === 201) {
        expect(member?.status).toBe('declined');
      } else {
        expect(joined.status).toBe(404);
        expect(member).toBeNull();
      }
    });

    it('429s the 31st join from one IP in 15 minutes (fresh app, fresh counters)', async () => {
      const fresh = await buildApp({ GROUP_MAX_PENDING: '100' });
      try {
        const { session } = await (async () => {
          const email = `person-${randomUUID()}@example.test`;
          await sendTo(fresh.app, 'post', '/v1/auth/sign-in', {}, { email }).expect(202);
          const link = fresh.fake.lastLinkTo(email) as string;
          const t = new URLSearchParams(new URL(link).hash.slice(1)).get('token');
          const r = await sendTo(fresh.app, 'post', '/v1/auth/verify', {}, { token: t, name: 'O' });
          const raw = r.headers['set-cookie'] as unknown as string[];
          return { session: /rallvo_session=([^;]+)/.exec(raw[0] ?? '')?.[1] as string };
        })();
        const created = await sendTo(
          fresh.app,
          'post',
          '/v1/outings',
          { session },
          { name: 'x', ...schedule() },
        ).expect(201);
        const outingId = (created.body as { id: string }).id;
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
        const inv = await sendTo(fresh.app, 'post', `/v1/outings/${outingId}/invitation`, {
          session,
        }).expect(201);
        const token = (inv.body as { invitation: { token: string } }).invitation.token;
        const post = () =>
          request(fresh.app.getHttpServer())
            .post('/v1/invitations/join')
            .set('X-Forwarded-For', '203.0.113.7')
            .set('Origin', FRONTEND_URL)
            .send({ token, displayName: 'Sam' });
        for (let i = 0; i < 30; i++) await post().expect(201);
        await post().expect(429);
      } finally {
        await fresh.close();
      }
    });

    it('403 request_declined for a declined or removed device on the same invitation', async () => {
      const { outingId, org, token } = await setup();
      const a = await joinAs(outingId, token, org, false, 'Ann');
      await send('post', `/v1/outings/${outingId}/members/${a.memberId}/decline`, org).expect(201);
      const res = await join(token, 'Ann again', a.guest).expect(403);
      expect((res.body as { code: string }).code).toBe('request_declined');
      const b = await joinAs(outingId, token, org, false, 'Bo');
      await prisma.member.update({
        where: { id: b.memberId },
        data: { status: 'removed', endedAt: T0 },
      });
      const res2 = await join(token, 'Bo again', b.guest).expect(403);
      expect((res2.body as { code: string }).code).toBe('request_declined');
      expect(await prisma.member.count({ where: { outingId } })).toBe(2);
    });

    it('lets a declined device ask again through a new link', async () => {
      const { outingId, org, token } = await setup();
      const a = await joinAs(outingId, token, org, false, 'Ann');
      await send('post', `/v1/outings/${outingId}/members/${a.memberId}/decline`, org).expect(201);
      const rotated = await send('post', `/v1/outings/${outingId}/invitation`, org).expect(201);
      const fresh = (rotated.body as { invitation: { token: string } }).invitation.token;
      await join(fresh, 'Ann', a.guest).expect(201);
    });

    it('never logs the display name', async () => {
      const { token } = await setup();
      const spies = (['log', 'warn', 'error', 'debug', 'verbose'] as const).map((m) =>
        jest.spyOn(Logger.prototype, m),
      );
      try {
        await join(token, 'Zebediah Quux').expect(201);
        const logged = JSON.stringify(spies.flatMap((s) => s.mock.calls));
        expect(logged).not.toContain('Zebediah');
      } finally {
        spies.forEach((s) => s.mockRestore());
      }
    });
  });

  describe('GET /guest/outings/:id', () => {
    it('404 not_a_member without a cookie', async () => {
      const { outingId } = await setup();
      const res = await send('get', `/v1/guest/outings/${outingId}`).expect(404);
      expect((res.body as { code: string }).code).toBe('not_a_member');
    });

    it('returns outing, adults and children to an approved guest', async () => {
      const { outingId, org, token } = await setup();
      const { guest } = await joinAs(outingId, token, org, true);
      const res = await send('get', `/v1/guest/outings/${outingId}`, guest).expect(200);
      const body = res.body as {
        me: { status: string };
        outing: { name: string };
        adults: unknown[];
        children: unknown[];
        manage: unknown;
        closedReason: unknown;
      };
      expect(body.me.status).toBe('approved');
      expect(body.outing.name).toBe('Secret party');
      expect(body.adults).toHaveLength(1);
      expect(body.children).toEqual([]);
      expect(body.manage).toBeNull();
      expect(body.closedReason).toBeNull();
    });

    it('gives a co-organizer the management data', async () => {
      const { outingId, org, token } = await setup();
      const { guest, memberId } = await joinAs(outingId, token, org, true);
      await send('put', `/v1/outings/${outingId}/co-organizer`, org, { memberId }).expect(200);
      const res = await send('get', `/v1/guest/outings/${outingId}`, guest).expect(200);
      const body = res.body as { me: { role: string }; manage: { canManage: boolean } };
      expect(body.me.role).toBe('co_organizer');
      expect(body.manage.canManage).toBe(true);
    });

    it('returns status only for declined and removed, and group writes are 403', async () => {
      const { outingId, org, token } = await setup();
      const a = await joinAs(outingId, token, org, false, 'Dee');
      await send('post', `/v1/outings/${outingId}/members/${a.memberId}/decline`, org).expect(201);
      const declined = await send('get', `/v1/guest/outings/${outingId}`, a.guest).expect(200);
      expect(declined.body).toMatchObject({
        me: { status: 'declined' },
        outing: null,
        adults: null,
        children: null,
        manage: null,
        closedReason: null,
      });
      await send('post', `/v1/outings/${outingId}/invitation`, a.guest).expect(403);

      const b = await joinAs(
        outingId,
        (await prisma.invitation.findFirstOrThrow({ where: { outingId, revokedAt: null } })).token,
        org,
        true,
        'Rem',
      );
      await send('delete', `/v1/outings/${outingId}/members/${b.memberId}`, org).expect(200);
      const removed = await send('get', `/v1/guest/outings/${outingId}`, b.guest).expect(200);
      expect(removed.body).toMatchObject({ me: { status: 'removed' }, adults: null });
      await send('post', `/v1/outings/${outingId}/invitation`, b.guest).expect(403);
    });

    it('after endsAt reports ended with lists null and writes 403; 25h later 404', async () => {
      const { outingId, org, token } = await setup();
      const { guest } = await joinAs(outingId, token, org, true);
      h.clock.now = new Date(T0.getTime() + 55 * HOUR);
      const res = await send('get', `/v1/guest/outings/${outingId}`, guest).expect(200);
      expect(res.body).toMatchObject({
        closedReason: 'ended',
        outing: null,
        adults: null,
        children: null,
        manage: null,
      });
      await send('post', `/v1/outings/${outingId}/invitation`, guest).expect(403);
      h.clock.now = new Date(T0.getTime() + 54 * HOUR + 25 * HOUR);
      await send('get', `/v1/guest/outings/${outingId}`, guest).expect(404);
    });
  });

  describe('POST /guest/outings/:id/leave', () => {
    it('leaves, clears the cookie, and the next GET is 404', async () => {
      const { outingId, org, token } = await setup();
      const { guest, memberId } = await joinAs(outingId, token, org);
      const res = await send('post', `/v1/guest/outings/${outingId}/leave`, guest).expect(204);
      expect(cookieOf(res, outingId)).toMatch(/Expires=Thu, 01 Jan 1970/);
      const member = await prisma.member.findUniqueOrThrow({ where: { id: memberId } });
      expect(member.status).toBe('left');
      expect(member.endedAt).not.toBeNull();
      await send('get', `/v1/guest/outings/${outingId}`, guest).expect(404);
    });

    it('clears an approved guest guardianship', async () => {
      const { outingId, org, token } = await setup();
      const { guest, memberId } = await joinAs(outingId, token, org, true);
      const child = await prisma.child.create({
        data: { outingId, name: 'Kid', guardianMemberId: memberId, guardianConfirmedAt: T0 },
      });
      await send('post', `/v1/guest/outings/${outingId}/leave`, guest).expect(204);
      const after = await prisma.child.findUniqueOrThrow({ where: { id: child.id } });
      expect(after.guardianMemberId).toBeNull();
      expect(after.guardianConfirmedAt).toBeNull();
    });

    it('404 without a session', async () => {
      const { outingId } = await setup();
      await send('post', `/v1/guest/outings/${outingId}/leave`).expect(404);
    });

    it('logs member.left only when the status changed, else guest_session.cleared', async () => {
      const { outingId, org, token } = await setup();
      const { guest, memberId } = await joinAs(outingId, token, org, true);
      await prisma.member.update({
        where: { id: memberId },
        data: { status: 'removed', endedAt: T0 },
      });
      const spy = jest.spyOn(Logger.prototype, 'log');
      try {
        await send('post', `/v1/guest/outings/${outingId}/leave`, guest).expect(204);
        const events = spy.mock.calls.map((c) => (c[0] as { event?: string }).event);
        expect(events).toContain('guest_session.cleared');
        expect(events).not.toContain('member.left');
        const after = await prisma.member.findUniqueOrThrow({ where: { id: memberId } });
        expect(after.status).toBe('removed');
      } finally {
        spy.mockRestore();
      }
    });

    it('logs member.left when an approved guest leaves', async () => {
      const { outingId, org, token } = await setup();
      const { guest } = await joinAs(outingId, token, org, true);
      const spy = jest.spyOn(Logger.prototype, 'log');
      try {
        await send('post', `/v1/guest/outings/${outingId}/leave`, guest).expect(204);
        const events = spy.mock.calls.map((c) => (c[0] as { event?: string }).event);
        expect(events).toContain('member.left');
      } finally {
        spy.mockRestore();
      }
    });
  });
});
