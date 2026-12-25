import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@rallvo/database';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { createApp } from '../src/app.setup';
import { hashToken, newToken } from '../src/auth/domain/tokens';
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

describe('Group (integration)', () => {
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

  const send = (method: Method, path: string, auth: Auth = {}, body?: object) => {
    const req = request(h.app.getHttpServer())[method](path);
    req.set('X-Forwarded-For', freshIp());
    if (method !== 'get') req.set('Origin', FRONTEND_URL);
    const cookies: string[] = [];
    if (auth.session) cookies.push(`rallvo_session=${auth.session}`);
    if (auth.guest) cookies.push(`rallvo_guest_${auth.guest.outingId}=${auth.guest.raw}`);
    if (cookies.length) req.set('Cookie', cookies.join('; '));
    return body ? req.send(body) : req;
  };

  const signedIn = async () => {
    const email = `person-${randomUUID()}@example.test`;
    await send('post', '/v1/auth/sign-in', {}, { email }).expect(202);
    const link = h.fake.lastLinkTo(email) as string;
    const token = new URLSearchParams(new URL(link).hash.slice(1)).get('token');
    const res = await send('post', '/v1/auth/verify', {}, { token, name: 'Test Organizer' });
    const raw = res.headers['set-cookie'] as unknown as string[];
    return { session: /rallvo_session=([^;]+)/.exec(raw[0] ?? '')?.[1] as string };
  };

  /** A draft outing via the API; paid = an Entitlement row inserted directly. */
  const makeOuting = async (session: string, paid = true) => {
    const res = await send(
      'post',
      '/v1/outings',
      { session },
      { name: 'Park day', ...schedule() },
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
    return { session, outingId, org: { session } as Auth };
  };

  const createInvite = (outingId: string, auth: Auth) =>
    send('post', `/v1/outings/${outingId}/invitation`, auth);

  /** A member + guest session inserted directly (the join route comes later). */
  const addMember = async (
    outingId: string,
    over: {
      status?: 'pending' | 'approved';
      role?: 'guest' | 'co_organizer';
      name?: string;
      decidedAt?: Date;
      requestedAt?: Date;
    } = {},
  ) => {
    let invitation = await prisma.invitation.findFirst({ where: { outingId, revokedAt: null } });
    if (!invitation) {
      invitation = await prisma.invitation.create({
        data: {
          outingId,
          token: newToken().raw,
          expiresAt: new Date(T0.getTime() + 54 * HOUR),
        },
      });
    }
    const status = over.status ?? 'approved';
    const member = await prisma.member.create({
      data: {
        outingId,
        invitationId: invitation.id,
        displayName: over.name ?? 'Guest',
        status,
        role: over.role ?? 'guest',
        requestedAt: over.requestedAt ?? new Date(T0),
        decidedAt: status === 'approved' ? (over.decidedAt ?? new Date(T0)) : null,
      },
    });
    const token = newToken();
    await prisma.guestSession.create({
      data: {
        tokenHash: hashToken(token.raw),
        memberId: member.id,
        expiresAt: new Date(T0.getTime() + 54 * HOUR),
      },
    });
    return { member, guest: { outingId, raw: token.raw } as { outingId: string; raw: string } };
  };

  const group = (outingId: string, auth: Auth) =>
    send('get', `/v1/outings/${outingId}/group`, auth);

  describe('GET /outings/:id/group', () => {
    it('returns the organizer view of a paid, open outing', async () => {
      const { outingId, org } = await setup();
      const res = await group(outingId, org).expect(200);
      expect(res.body).toEqual({
        organizerName: 'Test Organizer',
        open: true,
        canManage: true,
        canEditChildren: true,
        canSetCoOrganizer: true,
        closedReason: null,
        organizerNotifyStatus: 'not_confirmed',
        self: {
          status: 'not_confirmed',
          confirmedAt: null,
          endpoint: null,
          testSent: false,
          publicKey: expect.any(String),
        },
        invitation: null,
        requests: [],
        adults: [],
        children: [],
      });
    });

    it('is closed (unpaid) but readable for an unpaid outing', async () => {
      const { outingId, org } = await setup(false);
      const res = await group(outingId, org).expect(200);
      expect(res.body).toMatchObject({ open: false, closedReason: 'unpaid', canManage: false });
    });

    it('is read-only once the outing has ended', async () => {
      const { outingId, org } = await setup();
      await addMember(outingId, { name: 'Sam' });
      h.clock.now = new Date(T0.getTime() + 100 * HOUR);
      const res = await group(outingId, org).expect(200);
      expect(res.body).toMatchObject({
        open: false,
        closedReason: 'ended',
        canManage: false,
        canEditChildren: false,
        canSetCoOrganizer: false,
        invitation: null,
      });
      expect((res.body as { adults: unknown[] }).adults).toHaveLength(1);
    });

    it('404s another organizer and an unknown outing; 401s an anonymous caller', async () => {
      const { outingId } = await setup();
      const other = await signedIn();
      await group(outingId, { session: other.session }).expect(404);
      await group(outingId, {}).expect(401);
      await group(randomUUID(), { session: other.session }).expect(404);
    });

    it('403 not_a_member when a guest cookie is present but fails a check', async () => {
      const { outingId } = await setup();
      const bad = await group(outingId, { guest: { outingId, raw: 'nonsense' } }).expect(403);
      expect(bad.body).toMatchObject({ code: 'not_a_member' });
      const { guest } = await addMember(outingId, { status: 'pending' });
      await group(outingId, { guest }).expect(403);
      const plain = await addMember(outingId, { status: 'approved', role: 'guest' });
      await group(outingId, { guest: plain.guest }).expect(403);
    });

    it('orders requests by requestedAt, adults by decidedAt, flags same names', async () => {
      const { outingId, org } = await setup();
      await addMember(outingId, {
        name: 'Zed',
        decidedAt: new Date(T0.getTime() + 2000),
      });
      await addMember(outingId, { name: 'Amy', decidedAt: new Date(T0.getTime() + 1000) });
      await addMember(outingId, {
        status: 'pending',
        name: 'Second',
        requestedAt: new Date(T0.getTime() + 2000),
      });
      await addMember(outingId, {
        status: 'pending',
        name: 'amy',
        requestedAt: new Date(T0.getTime() + 1000),
      });
      await addMember(outingId, {
        status: 'pending',
        name: 'Unique',
        requestedAt: new Date(T0.getTime() + 3000),
      });
      const res = await group(outingId, org).expect(200);
      const body = res.body as {
        adults: Array<{ displayName: string }>;
        requests: Array<{ displayName: string; sameNameAsOther: boolean }>;
      };
      expect(body.adults.map((a) => a.displayName)).toEqual(['Amy', 'Zed']);
      expect(body.requests.map((r) => r.displayName)).toEqual(['amy', 'Second', 'Unique']);
      expect(body.requests.map((r) => r.sameNameAsOther)).toEqual([true, false, false]);
    });

    it('maps children and their guardians', async () => {
      const { outingId, org } = await setup();
      const { member } = await addMember(outingId, { name: 'Guardian Gus' });
      const gone = await addMember(outingId, { name: 'Gone' });
      await prisma.member.update({ where: { id: gone.member.id }, data: { status: 'removed' } });
      await prisma.child.createMany({
        data: [
          { outingId, name: 'Org kid', guardianConfirmedAt: T0 },
          { outingId, name: 'Member kid', guardianMemberId: member.id, guardianConfirmedAt: T0 },
          { outingId, name: 'Needs guardian', ageRange: 'age_3_5' },
        ],
      });
      const res = await group(outingId, org).expect(200);
      const kids = (res.body as { children: Array<{ name: string; guardian: unknown }> }).children;
      const by = (n: string) => kids.find((k) => k.name === n)?.guardian;
      expect(by('Org kid')).toEqual({ kind: 'organizer' });
      expect(by('Member kid')).toEqual({
        kind: 'member',
        memberId: member.id,
        displayName: 'Guardian Gus',
      });
      expect(by('Needs guardian')).toBeNull();
    });
  });

  describe('POST /outings/:id/invitation', () => {
    it('creates a link (201) with a token and the outing end as expiry', async () => {
      const { outingId, org } = await setup();
      const res = await createInvite(outingId, org).expect(201);
      const inv = (res.body as { invitation: { token: string; expiresAt: string } }).invitation;
      expect(inv.token.length).toBeGreaterThan(20);
      expect(inv.expiresAt).toBe(new Date(T0.getTime() + 54 * HOUR).toISOString());
    });

    it('409 group_closed for an unpaid outing', async () => {
      const { outingId, org } = await setup(false);
      const res = await createInvite(outingId, org).expect(409);
      expect(res.body).toMatchObject({ code: 'group_closed' });
    });

    it('rotating revokes the old link and declines its pending requests', async () => {
      const { outingId, org } = await setup();
      const first = await createInvite(outingId, org).expect(201);
      const oldToken = (first.body as { invitation: { token: string } }).invitation.token;
      const { member } = await addMember(outingId, { status: 'pending' });
      const approved = await addMember(outingId, { status: 'approved' });
      const second = await createInvite(outingId, org).expect(201);
      const body = second.body as { invitation: { token: string }; requests: unknown[] };
      expect(body.invitation.token).not.toBe(oldToken);
      expect(body.requests).toEqual([]);
      const declined = await prisma.member.findUniqueOrThrow({ where: { id: member.id } });
      expect(declined.status).toBe('declined');
      expect(declined.decidedAt).toEqual(T0);
      expect(declined.endedAt).toEqual(T0);
      const still = await prisma.member.findUniqueOrThrow({ where: { id: approved.member.id } });
      expect(still.status).toBe('approved');
      const old = await prisma.invitation.findUniqueOrThrow({ where: { token: oldToken } });
      expect(old.revokedAt).toEqual(T0);
    });

    it('a co-organizer can create a link and sees the token', async () => {
      const { outingId } = await setup();
      const { guest } = await addMember(outingId, { role: 'co_organizer' });
      const res = await createInvite(outingId, { guest }).expect(201);
      expect((res.body as { invitation: { token: string } }).invitation.token).toBeTruthy();
    });

    it('404s another organizer', async () => {
      const { outingId } = await setup();
      const other = await signedIn();
      await createInvite(outingId, { session: other.session }).expect(404);
    });
  });

  describe('DELETE /outings/:id/invitation', () => {
    it('turns the link off and declines pending requests', async () => {
      const { outingId, org } = await setup();
      await createInvite(outingId, org).expect(201);
      const { member } = await addMember(outingId, { status: 'pending' });
      const res = await send('delete', `/v1/outings/${outingId}/invitation`, org).expect(200);
      expect(res.body).toMatchObject({ invitation: null, requests: [] });
      const row = await prisma.member.findUniqueOrThrow({ where: { id: member.id } });
      expect(row.status).toBe('declined');
    });

    it('is a no-op without an active link', async () => {
      const { outingId, org } = await setup();
      const res = await send('delete', `/v1/outings/${outingId}/invitation`, org).expect(200);
      expect(res.body).toMatchObject({ invitation: null });
    });

    it('409 group_closed when unpaid', async () => {
      const { outingId, org } = await setup(false);
      await send('delete', `/v1/outings/${outingId}/invitation`, org).expect(409);
    });
  });

  describe('POST members/:memberId/approve', () => {
    const approve = (outingId: string, memberId: string, auth: Auth) =>
      send('post', `/v1/outings/${outingId}/members/${memberId}/approve`, auth);

    it('approves a pending member and stamps decidedAt', async () => {
      const { outingId, org } = await setup();
      const { member } = await addMember(outingId, { status: 'pending', name: 'Pat' });
      h.clock.now = new Date(T0.getTime() + 1000);
      const res = await approve(outingId, member.id, org).expect(201);
      const body = res.body as { requests: unknown[]; adults: Array<{ id: string }> };
      expect(body.requests).toEqual([]);
      expect(body.adults.map((a) => a.id)).toEqual([member.id]);
      const row = await prisma.member.findUniqueOrThrow({ where: { id: member.id } });
      expect(row.decidedAt).toEqual(new Date(T0.getTime() + 1000));
    });

    it('409 member_not_pending for an approved or unknown member', async () => {
      const { outingId, org } = await setup();
      const { member } = await addMember(outingId, { status: 'approved' });
      const res = await approve(outingId, member.id, org).expect(409);
      expect(res.body).toMatchObject({ code: 'member_not_pending' });
      await approve(outingId, randomUUID(), org).expect(409);
    });

    it('cannot approve a member of another outing', async () => {
      const a = await setup();
      const b = await setup();
      const { member } = await addMember(b.outingId, { status: 'pending' });
      await approve(a.outingId, member.id, a.org).expect(409);
    });

    it('409 group_full at the adult cap', async () => {
      const { outingId, org } = await setup();
      const cap = 50;
      const inv = await prisma.invitation.create({
        data: { outingId, token: newToken().raw, expiresAt: new Date(T0.getTime() + 54 * HOUR) },
      });
      await prisma.member.createMany({
        data: Array.from({ length: cap }, (_, i) => ({
          outingId,
          invitationId: inv.id,
          displayName: `Adult ${i}`,
          status: 'approved' as const,
          decidedAt: T0,
        })),
      });
      const { member } = await addMember(outingId, { status: 'pending' });
      const res = await approve(outingId, member.id, org).expect(409);
      expect(res.body).toMatchObject({ code: 'group_full' });
    });

    it('two concurrent approves: one 201, one 409 member_not_pending', async () => {
      const { outingId, org } = await setup();
      const { member } = await addMember(outingId, { status: 'pending' });
      const results = await Promise.all([
        approve(outingId, member.id, org),
        approve(outingId, member.id, org),
      ]);
      const statuses = results.map((r) => r.status).sort();
      expect(statuses).toEqual([201, 409]);
      const loser = results.find((r) => r.status === 409);
      expect(loser?.body).toMatchObject({ code: 'member_not_pending' });
    });

    it('409 group_closed when unpaid', async () => {
      const { outingId, org } = await setup(false);
      const { member } = await addMember(outingId, { status: 'pending' });
      const res = await approve(outingId, member.id, org).expect(409);
      expect(res.body).toMatchObject({ code: 'group_closed' });
    });

    it('a co-organizer can approve; a demoted one gets 403 on the next request', async () => {
      const { outingId } = await setup();
      const co = await addMember(outingId, { role: 'co_organizer', name: 'Co' });
      const p1 = await addMember(outingId, { status: 'pending' });
      const p2 = await addMember(outingId, { status: 'pending' });
      await approve(outingId, p1.member.id, { guest: co.guest }).expect(201);
      await prisma.member.update({ where: { id: co.member.id }, data: { role: 'guest' } });
      const res = await approve(outingId, p2.member.id, { guest: co.guest }).expect(403);
      expect(res.body).toMatchObject({ code: 'not_a_member' });
    });

    it('a removed co-organizer loses access', async () => {
      const { outingId } = await setup();
      const co = await addMember(outingId, { role: 'co_organizer' });
      const p = await addMember(outingId, { status: 'pending' });
      await prisma.member.update({ where: { id: co.member.id }, data: { status: 'removed' } });
      await approve(outingId, p.member.id, { guest: co.guest }).expect(403);
    });

    it('a co-organizer cookie of outing A is useless on outing B (401)', async () => {
      const a = await setup();
      const b = await setup();
      const co = await addMember(a.outingId, { role: 'co_organizer' });
      const p = await addMember(b.outingId, { status: 'pending' });
      // The cookie name embeds A's id, so on B the request carries no B cookie and no session.
      await approve(b.outingId, p.member.id, { guest: co.guest }).expect(401);
      // Even a cookie renamed for B resolves to a member of A, not B.
      await approve(b.outingId, p.member.id, {
        guest: { outingId: b.outingId, raw: co.guest.raw },
      }).expect(403);
    });

    it('a guest session past endsAt grants nothing', async () => {
      const { outingId } = await setup();
      const co = await addMember(outingId, { role: 'co_organizer' });
      h.clock.now = new Date(T0.getTime() + 55 * HOUR);
      await group(outingId, { guest: co.guest }).expect(403);
    });
  });

  describe('decline and decline-all', () => {
    it('declines one pending member', async () => {
      const { outingId, org } = await setup();
      const { member } = await addMember(outingId, { status: 'pending' });
      const res = await send(
        'post',
        `/v1/outings/${outingId}/members/${member.id}/decline`,
        org,
      ).expect(201);
      expect((res.body as { requests: unknown[] }).requests).toEqual([]);
      const row = await prisma.member.findUniqueOrThrow({ where: { id: member.id } });
      expect(row).toMatchObject({ status: 'declined' });
      expect(row.endedAt).toEqual(T0);
      const again = await send(
        'post',
        `/v1/outings/${outingId}/members/${member.id}/decline`,
        org,
      ).expect(409);
      expect(again.body).toMatchObject({ code: 'member_not_pending' });
    });

    it('declines every pending request, leaving approved adults', async () => {
      const { outingId, org } = await setup();
      await addMember(outingId, { status: 'pending' });
      await addMember(outingId, { status: 'pending' });
      const keep = await addMember(outingId, { status: 'approved' });
      const res = await send('post', `/v1/outings/${outingId}/requests/decline-all`, org).expect(
        201,
      );
      const body = res.body as { requests: unknown[]; adults: Array<{ id: string }> };
      expect(body.requests).toEqual([]);
      expect(body.adults.map((a) => a.id)).toEqual([keep.member.id]);
    });

    it('a co-organizer can decline', async () => {
      const { outingId } = await setup();
      const co = await addMember(outingId, { role: 'co_organizer' });
      const p = await addMember(outingId, { status: 'pending' });
      await send('post', `/v1/outings/${outingId}/members/${p.member.id}/decline`, {
        guest: co.guest,
      }).expect(201);
    });
  });

  describe('DELETE members/:memberId', () => {
    const remove = (outingId: string, memberId: string, auth: Auth) =>
      send('delete', `/v1/outings/${outingId}/members/${memberId}`, auth);

    it('removes an approved member, clears the role and ends them', async () => {
      const { outingId, org } = await setup();
      const { member } = await addMember(outingId, { role: 'co_organizer' });
      const res = await remove(outingId, member.id, org).expect(200);
      expect((res.body as { adults: unknown[] }).adults).toEqual([]);
      const row = await prisma.member.findUniqueOrThrow({ where: { id: member.id } });
      expect(row).toMatchObject({ status: 'removed', role: 'guest' });
      expect(row.endedAt).toEqual(T0);
    });

    it("sets a removed guardian's children back to guardian-needed", async () => {
      const { outingId, org } = await setup();
      const { member } = await addMember(outingId, { name: 'Gus' });
      const child = await prisma.child.create({
        data: { outingId, name: 'Kid', guardianMemberId: member.id, guardianConfirmedAt: T0 },
      });
      const res = await remove(outingId, member.id, org).expect(200);
      expect(
        (res.body as { children: Array<{ guardian: unknown }> }).children[0]?.guardian,
      ).toBeNull();
      const row = await prisma.child.findUniqueOrThrow({ where: { id: child.id } });
      expect(row.guardianMemberId).toBeNull();
      expect(row.guardianConfirmedAt).toBeNull();
    });

    it('409 member_not_approved for a pending member', async () => {
      const { outingId, org } = await setup();
      const { member } = await addMember(outingId, { status: 'pending' });
      const res = await remove(outingId, member.id, org).expect(409);
      expect(res.body).toMatchObject({ code: 'member_not_approved' });
    });

    it('a co-organizer can remove a guest but not themselves', async () => {
      const { outingId } = await setup();
      const co = await addMember(outingId, { role: 'co_organizer' });
      const other = await addMember(outingId, { status: 'approved' });
      await remove(outingId, other.member.id, { guest: co.guest }).expect(200);
      const res = await remove(outingId, co.member.id, { guest: co.guest }).expect(403);
      expect(res.body).toMatchObject({ code: 'not_a_member' });
    });

    it('two concurrent removes: one 200, one 409 member_not_approved', async () => {
      const { outingId, org } = await setup();
      const { member } = await addMember(outingId, { status: 'approved' });
      const results = await Promise.all([
        remove(outingId, member.id, org),
        remove(outingId, member.id, org),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    });

    it('409 group_closed when unpaid', async () => {
      const { outingId, org } = await setup(false);
      const { member } = await addMember(outingId, { status: 'approved' });
      await remove(outingId, member.id, org).expect(409);
    });
  });

  describe('PUT /outings/:id/co-organizer', () => {
    const put = (outingId: string, memberId: string | null, auth: Auth) =>
      send('put', `/v1/outings/${outingId}/co-organizer`, auth, { memberId });

    it('sets, moves and clears the one co-organizer', async () => {
      const { outingId, org } = await setup();
      const a = await addMember(outingId, { name: 'A' });
      const b = await addMember(outingId, { name: 'B' });
      let res = await put(outingId, a.member.id, org).expect(200);
      expect(
        (res.body as { adults: Array<{ id: string; role: string }> }).adults.find(
          (x) => x.id === a.member.id,
        )?.role,
      ).toBe('co_organizer');
      res = await put(outingId, b.member.id, org).expect(200);
      const adults = (res.body as { adults: Array<{ id: string; role: string }> }).adults;
      expect(adults.find((x) => x.id === a.member.id)?.role).toBe('guest');
      expect(adults.find((x) => x.id === b.member.id)?.role).toBe('co_organizer');
      res = await put(outingId, null, org).expect(200);
      expect(
        (res.body as { adults: Array<{ role: string }> }).adults.every((x) => x.role === 'guest'),
      ).toBe(true);
    });

    it('409 member_not_approved for a pending, unknown or other-outing member', async () => {
      const { outingId, org } = await setup();
      const other = await setup();
      const pending = await addMember(outingId, { status: 'pending' });
      const foreign = await addMember(other.outingId, { status: 'approved' });
      await put(outingId, pending.member.id, org).expect(409);
      await put(outingId, randomUUID(), org).expect(409);
      await put(outingId, foreign.member.id, org).expect(409);
    });

    it('400 on a bad body', async () => {
      const { outingId, org } = await setup();
      await send('put', `/v1/outings/${outingId}/co-organizer`, org, {}).expect(400);
      await send('put', `/v1/outings/${outingId}/co-organizer`, org, { memberId: 5 }).expect(400);
    });

    it('a co-organizer cannot use it', async () => {
      const { outingId } = await setup();
      const co = await addMember(outingId, { role: 'co_organizer' });
      await put(outingId, null, { guest: co.guest }).expect(401);
      const row = await prisma.member.findUniqueOrThrow({ where: { id: co.member.id } });
      expect(row.role).toBe('co_organizer');
    });

    it('404 for another organizer; 409 group_closed when unpaid', async () => {
      const { outingId } = await setup();
      const other = await signedIn();
      await put(outingId, null, { session: other.session }).expect(404);
      const unpaid = await setup(false);
      await put(unpaid.outingId, null, unpaid.org).expect(409);
    });
  });

  describe('co-organizer response view', () => {
    it('includes the link token but no children editing or co-organizer controls', async () => {
      const { outingId, org } = await setup();
      await createInvite(outingId, org).expect(201);
      const co = await addMember(outingId, { role: 'co_organizer' });
      const res = await group(outingId, { guest: co.guest }).expect(200);
      expect(res.body).toMatchObject({
        open: true,
        canManage: true,
        canEditChildren: false,
        canSetCoOrganizer: false,
        invitation: { token: expect.any(String) },
      });
    });
  });

  describe('pass inactive (suspended entitlement)', () => {
    const suspend = (outingId: string) =>
      prisma.entitlement.update({ where: { outingId }, data: { suspendedAt: T0 } });

    it('403 not_a_member for a co-organizer read; the organizer still reads read-only', async () => {
      const { outingId, org } = await setup();
      const co = await addMember(outingId, { role: 'co_organizer' });
      await suspend(outingId);
      const res = await group(outingId, { guest: co.guest }).expect(403);
      expect(res.body).toMatchObject({ code: 'not_a_member' });
      const own = await group(outingId, org).expect(200);
      expect(own.body).toMatchObject({
        open: false,
        closedReason: 'pass_inactive',
        canManage: false,
      });
    });

    it('409 group_closed for every write', async () => {
      const { outingId, org } = await setup();
      const { member } = await addMember(outingId, { status: 'pending' });
      await suspend(outingId);
      const base = `/v1/outings/${outingId}`;
      const calls: Array<[Method, string, object?]> = [
        ['post', `${base}/invitation`],
        ['delete', `${base}/invitation`],
        ['post', `${base}/members/${member.id}/approve`],
        ['post', `${base}/members/${member.id}/decline`],
        ['post', `${base}/requests/decline-all`],
        ['delete', `${base}/members/${member.id}`],
        ['put', `${base}/co-organizer`, { memberId: null }],
      ];
      for (const [method, path, body] of calls) {
        const res = await send(method, path, org, body).expect(409);
        expect(res.body).toMatchObject({ code: 'group_closed' });
      }
    });
  });

  describe('co-organizer link and request management', () => {
    it('can decline all and turn the link off', async () => {
      const { outingId, org } = await setup();
      await createInvite(outingId, org).expect(201);
      const co = await addMember(outingId, { role: 'co_organizer' });
      await addMember(outingId, { status: 'pending' });
      await addMember(outingId, { status: 'pending' });
      const res = await send('post', `/v1/outings/${outingId}/requests/decline-all`, {
        guest: co.guest,
      }).expect(201);
      expect((res.body as { requests: unknown[] }).requests).toEqual([]);
      const off = await send('delete', `/v1/outings/${outingId}/invitation`, {
        guest: co.guest,
      }).expect(200);
      expect(off.body).toMatchObject({ invitation: null });
    });
  });
});
