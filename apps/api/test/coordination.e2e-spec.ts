import { INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@rallvo/database';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { CoordinationResponse } from '@rallvo/shared';
import { AppModule } from '../src/app.module';
import { CoordinationController } from '../src/coordination/coordination.controller';
import { createApp } from '../src/app.setup';
import { hashToken, newToken } from '../src/auth/domain/tokens';
import { CLOCK } from '../src/common/clock';
import { EMAIL_PROVIDER } from '../src/integrations/email/email-provider';
import { FakeEmailProvider } from '../src/integrations/email/fake-email.provider';
import { FakePushProvider } from '../src/integrations/push/fake-push.provider';
import { PUSH_PROVIDER } from '../src/integrations/push/push-provider';
import { CoordinationPushService } from '../src/coordination/coordination-push.service';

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
  pushFake: FakePushProvider;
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
  const pushFake = new FakePushProvider();
  const clock = { now: new Date(T0) };
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(EMAIL_PROVIDER)
    .useValue(fake)
    .overrideProvider(PUSH_PROVIDER)
    .useValue(pushFake)
    .overrideProvider(CLOCK)
    .useValue(() => new Date(clock.now))
    .compile();
  const app = await createApp(moduleRef);
  await app.init();
  return {
    app,
    fake,
    pushFake,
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
const freshIp = () => `10.7.${Math.floor(++ipCounter / 250)}.${(ipCounter % 250) + 1}`;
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

describe('Coordination (integration)', () => {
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

  /** A member + guest session inserted directly (the join route comes later). */
  const addMember = async (
    outingId: string,
    over: {
      status?: 'pending' | 'approved' | 'declined' | 'removed' | 'left';
      sessionExpiresAt?: Date;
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
        decidedAt: status !== 'pending' ? (over.decidedAt ?? new Date(T0)) : null,
      },
    });
    const token = newToken();
    await prisma.guestSession.create({
      data: {
        tokenHash: hashToken(token.raw),
        memberId: member.id,
        expiresAt: over.sessionExpiresAt ?? new Date(T0.getTime() + 54 * HOUR),
      },
    });
    return { member, guest: { outingId, raw: token.raw } as { outingId: string; raw: string } };
  };

  /** A child plus a report row seeded directly (no write routes in this task). */
  const addChild = (outingId: string, name = 'Ada') =>
    prisma.child.create({ data: { outingId, name } });

  const addReport = (
    outingId: string,
    childId: string,
    over: {
      memberId?: string | null;
      kind?: 'with_me' | 'can_see' | 'saw_earlier' | 'no_longer';
      place?: string;
      at?: Date;
      questionId?: string;
    } = {},
  ) =>
    prisma.childReport.create({
      data: {
        outingId,
        childId,
        memberId: over.memberId ?? null,
        kind: over.kind ?? 'with_me',
        place: over.place ?? null,
        tappedAt: over.at ?? T0,
        receivedAt: over.at ?? T0,
        late: false,
        questionId: over.questionId ?? null,
      },
    });

  const addQuestion = (
    outingId: string,
    childId: string,
    over: {
      askedByMemberId?: string | null;
      status?: 'open' | 'resolved' | 'unresolved' | 'canceled';
      createdAt?: Date;
      closedAt?: Date;
    } = {},
  ) =>
    prisma.whereaboutsQuestion.create({
      data: {
        outingId,
        childId,
        askedByMemberId: over.askedByMemberId ?? null,
        status: over.status ?? 'open',
        createdAt: over.createdAt ?? T0,
        closedAt: over.closedAt ?? null,
        closedByOrganizer: over.closedAt !== undefined,
      },
    });

  const addReply = (
    questionId: string,
    over: {
      memberId?: string | null;
      kind?: 'with_me' | 'can_see' | 'saw_earlier' | 'not_with_me' | 'checking' | 'unable';
      reportId?: string | null;
      at?: Date;
    } = {},
  ) =>
    prisma.questionReply.create({
      data: {
        questionId,
        memberId: over.memberId ?? null,
        kind: over.kind ?? 'checking',
        reportId: over.reportId ?? null,
        tappedAt: over.at ?? T0,
        receivedAt: over.at ?? T0,
        late: false,
      },
    });

  const coordination = (outingId: string, auth: Auth) =>
    send('get', `/v1/outings/${outingId}/coordination`, auth);

  const keysDeep = (value: unknown, out: string[] = []): string[] => {
    if (Array.isArray(value)) value.forEach((v) => keysDeep(v, out));
    else if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) {
        out.push(k);
        keysDeep(v, out);
      }
    }
    return out;
  };

  describe('GET /outings/:id/coordination', () => {
    it('gives the organizer an empty dashboard', async () => {
      const { outingId, org } = await setup();
      await addChild(outingId);
      const res = await coordination(outingId, org).expect(200);
      const body = res.body as CoordinationResponse;
      expect(body.open).toBe(true);
      expect(body.closedReason).toBeNull();
      expect(body.serverNow).toBe(T0.toISOString());
      expect(body.viewer).toMatchObject({ participantId: 'organizer', canCancelAny: true });
      expect(body.children).toHaveLength(1);
      expect(body.children[0]?.state).toBe('none');
      expect(body.questions).toEqual([]);
      expect(body.participants).toEqual([
        { id: 'organizer', displayName: 'Test Organizer', role: 'organizer' },
      ]);
    });

    it('lets an approved guest and a co-organizer read, with the right manage flag', async () => {
      const { outingId } = await setup();
      const guest = await addMember(outingId, { name: 'Gus' });
      const co = await addMember(outingId, { name: 'Cleo', role: 'co_organizer' });
      const g = await coordination(outingId, { guest: guest.guest }).expect(200);
      expect((g.body as CoordinationResponse).viewer).toEqual({
        participantId: guest.member.id,
        displayName: 'Gus',
        canCancelAny: false,
      });
      const c = await coordination(outingId, { guest: co.guest }).expect(200);
      expect((c.body as CoordinationResponse).viewer.canCancelAny).toBe(true);
    });

    it('lists participants organizer first, then approved members by decidedAt', async () => {
      const { outingId, org } = await setup();
      await addMember(outingId, { name: 'Second', decidedAt: new Date(T0.getTime() + 2000) });
      await addMember(outingId, { name: 'First', decidedAt: new Date(T0.getTime() + 1000) });
      await addMember(outingId, { name: 'Gone', status: 'removed' });
      await addMember(outingId, { name: 'Waiting', status: 'pending' });
      const res = await coordination(outingId, org).expect(200);
      expect((res.body as CoordinationResponse).participants.map((p) => p.displayName)).toEqual([
        'Test Organizer',
        'First',
        'Second',
      ]);
    });

    it('is 401 with no cookie and 404 for another organizer', async () => {
      const { outingId } = await setup();
      await coordination(outingId, {}).expect(401);
      const other = await signedIn();
      await coordination(outingId, { session: other.session }).expect(404);
    });

    it.each(['pending', 'declined', 'removed', 'left'] as const)(
      'is 403 not_a_member for a %s guest',
      async (status) => {
        const { outingId } = await setup();
        const { guest } = await addMember(outingId, { status });
        const res = await coordination(outingId, { guest }).expect(403);
        expect((res.body as { code: string }).code).toBe('not_a_member');
      },
    );

    it('is 403 for an expired guest session', async () => {
      const { outingId } = await setup();
      const { guest } = await addMember(outingId);
      h.clock.now = new Date(T0.getTime() + 55 * HOUR);
      await coordination(outingId, { guest }).expect(403);
    });

    it('is 403 once a guest is removed after the guard would have passed', async () => {
      const { outingId } = await setup();
      const { guest, member } = await addMember(outingId);
      await coordination(outingId, { guest }).expect(200);
      await prisma.member.update({ where: { id: member.id }, data: { status: 'removed' } });
      await coordination(outingId, { guest }).expect(403);
    });

    it('is 404 for the organizer of a cancelled outing', async () => {
      const { outingId, org } = await setup();
      await prisma.outing.update({ where: { id: outingId }, data: { status: 'canceled' } });
      await coordination(outingId, org).expect(404);
    });

    it('closes for guests but not the organizer on an unpaid outing', async () => {
      const { outingId, org } = await setup(false);
      const { guest } = await addMember(outingId);
      const o = await coordination(outingId, org).expect(200);
      expect(o.body).toMatchObject({ open: false, closedReason: 'unpaid' });
      const g = await coordination(outingId, { guest }).expect(409);
      expect((g.body as { code: string }).code).toBe('group_closed');
    });

    it('closes for guests but not the organizer once the outing has ended', async () => {
      const { outingId, org } = await setup();
      const { guest } = await addMember(outingId, {
        sessionExpiresAt: new Date(T0.getTime() + 100 * HOUR),
      });
      h.clock.now = new Date(T0.getTime() + 55 * HOUR);
      const o = await coordination(outingId, org).expect(200);
      expect(o.body).toMatchObject({ open: false, closedReason: 'ended' });
      await coordination(outingId, { guest }).expect(409);
    });

    it('has no notifyStatus, email or token key anywhere', async () => {
      const { outingId, org } = await setup();
      const { member } = await addMember(outingId);
      const child = await addChild(outingId);
      const report = await addReport(outingId, child.id, { memberId: member.id, place: 'Pool' });
      const q = await addQuestion(outingId, child.id);
      await addReply(q.id, { memberId: member.id, kind: 'with_me', reportId: report.id });
      const res = await coordination(outingId, org).expect(200);
      const keys = keysDeep(res.body).map((k) => k.toLowerCase());
      for (const bad of ['notifystatus', 'email', 'token']) {
        expect(keys.filter((k) => k.includes(bad))).toEqual([]);
      }
    });

    it('counts a whereabouts reply and its linked report once', async () => {
      const { outingId, org } = await setup();
      const { member } = await addMember(outingId, { name: 'Gus' });
      const child = await addChild(outingId);
      const q = await addQuestion(outingId, child.id);
      const report = await addReport(outingId, child.id, {
        memberId: member.id,
        place: 'Pool',
        questionId: q.id,
      });
      await addReply(q.id, {
        memberId: member.id,
        kind: 'with_me',
        reportId: report.id,
        at: new Date(T0.getTime() + 1000),
      });
      const res = await coordination(outingId, org).expect(200);
      const c = (res.body as CoordinationResponse).children[0];
      expect(c?.latest).toMatchObject({ source: 'report', id: report.id, place: 'Pool' });
      expect(c?.state).toBe('with');
      expect(c?.withNow).toHaveLength(1);
      expect(c?.recent).toHaveLength(1);
      expect(c?.others).toEqual([]);
      expect(c?.openQuestionId).toBe(q.id);
      const view = (res.body as CoordinationResponse).questions[0];
      expect(view?.repliedCount).toBe(1);
      expect(view?.asked.find((a) => a.by.displayName === 'Gus')?.latest?.place).toBe('Pool');
      expect(view?.canMarkSorted).toBe(true);
    });

    it('treats a reply with no report as a statement (unclaimed)', async () => {
      const { outingId, org } = await setup();
      const { member } = await addMember(outingId);
      const child = await addChild(outingId);
      const q = await addQuestion(outingId, child.id);
      await addReply(q.id, { memberId: member.id, kind: 'checking' });
      const res = await coordination(outingId, org).expect(200);
      expect((res.body as CoordinationResponse).children[0]?.state).toBe('unclaimed');
    });

    it('orders questions open first, then closed within 60 minutes newest-closed first', async () => {
      const { outingId, org } = await setup();
      const a = await addChild(outingId, 'A');
      const b = await addChild(outingId, 'B');
      const c = await addChild(outingId, 'C');
      const d = await addChild(outingId, 'D');
      h.clock.now = new Date(T0.getTime() + 2 * HOUR);
      const at = (minAgo: number) => new Date(h.clock.now.getTime() - minAgo * 60_000);
      const old = await addQuestion(outingId, a.id, { status: 'resolved', closedAt: at(61) });
      const older = await addQuestion(outingId, b.id, { status: 'canceled', closedAt: at(30) });
      const newer = await addQuestion(outingId, c.id, { status: 'unresolved', closedAt: at(5) });
      const open = await addQuestion(outingId, d.id, { createdAt: at(90) });
      const res = await coordination(outingId, org).expect(200);
      const ids = (res.body as CoordinationResponse).questions.map((q) => q.id);
      expect(ids).toEqual([open.id, newer.id, older.id]);
      expect(ids).not.toContain(old.id);
    });

    it('has no Throttle metadata on the controller', () => {
      const keys = (target: object) =>
        Reflect.getMetadataKeys(target).filter((k: unknown) => String(k).includes('THROTTLER'));
      expect(keys(CoordinationController)).toEqual([]);
      expect(keys(CoordinationController.prototype.get)).toEqual([]);
      const guards = Reflect.getMetadata('__guards__', CoordinationController.prototype.get) as {
        name: string;
      }[];
      expect(guards.map((g) => g.name)).not.toContain('ThrottlerGuard');
    });
  });
  describe('writes', () => {
    const post = (outingId: string, path: string, auth: Auth, body: object) =>
      send('post', `/v1/outings/${outingId}/coordination/${path}`, auth, body);
    const report = (
      outingId: string,
      auth: Auth,
      childId: string,
      over: Record<string, unknown> = {},
    ) =>
      post(outingId, 'reports', auth, {
        childId,
        kind: 'with_me',
        elapsedMs: 0,
        clientRef: randomUUID(),
        ...over,
      });
    const ask = (
      outingId: string,
      auth: Auth,
      childId: string,
      over: Record<string, unknown> = {},
    ) =>
      post(outingId, 'questions', auth, {
        childId,
        elapsedMs: 0,
        clientRef: randomUUID(),
        ...over,
      });
    const reply = (
      outingId: string,
      auth: Auth,
      questionId: string,
      over: Record<string, unknown> = {},
    ) =>
      post(outingId, `questions/${questionId}/replies`, auth, {
        kind: 'checking',
        elapsedMs: 0,
        clientRef: randomUUID(),
        ...over,
      });
    const close = (
      outingId: string,
      auth: Auth,
      questionId: string,
      outcome: string,
      clientRef = randomUUID(),
    ) => post(outingId, `questions/${questionId}/close`, auth, { outcome, clientRef });
    const code = (res: { body: unknown }) => (res.body as { code: string }).code;
    const state = (res: { body: unknown }) => res.body as CoordinationResponse;

    describe('reports', () => {
      it('records a report and updates the badge', async () => {
        const { outingId, org } = await setup();
        const child = await addChild(outingId);
        const res = await report(outingId, org, child.id, { place: '  Pool\u0000 ' }).expect(201);
        const c = state(res).children[0];
        expect(c?.state).toBe('with');
        expect(c?.latest).toMatchObject({ kind: 'with_me', place: 'Pool', late: false });
        expect(c?.viewerCanEndClaim).toBe(true);
        expect(c?.recent).toHaveLength(1);
      });

      it('sets late at 3 minutes and clamps tappedAt at 30 minutes', async () => {
        const { outingId, org } = await setup();
        const child = await addChild(outingId);
        const late = await report(outingId, org, child.id, { elapsedMs: 180000 }).expect(201);
        expect(state(late).children[0]?.latest).toMatchObject({
          late: true,
          at: new Date(T0.getTime() - 180000).toISOString(),
        });
        const child2 = await addChild(outingId, 'Bo');
        const clamped = await report(outingId, org, child2.id, {
          kind: 'can_see',
          elapsedMs: 3 * HOUR,
        }).expect(201);
        expect(state(clamped).children[1]?.latest?.at).toBe(
          new Date(T0.getTime() - 30 * 60_000).toISOString(),
        );
      });

      it('stores observedAt for saw_earlier', async () => {
        const { outingId, org } = await setup();
        const child = await addChild(outingId);
        const res = await report(outingId, org, child.id, {
          kind: 'saw_earlier',
          observedMinutesAgo: 10,
        }).expect(201);
        expect(state(res).children[0]?.latest?.observedAt).toBe(
          new Date(T0.getTime() - 10 * 60_000).toISOString(),
        );
      });

      it('is 404 for a child of another outing', async () => {
        const a = await setup();
        const b = await setup();
        const foreign = await addChild(b.outingId);
        const res = await report(a.outingId, a.org, foreign.id).expect(404);
        expect(code(res)).toBe('not_found');
      });

      it('is 409 group_closed on a closed group for organizer and guest', async () => {
        const { outingId, org } = await setup(false);
        const { guest } = await addMember(outingId);
        const child = await addChild(outingId);
        expect(code(await report(outingId, org, child.id).expect(409))).toBe('group_closed');
        expect(code(await report(outingId, { guest }, child.id).expect(409))).toBe('group_closed');
      });

      it('is 403 for a removed guest', async () => {
        const { outingId } = await setup();
        const { guest, member } = await addMember(outingId);
        const child = await addChild(outingId);
        await prisma.member.update({ where: { id: member.id }, data: { status: 'removed' } });
        await report(outingId, { guest }, child.id).expect(403);
      });

      it('is 409 not_with_child for no_longer without a claim, 201 with one', async () => {
        const { outingId, org } = await setup();
        const child = await addChild(outingId);
        expect(code(await report(outingId, org, child.id, { kind: 'no_longer' }).expect(409))).toBe(
          'not_with_child',
        );
        await report(outingId, org, child.id).expect(201);
        h.clock.now = new Date(T0.getTime() + 1000);
        const res = await report(outingId, org, child.id, { kind: 'no_longer' }).expect(201);
        expect(state(res).children[0]?.viewerCanEndClaim).toBe(false);
      });

      it('orders statements with the same receivedAt by insert order, every time', async () => {
        const { outingId, org } = await setup();
        // The clock does not move: every write below has the same receivedAt.
        for (let i = 0; i < 6; i += 1) {
          const child = await addChild(outingId, `Same Time ${i}`);
          await report(outingId, org, child.id).expect(201);
          const ended = await report(outingId, org, child.id, { kind: 'no_longer' }).expect(201);
          const after = state(ended).children.find((c) => c.id === child.id);
          expect(after?.state).toBe('unclaimed');
          expect(after?.latest?.kind).toBe('no_longer');
          expect(after?.viewerCanEndClaim).toBe(false);
          // The newest statement is no_longer, so a second one has no claim to end.
          expect(
            code(await report(outingId, org, child.id, { kind: 'no_longer' }).expect(409)),
          ).toBe('not_with_child');
          const again = await report(outingId, org, child.id).expect(201);
          expect(state(again).children.find((c) => c.id === child.id)?.state).toBe('with');
        }
      });

      it('writes one row for a duplicate clientRef', async () => {
        const { outingId, org } = await setup();
        const child = await addChild(outingId);
        const clientRef = randomUUID();
        await report(outingId, org, child.id, { clientRef }).expect(201);
        const again = await report(outingId, org, child.id, { clientRef }).expect(200);
        expect(state(again).children[0]?.recent).toHaveLength(1);
        expect(await prisma.childReport.count({ where: { childId: child.id } })).toBe(1);
      });

      it('rejects invalid bodies with 400', async () => {
        const { outingId, org } = await setup();
        const child = await addChild(outingId);
        const bad: Record<string, unknown>[] = [
          { extra: 1 },
          { childId: 'nope' },
          { observedMinutesAgo: 7, kind: 'saw_earlier' },
          { observedMinutesAgo: 5 }, // not saw_earlier
          { kind: 'no_longer', place: 'x' },
          { place: 'x'.repeat(61) },
          { elapsedMs: -1 },
          { elapsedMs: 1.5 },
          { clientRef: 'nope' },
        ];
        for (const over of bad) await report(outingId, org, child.id, over).expect(400);
        expect(await prisma.childReport.count({ where: { childId: child.id } })).toBe(0);
      });

      it('rejects JSON null for optional fields with 400', async () => {
        const { outingId, org } = await setup();
        const child = await addChild(outingId);
        await report(outingId, org, child.id, { place: null }).expect(400);
        await report(outingId, org, child.id, {
          kind: 'saw_earlier',
          observedMinutesAgo: null,
        }).expect(400);
        await report(outingId, org, child.id, { observedMinutesAgo: null }).expect(400);
        await ask(outingId, org, child.id, { text: null }).expect(400);
        const q = await addQuestion(outingId, child.id);
        await reply(outingId, org, q.id, { kind: 'with_me', place: null }).expect(400);
        expect(await prisma.childReport.count({ where: { childId: child.id } })).toBe(0);
      });

      it('treats control-character-only place as absent', async () => {
        const { outingId, org } = await setup();
        const child = await addChild(outingId);
        const res = await report(outingId, org, child.id, { place: '\u0001\u0002 ' }).expect(201);
        expect(state(res).children[0]?.latest?.place).toBeNull();
      });

      it('limits 30 writes a minute and does not count replays', async () => {
        const { outingId, org } = await setup();
        const child = await addChild(outingId);
        const first = randomUUID();
        await report(outingId, org, child.id, { clientRef: first }).expect(201);
        for (let i = 0; i < 29; i++) await report(outingId, org, child.id).expect(201);
        const over = await report(outingId, org, child.id).expect(429);
        expect(code(over)).toBe('too_many_actions');
        await report(outingId, org, child.id, { clientRef: first }).expect(200);
        h.clock.now = new Date(T0.getTime() + 61_000);
        await report(outingId, org, child.id).expect(201);
      });

      it("no longer counts a removed guest's fresh with_me for Sorted", async () => {
        const { outingId, org } = await setup();
        const { guest, member } = await addMember(outingId, { name: 'Gus' });
        const child = await addChild(outingId);
        await report(outingId, { guest }, child.id).expect(201);
        const q = (await ask(outingId, org, child.id).expect(201)).body as CoordinationResponse;
        const qid = q.questions[0]?.id as string;
        await prisma.member.update({ where: { id: member.id }, data: { status: 'removed' } });
        expect(code(await close(outingId, org, qid, 'resolved').expect(409))).toBe(
          'not_sorted_yet',
        );
      });
    });

    describe('questions', () => {
      it('asks, returns the open question and pushRecipients stay out of the body', async () => {
        const { outingId, org } = await setup();
        await addMember(outingId, { name: 'Gus' });
        const child = await addChild(outingId);
        const res = await ask(outingId, org, child.id, { text: ' Anyone? ' }).expect(201);
        const b = state(res);
        expect(b.children[0]?.openQuestionId).toBe(b.questions[0]?.id);
        expect(b.questions[0]).toMatchObject({
          status: 'open',
          text: 'Anyone?',
          askedCount: 1,
          repliedCount: 0,
        });
        expect(b.questions[0]?.timeline[0]).toMatchObject({ kind: 'asked' });
        expect(JSON.stringify(res.body)).not.toContain('pushRecipients');
      });

      it('asking twice returns 200 with the same id', async () => {
        const { outingId, org } = await setup();
        const { guest } = await addMember(outingId);
        const child = await addChild(outingId);
        const one = await ask(outingId, org, child.id).expect(201);
        const two = await ask(outingId, { guest }, child.id).expect(200);
        expect(state(two).questions).toHaveLength(1);
        expect(state(two).questions[0]?.id).toBe(state(one).questions[0]?.id);
      });

      it('makes one question for two concurrent asks', async () => {
        const { outingId, org } = await setup();
        const { guest } = await addMember(outingId);
        const child = await addChild(outingId);
        const [a, b] = await Promise.all([
          ask(outingId, org, child.id),
          ask(outingId, { guest }, child.id),
        ]);
        expect([a.status, b.status].sort()).toEqual([200, 201]);
        expect(await prisma.whereaboutsQuestion.count({ where: { childId: child.id } })).toBe(1);
      });

      it('is 404 for a foreign child and 429 on the 6th question in 15 minutes', async () => {
        const { outingId, org } = await setup();
        const other = await setup();
        await ask(outingId, org, (await addChild(other.outingId)).id).expect(404);
        for (let i = 0; i < 5; i++) {
          const c = await addChild(outingId, `C${i}`);
          await ask(outingId, org, c.id).expect(201);
        }
        const c6 = await addChild(outingId, 'C6');
        expect(code(await ask(outingId, org, c6.id).expect(429))).toBe('too_many_questions');
        h.clock.now = new Date(T0.getTime() + 16 * 60_000);
        await ask(outingId, org, c6.id).expect(201);
      });

      it('rejects bad bodies and treats blank text as absent', async () => {
        const { outingId, org } = await setup();
        const child = await addChild(outingId);
        await ask(outingId, org, child.id, { text: 'x'.repeat(141) }).expect(400);
        await ask(outingId, org, child.id, { extra: 1 }).expect(400);
        const res = await ask(outingId, org, child.id, { text: '\u0007  ' }).expect(201);
        expect(state(res).questions[0]?.text).toBeNull();
      });

      it('is 409 group_closed for an organizer on a closed group', async () => {
        const { outingId, org } = await setup(false);
        const child = await addChild(outingId);
        expect(code(await ask(outingId, org, child.id).expect(409))).toBe('group_closed');
      });

      it('replays an ask after the question closed without making a new one', async () => {
        const { outingId, org } = await setup();
        const child = await addChild(outingId);
        const clientRef = randomUUID();
        const one = await ask(outingId, org, child.id, { clientRef }).expect(201);
        const qid = state(one).questions[0]?.id as string;
        await close(outingId, org, qid, 'canceled').expect(200);
        const again = await ask(outingId, org, child.id, { clientRef }).expect(200);
        expect(state(again).questions[0]?.status).toBe('canceled');
        expect(await prisma.whereaboutsQuestion.count({ where: { childId: child.id } })).toBe(1);
      });
    });

    describe('replies', () => {
      it('records a non-whereabouts reply', async () => {
        const { outingId, org } = await setup();
        const { guest } = await addMember(outingId, { name: 'Gus' });
        const child = await addChild(outingId);
        const qid = state(await ask(outingId, org, child.id).expect(201)).questions[0]
          ?.id as string;
        const res = await reply(outingId, { guest }, qid, { kind: 'checking' }).expect(201);
        const q = state(res).questions[0];
        expect(q?.repliedCount).toBe(1);
        expect(q?.timeline.map((t) => t.kind)).toEqual(['asked', 'reply']);
        expect(await prisma.childReport.count({ where: { childId: child.id } })).toBe(0);
      });

      it('moves the badge for a whereabouts reply and links the report', async () => {
        const { outingId, org } = await setup();
        const { guest } = await addMember(outingId, { name: 'Gus' });
        const child = await addChild(outingId);
        const qid = state(await ask(outingId, org, child.id).expect(201)).questions[0]
          ?.id as string;
        const res = await reply(outingId, { guest }, qid, {
          kind: 'with_me',
          place: 'Pool',
        }).expect(201);
        expect(state(res).children[0]).toMatchObject({ state: 'with' });
        expect(state(res).children[0]?.recent).toHaveLength(1);
        const row = await prisma.questionReply.findFirstOrThrow({ where: { questionId: qid } });
        expect(row.reportId).not.toBeNull();
        const rep = await prisma.childReport.findUniqueOrThrow({ where: { id: row.reportId! } });
        expect(rep).toMatchObject({ questionId: qid, place: 'Pool' });
      });

      it('is 404 for a foreign question and 409 for a closed one', async () => {
        const a = await setup();
        const b = await setup();
        const bq = await addQuestion(b.outingId, (await addChild(b.outingId)).id);
        await reply(a.outingId, a.org, bq.id).expect(404);
        const child = await addChild(a.outingId);
        const q = await addQuestion(a.outingId, child.id, {
          status: 'canceled',
          closedAt: T0,
        });
        expect(code(await reply(a.outingId, a.org, q.id).expect(409))).toBe('question_closed');
      });

      it('rejects place on checking and observedMinutesAgo off saw_earlier', async () => {
        const { outingId, org } = await setup();
        const q = await addQuestion(outingId, (await addChild(outingId)).id);
        await reply(outingId, org, q.id, { kind: 'checking', place: 'x' }).expect(400);
        await reply(outingId, org, q.id, { kind: 'with_me', observedMinutesAgo: 5 }).expect(400);
      });
    });

    describe('close', () => {
      const withQuestion = async () => {
        const base = await setup();
        const starter = await addMember(base.outingId, { name: 'Gus' });
        const other = await addMember(base.outingId, { name: 'Pat' });
        const child = await addChild(base.outingId);
        const res = await ask(base.outingId, { guest: starter.guest }, child.id).expect(201);
        return { ...base, starter, other, child, qid: state(res).questions[0]?.id as string };
      };

      it('is 409 not_sorted_yet without a current with_me', async () => {
        const { outingId, org, qid } = await withQuestion();
        expect(code(await close(outingId, org, qid, 'resolved').expect(409))).toBe(
          'not_sorted_yet',
        );
      });

      it('lets a plain guest who did not ask mark Sorted, storing the names', async () => {
        const { outingId, other, starter, child, qid } = await withQuestion();
        await report(outingId, { guest: starter.guest }, child.id).expect(201);
        const res = await close(outingId, { guest: other.guest }, qid, 'resolved').expect(200);
        expect(state(res).questions[0]).toMatchObject({ status: 'resolved' });
        const row = await prisma.whereaboutsQuestion.findUniqueOrThrow({ where: { id: qid } });
        expect(row.sortedWith).toBe('Gus');
        expect(row.closedByMemberId).toBe(other.member.id);
        expect(state(res).children[0]?.openQuestionId).toBeNull();
      });

      it("is 403 cannot_close when a plain guest cancels another's question", async () => {
        const { outingId, other, qid } = await withQuestion();
        expect(
          code(await close(outingId, { guest: other.guest }, qid, 'canceled').expect(403)),
        ).toBe('cannot_close');
        await close(outingId, { guest: other.guest }, qid, 'unresolved').expect(403);
      });

      it('lets the asker and the organizer cancel', async () => {
        const a = await withQuestion();
        await close(a.outingId, { guest: a.starter.guest }, a.qid, 'canceled').expect(200);
        const b = await withQuestion();
        const res = await close(b.outingId, b.org, b.qid, 'unresolved').expect(200);
        const row = await prisma.whereaboutsQuestion.findUniqueOrThrow({ where: { id: b.qid } });
        expect(row.closedByOrganizer).toBe(true);
        expect(state(res).questions[0]?.status).toBe('unresolved');
      });

      it('is 403 for a co-organizer demoted before the write', async () => {
        const base = await setup();
        const co = await addMember(base.outingId, { role: 'co_organizer', name: 'Cleo' });
        const asker = await addMember(base.outingId, { name: 'Gus' });
        const child = await addChild(base.outingId);
        const qid = state(await ask(base.outingId, { guest: asker.guest }, child.id).expect(201))
          .questions[0]?.id as string;
        await prisma.member.update({ where: { id: co.member.id }, data: { role: 'guest' } });
        await close(base.outingId, { guest: co.guest }, qid, 'canceled').expect(403);
      });

      it('same outcome twice is 200, a different outcome is 409', async () => {
        const { outingId, org, qid } = await withQuestion();
        await close(outingId, org, qid, 'canceled').expect(200);
        await close(outingId, org, qid, 'canceled').expect(200);
        expect(code(await close(outingId, org, qid, 'unresolved').expect(409))).toBe(
          'question_closed',
        );
      });

      it('re-sending Sorted after the claim lapsed is 200', async () => {
        const { outingId, org, starter, child, qid } = await withQuestion();
        await report(outingId, { guest: starter.guest }, child.id).expect(201);
        await close(outingId, org, qid, 'resolved').expect(200);
        h.clock.now = new Date(T0.getTime() + 20 * 60_000);
        await close(outingId, org, qid, 'resolved').expect(200);
      });

      it('is 404 for a foreign question', async () => {
        const a = await setup();
        const b = await setup();
        const bq = await addQuestion(b.outingId, (await addChild(b.outingId)).id);
        await close(a.outingId, a.org, bq.id, 'canceled').expect(404);
      });
    });

    describe('write logs', () => {
      afterEach(() => jest.restoreAllMocks());

      it('logs one line per committed write with event, outingId and kind only', async () => {
        const { outingId, org } = await setup();
        const m = await addMember(outingId, { name: 'Logan' });
        const child = await addChild(outingId, 'Zed Childname');
        const spy = jest.spyOn(Logger.prototype, 'log');
        const coordinationLines = () =>
          spy.mock.calls
            .map((c) => c[0] as { event?: string })
            .filter((l) => typeof l === 'object' && l.event?.startsWith('coordination.'))
            .filter((l) => l.event !== 'coordination.push');

        const ref = randomUUID();
        await report(outingId, org, child.id, { place: 'Secret pool', clientRef: ref }).expect(201);
        await report(outingId, org, child.id, { place: 'Secret pool', clientRef: ref }).expect(200);
        const q = state(await ask(outingId, org, child.id, { text: 'Secret text' }).expect(201))
          .questions[0]!;
        await ask(outingId, org, child.id).expect(200);
        await reply(outingId, { guest: m.guest }, q.id, { kind: 'checking' }).expect(201);
        h.clock.now = new Date(T0.getTime() + 1000);
        await close(outingId, org, q.id, 'resolved').expect(200);
        await close(outingId, org, q.id, 'resolved').expect(200);

        expect(coordinationLines()).toEqual([
          { event: 'coordination.report', outingId, kind: 'with_me' },
          { event: 'coordination.question', outingId },
          { event: 'coordination.reply', outingId, kind: 'checking' },
          { event: 'coordination.closed', outingId, kind: 'resolved' },
        ]);
        const all = JSON.stringify(spy.mock.calls);
        for (const secret of ['Secret', 'Zed', 'Logan', child.id])
          expect(all).not.toContain(secret);
      });

      it('logs a reminder only when one was recorded', async () => {
        const { outingId, org } = await setup();
        await addMember(outingId);
        const child = await addChild(outingId);
        const q = state(await ask(outingId, org, child.id).expect(201)).questions[0]!;
        const spy = jest.spyOn(Logger.prototype, 'log');
        await post(outingId, `questions/${q.id}/reminders`, org, {
          clientRef: randomUUID(),
        }).expect(201);
        expect(spy.mock.calls.map((c) => c[0])).toContainEqual({
          event: 'coordination.reminder',
          outingId,
        });
      });
    });

    describe('push and reminders', () => {
      let epN = 0;
      const subscribe = (outingId: string, memberId: string | null) =>
        prisma.pushSubscription.create({
          data: {
            outingId,
            memberId,
            endpoint: `https://fcm.googleapis.com/fcm/send/coord-${randomUUID()}-${++epN}`,
            p256dh: 'p',
            auth: 'a',
          },
        });
      const idle = () => h.app.get(CoordinationPushService).idle();
      const sentTo = (endpoint: string) =>
        h.pushFake.sent.filter((s) => s.target.endpoint === endpoint).map((s) => s.payload);
      const remind = (
        outingId: string,
        auth: Auth,
        questionId: string,
        clientRef: string = randomUUID(),
      ) => post(outingId, `questions/${questionId}/reminders`, auth, { clientRef });

      beforeEach(() => {
        h.pushFake.sent.length = 0;
      });

      it('pushes a question to every other approved participant with a subscription', async () => {
        const { outingId, org } = await setup();
        const asker = await addMember(outingId, { name: 'Asker' });
        const other = await addMember(outingId, { name: 'Other' });
        const left = await addMember(outingId, { status: 'left', name: 'Gone' });
        await addMember(outingId, { name: 'NoSub' });
        const child = await addChild(outingId, 'Zed Childname');
        const subOrg = await subscribe(outingId, null);
        const subAsker = await subscribe(outingId, asker.member.id);
        const subOther = await subscribe(outingId, other.member.id);
        const subLeft = await subscribe(outingId, left.member.id);
        await ask(outingId, { guest: asker.guest }, child.id, { text: 'Secret place text' }).expect(
          201,
        );
        await idle();
        expect(h.pushFake.sent).toHaveLength(2);
        expect(sentTo(subOrg.endpoint)).toEqual([
          JSON.stringify({ kind: 'question', url: `/outings/${outingId}` }),
        ]);
        expect(sentTo(subOther.endpoint)).toEqual([
          JSON.stringify({ kind: 'question', url: `/g/${outingId}` }),
        ]);
        expect(sentTo(subAsker.endpoint)).toEqual([]);
        expect(sentTo(subLeft.endpoint)).toEqual([]);
        for (const s of h.pushFake.sent) {
          expect(s.payload).not.toContain('Zed');
          expect(s.payload).not.toContain('Secret');
        }
        const row = await prisma.pushSubscription.findUniqueOrThrow({ where: { id: subOther.id } });
        expect(row.testSentAt).toBeNull();
        expect(org).toBeDefined();
      });

      it('does not push for a duplicate ask or a second ask on an open question', async () => {
        const { outingId, org } = await setup();
        const m = await addMember(outingId);
        const child = await addChild(outingId);
        await subscribe(outingId, m.member.id);
        const clientRef = randomUUID();
        await ask(outingId, org, child.id, { clientRef }).expect(201);
        await ask(outingId, org, child.id, { clientRef }).expect(200);
        await ask(outingId, org, child.id).expect(200);
        await idle();
        expect(h.pushFake.sent).toHaveLength(1);
      });

      it('deletes a gone subscription and resets that person to not_confirmed', async () => {
        const { outingId, org } = await setup();
        const m = await addMember(outingId);
        const child = await addChild(outingId);
        const sub = await subscribe(outingId, m.member.id);
        await prisma.member.update({ where: { id: m.member.id }, data: { notifyStatus: 'ready' } });
        h.pushFake.nextResult({ kind: 'gone' });
        await ask(outingId, org, child.id).expect(201);
        await idle();
        expect(await prisma.pushSubscription.findUnique({ where: { id: sub.id } })).toBeNull();
        const member = await prisma.member.findUniqueOrThrow({ where: { id: m.member.id } });
        expect(member.notifyStatus).toBe('not_confirmed');
      });

      it('survives a failed send without touching the subscription', async () => {
        const { outingId, org } = await setup();
        const m = await addMember(outingId);
        const child = await addChild(outingId);
        const sub = await subscribe(outingId, m.member.id);
        h.pushFake.nextResult({ kind: 'failed', statusCode: 500 });
        await ask(outingId, org, child.id).expect(201);
        await idle();
        expect(await prisma.pushSubscription.findUnique({ where: { id: sub.id } })).not.toBeNull();
      });

      const asked = async () => {
        const base = await setup();
        const a = await addMember(base.outingId, { name: 'Alpha' });
        const b = await addMember(base.outingId, { name: 'Beta' });
        const child = await addChild(base.outingId);
        const q = state(await ask(base.outingId, base.org, child.id).expect(201)).questions[0]!;
        const subA = await subscribe(base.outingId, a.member.id);
        const subB = await subscribe(base.outingId, b.member.id);
        await idle();
        h.pushFake.sent.length = 0;
        return { ...base, a, b, q, subA, subB };
      };

      it('reminds only the people who have not replied', async () => {
        const { outingId, org, a, q, subA, subB } = await asked();
        await reply(outingId, { guest: a.guest }, q.id).expect(201);
        const res = await remind(outingId, org, q.id).expect(201);
        await idle();
        expect(sentTo(subA.endpoint)).toEqual([]);
        expect(sentTo(subB.endpoint)).toEqual([
          JSON.stringify({ kind: 'reminder', url: `/g/${outingId}` }),
        ]);
        const row = await prisma.questionReminder.findFirstOrThrow({
          where: { questionId: q.id },
        });
        expect(row.recipientCount).toBe(1);
        expect(JSON.stringify(res.body)).not.toContain('pushRecipients');
      });

      it('reminds the organizer when a guest asked and the organizer has not replied', async () => {
        const { outingId, a, org } = await asked();
        const child = await addChild(outingId, 'Second');
        const asker = await ask(outingId, { guest: a.guest }, child.id).expect(201);
        const q2 = state(asker).questions.find((x) => x.childId === child.id)!;
        const subOrg = await subscribe(outingId, null);
        await remind(outingId, { guest: a.guest }, q2.id).expect(201);
        await idle();
        expect(sentTo(subOrg.endpoint)).toEqual([
          JSON.stringify({ kind: 'reminder', url: `/outings/${outingId}` }),
        ]);
        expect(org).toBeDefined();
      });

      it('records a 200 and sends nothing when everyone has replied', async () => {
        const { outingId, org, a, b, q } = await asked();
        await reply(outingId, { guest: a.guest }, q.id).expect(201);
        await reply(outingId, { guest: b.guest }, q.id).expect(201);
        await remind(outingId, org, q.id).expect(200);
        await idle();
        expect(h.pushFake.sent).toHaveLength(0);
        expect(await prisma.questionReminder.count({ where: { questionId: q.id } })).toBe(0);
      });

      it('is 200 with no row and no push when the sender is the only one without a reply', async () => {
        const { outingId, a, b, q, subB } = await asked();
        await reply(outingId, { guest: a.guest }, q.id).expect(201);
        const res = await remind(outingId, { guest: b.guest }, q.id).expect(200);
        await idle();
        expect(h.pushFake.sent).toHaveLength(0);
        expect(sentTo(subB.endpoint)).toEqual([]);
        expect(await prisma.questionReminder.count({ where: { questionId: q.id } })).toBe(0);
        const view = state(res).questions.find((x) => x.id === q.id)!;
        expect(view.remindableCount).toBe(0);
        expect(view.remindersLeft).toBe(3);
      });

      it('leaves the sender out of the push and the count but reminds the others', async () => {
        const { outingId, a, q, subA, subB } = await asked();
        await remind(outingId, { guest: a.guest }, q.id).expect(201);
        await idle();
        expect(sentTo(subA.endpoint)).toEqual([]);
        expect(sentTo(subB.endpoint)).toEqual([
          JSON.stringify({ kind: 'reminder', url: `/g/${outingId}` }),
        ]);
        const row = await prisma.questionReminder.findFirstOrThrow({
          where: { questionId: q.id },
        });
        expect(row.recipientCount).toBe(1);
      });

      it('is 429 with retryAfterSeconds within 2 minutes, then the 4th is capped with null', async () => {
        const { outingId, org, q } = await asked();
        await remind(outingId, org, q.id).expect(201);
        const early = await remind(outingId, org, q.id).expect(429);
        expect(code(early)).toBe('reminder_limit');
        expect((early.body as { retryAfterSeconds: number }).retryAfterSeconds).toBe(120);
        h.clock.now = new Date(T0.getTime() + 2 * 60_000);
        await remind(outingId, org, q.id).expect(201);
        h.clock.now = new Date(T0.getTime() + 4 * 60_000);
        await remind(outingId, org, q.id).expect(201);
        h.clock.now = new Date(T0.getTime() + 6 * 60_000);
        const capped = await remind(outingId, org, q.id).expect(429);
        expect((capped.body as { retryAfterSeconds: number | null }).retryAfterSeconds).toBeNull();
      });

      it('is 409 question_closed on a closed question and 404 on a foreign one', async () => {
        const { outingId, org, q } = await asked();
        await close(outingId, org, q.id, 'canceled').expect(200);
        expect(code(await remind(outingId, org, q.id).expect(409))).toBe('question_closed');
        const other = await setup();
        await remind(other.outingId, other.org, q.id).expect(404);
      });

      it('replays a duplicate clientRef as 200 without a second reminder', async () => {
        const { outingId, org, q } = await asked();
        const ref = randomUUID();
        await remind(outingId, org, q.id, ref).expect(201);
        await remind(outingId, org, q.id, ref).expect(200);
        expect(await prisma.questionReminder.count({ where: { questionId: q.id } })).toBe(1);
      });

      it('rejects a bad clientRef with 400', async () => {
        const { outingId, org, q } = await asked();
        await remind(outingId, org, q.id, 'nope').expect(400);
      });
    });
  });
});
