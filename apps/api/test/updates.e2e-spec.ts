import { PrismaClient } from '@rallvo/database';
import { randomUUID } from 'node:crypto';
import type { ActivityPage, CoordinationResponse } from '@rallvo/shared';
import { CoordinationPushService } from '../src/coordination/coordination-push.service';
import {
  buildApp,
  coordinationHelpers,
  HOUR,
  T0,
  type Auth,
  type Harness,
} from './support/coordination-harness';

const MIN = 60_000;
const code = (res: { body: unknown }) => (res.body as { code: string }).code;
const state = (res: { body: unknown }) => res.body as CoordinationResponse;

describe('Group updates (integration)', () => {
  const prisma = new PrismaClient();
  let h: Harness;
  let t: ReturnType<typeof coordinationHelpers>;

  beforeAll(async () => {
    h = await buildApp({});
    t = coordinationHelpers(h, prisma);
  });
  afterAll(async () => {
    await h.close();
    await prisma.$disconnect();
  });
  beforeEach(() => {
    h.clock.now = new Date(T0);
    h.pushFake.sent.length = 0;
  });

  const base = (outingId: string) => `/v1/outings/${outingId}/coordination`;
  const post = (outingId: string, auth: Auth, over: Record<string, unknown> = {}) =>
    t.send('post', `${base(outingId)}/updates`, auth, {
      text: 'Fireworks at 9:15',
      elapsedMs: 0,
      clientRef: randomUUID(),
      ...over,
    });
  const replyTo = (
    outingId: string,
    auth: Auth,
    updateId: string,
    over: Record<string, unknown> = {},
  ) =>
    t.send('post', `${base(outingId)}/updates/${updateId}/replies`, auth, {
      kind: 'in',
      elapsedMs: 0,
      clientRef: randomUUID(),
      ...over,
    });
  const closeUpdate = (
    outingId: string,
    auth: Auth,
    updateId: string,
    clientRef: string = randomUUID(),
  ) => t.send('post', `${base(outingId)}/updates/${updateId}/close`, auth, { clientRef });
  const read = (outingId: string, auth: Auth) => t.send('get', base(outingId), auth);
  const idle = () => h.app.get(CoordinationPushService).idle();
  const advance = (ms: number) => {
    h.clock.now = new Date(h.clock.now.getTime() + ms);
  };

  const group = async () => {
    const s = await t.setup();
    const guest = await t.addMember(s.outingId, {
      name: 'Gus',
      decidedAt: new Date(T0.getTime() + 1000),
    });
    const co = await t.addMember(s.outingId, {
      name: 'Cleo',
      role: 'co_organizer',
      decidedAt: new Date(T0.getTime() + 2000),
    });
    const other = await t.addMember(s.outingId, {
      name: 'Ozzy',
      decidedAt: new Date(T0.getTime() + 3000),
    });
    return { ...s, guest, co, other };
  };

  describe('post', () => {
    it('creates an update and replaces the previous one', async () => {
      const s = await group();
      const a = state(await post(s.outingId, s.org, { text: 'First' }).expect(201));
      expect(a.update).toMatchObject({
        text: 'First',
        postedBy: { participantId: 'organizer' },
        askedCount: 3,
        repliedCount: 0,
        viewerCanReply: false,
        viewerCanClose: true,
      });
      const b = state(
        await post(s.outingId, { guest: s.guest.guest }, { text: 'Second' }).expect(201),
      );
      expect(b.update?.text).toBe('Second');
      const rows = await prisma.groupUpdate.findMany({
        where: { outingId: s.outingId },
        orderBy: { seq: 'asc' },
      });
      expect(rows.map((r) => r.status)).toEqual(['replaced', 'open']);
    });

    it('leaves one open update when two posts race', async () => {
      const s = await group();
      const results = await Promise.all([
        post(s.outingId, s.org, { text: 'One' }),
        post(s.outingId, { guest: s.guest.guest }, { text: 'Two' }),
      ]);
      expect(results.map((r) => r.status)).toEqual([201, 201]);
      const rows = await prisma.groupUpdate.findMany({ where: { outingId: s.outingId } });
      expect(rows.filter((r) => r.status === 'open')).toHaveLength(1);
      expect(rows).toHaveLength(2);
    });

    it('is 429 too_many_updates on the 6th post in 15 minutes, per person', async () => {
      const s = await group();
      for (let i = 0; i < 5; i += 1) {
        await post(s.outingId, s.org, { text: `U${i}` }).expect(201);
        advance(MIN);
      }
      expect(code(await post(s.outingId, s.org).expect(429))).toBe('too_many_updates');
      await post(s.outingId, { guest: s.guest.guest }).expect(201);
      advance(15 * MIN);
      await post(s.outingId, s.org).expect(201);
    });

    it('replays a clientRef without a new row', async () => {
      const s = await group();
      const clientRef = randomUUID();
      await post(s.outingId, s.org, { clientRef }).expect(201);
      await post(s.outingId, s.org, { clientRef }).expect(200);
      expect(await prisma.groupUpdate.count({ where: { outingId: s.outingId } })).toBe(1);
    });

    it('validates the text', async () => {
      const s = await group();
      await post(s.outingId, s.org, { text: 'x'.repeat(200) }).expect(201);
      advance(MIN);
      await post(s.outingId, s.org, { text: 'x'.repeat(201) }).expect(400);
      await post(s.outingId, s.org, { text: '\u0007\u0008' }).expect(400);
      await post(s.outingId, s.org, { text: '   ' }).expect(400);
      await post(s.outingId, s.org, { surprise: 1 }).expect(400);
    });

    it('is group_closed for an unpaid group', async () => {
      const s = await t.setup(false);
      expect(code(await post(s.outingId, s.org).expect(409))).toBe('group_closed');
    });
  });

  describe('push', () => {
    it('pushes to everyone but the poster, with a kind-only payload', async () => {
      const s = await group();
      const subOrg = await t.subscribe(s.outingId, null);
      const subPoster = await t.subscribe(s.outingId, s.guest.member.id);
      const subOther = await t.subscribe(s.outingId, s.other.member.id);
      await post(s.outingId, { guest: s.guest.guest }, { text: 'Secret words' }).expect(201);
      await idle();
      const sent = h.pushFake.sent;
      expect(sent.map((x) => x.target.endpoint).sort()).toEqual(
        [subOrg.endpoint, subOther.endpoint].sort(),
      );
      expect(sent.map((x) => x.target.endpoint)).not.toContain(subPoster.endpoint);
      for (const x of sent) {
        const payload = JSON.parse(x.payload) as { kind: string };
        expect(Object.keys(payload).sort()).toEqual(['kind', 'url']);
        expect(payload.kind).toBe('update');
        expect(x.payload).not.toContain('Secret');
      }
    });

    it('sends no push for a second post within 2 minutes', async () => {
      const s = await group();
      await t.subscribe(s.outingId, s.other.member.id);
      await post(s.outingId, s.org).expect(201);
      await idle();
      expect(h.pushFake.sent).toHaveLength(1);
      advance(MIN);
      await post(s.outingId, s.org).expect(201);
      await idle();
      expect(h.pushFake.sent).toHaveLength(1);
      const rows = await prisma.groupUpdate.findMany({
        where: { outingId: s.outingId },
        orderBy: { seq: 'asc' },
      });
      expect(rows.map((r) => r.pushedAt !== null)).toEqual([true, false]);
    });

    it('pushes again 2 minutes after the last pushed update even after a silent post', async () => {
      const s = await group();
      await t.subscribe(s.outingId, s.other.member.id);
      await post(s.outingId, s.org).expect(201); // pushed at 0
      advance(MIN + 30_000);
      await post(s.outingId, s.org).expect(201); // silent at 1:30
      advance(30_000); // 2:00 after the pushed one
      await post(s.outingId, s.org).expect(201);
      await idle();
      expect(h.pushFake.sent).toHaveLength(2);
    });
  });

  describe('reply', () => {
    it('updates the counts and people', async () => {
      const s = await group();
      const u = state(await post(s.outingId, s.org).expect(201)).update!;
      const res = state(
        await replyTo(s.outingId, { guest: s.guest.guest }, u.id, {
          kind: 'on_my_way',
          note: 'Two minutes',
        }).expect(201),
      );
      expect(res.update).toMatchObject({ repliedCount: 1, askedCount: 3, viewerCanReply: true });
      const mine = state(await read(s.outingId, { guest: s.guest.guest }).expect(200));
      expect(mine.update).toMatchObject({ viewerCanReply: true, viewerCanClose: false });
      const people = res.people.map((p) => [p.participant.displayName, p.state]);
      expect(people).toEqual([
        ['Test Organizer', 'posted'],
        ['Gus', 'replied'],
        ['Cleo', 'waiting'],
        ['Ozzy', 'waiting'],
      ]);
      expect(res.people[1]).toMatchObject({
        role: 'guest',
        reply: { kind: 'on_my_way', note: 'Two minutes' },
      });
      expect(res.people[2]?.role).toBe('co_organizer');
      expect(res.people[0]?.role).toBe('organizer');
    });

    it('keeps the latest reply as the answer', async () => {
      const s = await group();
      const u = state(await post(s.outingId, s.org).expect(201)).update!;
      await replyTo(s.outingId, { guest: s.guest.guest }, u.id, { kind: 'in' }).expect(201);
      advance(MIN);
      const res = state(
        await replyTo(s.outingId, { guest: s.guest.guest }, u.id, { kind: 'not_me' }).expect(201),
      );
      expect(res.update?.repliedCount).toBe(1);
      expect(res.update?.asked.find((a) => a.by.displayName === 'Gus')?.latest?.kind).toBe(
        'not_me',
      );
    });

    it('refuses the poster, whatever their role', async () => {
      const s = await group();
      const byOrg = state(await post(s.outingId, s.org).expect(201)).update!;
      expect(code(await replyTo(s.outingId, s.org, byOrg.id).expect(409))).toBe('own_update');
      advance(MIN);
      const byGuest = state(await post(s.outingId, { guest: s.guest.guest }).expect(201)).update!;
      expect(
        code(await replyTo(s.outingId, { guest: s.guest.guest }, byGuest.id).expect(409)),
      ).toBe('own_update');
    });

    it('is 409 update_closed for a replaced or closed update', async () => {
      const s = await group();
      const first = state(await post(s.outingId, s.org, { text: 'A' }).expect(201)).update!;
      advance(MIN);
      const second = state(await post(s.outingId, s.org, { text: 'B' }).expect(201)).update!;
      expect(code(await replyTo(s.outingId, { guest: s.guest.guest }, first.id).expect(409))).toBe(
        'update_closed',
      );
      await closeUpdate(s.outingId, s.org, second.id).expect(200);
      expect(code(await replyTo(s.outingId, { guest: s.guest.guest }, second.id).expect(409))).toBe(
        'update_closed',
      );
    });

    it('validates kind and note', async () => {
      const s = await group();
      const u = state(await post(s.outingId, s.org).expect(201)).update!;
      const g = { guest: s.guest.guest };
      await replyTo(s.outingId, g, u.id, { note: 'n'.repeat(140) }).expect(201);
      await replyTo(s.outingId, g, u.id, { note: 'n'.repeat(141) }).expect(400);
      await replyTo(s.outingId, g, u.id, { kind: 'with_me' }).expect(400);
      await replyTo(s.outingId, g, u.id, { surprise: 1 }).expect(400);
    });

    it("is 404 for another outing's update and replays a clientRef", async () => {
      const a = await group();
      const b = await group();
      const foreign = state(await post(b.outingId, b.org).expect(201)).update!;
      await replyTo(a.outingId, { guest: a.guest.guest }, foreign.id).expect(404);
      const u = state(await post(a.outingId, a.org).expect(201)).update!;
      const clientRef = randomUUID();
      await replyTo(a.outingId, { guest: a.guest.guest }, u.id, { clientRef }).expect(201);
      await replyTo(a.outingId, { guest: a.guest.guest }, u.id, { clientRef }).expect(200);
      expect(await prisma.updateReply.count({ where: { updateId: u.id } })).toBe(1);
    });

    it('is group_closed after the outing ends, for every update write', async () => {
      const s = await group();
      const u = state(await post(s.outingId, s.org).expect(201)).update!;
      advance(60 * HOUR);
      expect(code(await post(s.outingId, s.org).expect(409))).toBe('group_closed');
      expect(code(await replyTo(s.outingId, s.org, u.id).expect(409))).toBe('group_closed');
      expect(code(await closeUpdate(s.outingId, s.org, u.id).expect(409))).toBe('group_closed');
      const view = state(await read(s.outingId, s.org).expect(200));
      expect(view.open).toBe(false);
      expect(view.update).toMatchObject({ viewerCanReply: false, viewerCanClose: false });
    });
  });

  describe('close', () => {
    it('lets the poster, the organizer and a co-organizer close; not another guest', async () => {
      const s = await group();
      const g = { guest: s.guest.guest };
      const mk = async (auth: Auth) => {
        advance(MIN);
        return state(await post(s.outingId, auth).expect(201)).update!;
      };
      const byGuest = await mk(g);
      await closeUpdate(s.outingId, { guest: s.other.guest }, byGuest.id).expect(403);
      await closeUpdate(s.outingId, g, byGuest.id).expect(200);
      const second = await mk(g);
      await closeUpdate(s.outingId, s.org, second.id).expect(200);
      const third = await mk(g);
      const res = await closeUpdate(s.outingId, { guest: s.co.guest }, third.id).expect(200);
      expect(state(res).update).toBeNull();
      const bad = await closeUpdate(s.outingId, { guest: s.other.guest }, third.id).expect(200);
      expect(state(bad).update).toBeNull(); // already closed: same outcome
      const row = await prisma.groupUpdate.findUniqueOrThrow({ where: { id: third.id } });
      expect(row).toMatchObject({ status: 'closed', closedByMemberId: s.co.member.id });
    });

    it('answers 403 cannot_close for a guest on an open update they did not post', async () => {
      const s = await group();
      const u = state(await post(s.outingId, s.org).expect(201)).update!;
      const res = await closeUpdate(s.outingId, { guest: s.guest.guest }, u.id).expect(403);
      expect(code(res)).toBe('cannot_close');
    });

    it('is idempotent when closed twice, and 409 for a replaced update', async () => {
      const s = await group();
      const first = state(await post(s.outingId, s.org, { text: 'A' }).expect(201)).update!;
      await closeUpdate(s.outingId, s.org, first.id).expect(200);
      await closeUpdate(s.outingId, s.org, first.id).expect(200);
      advance(MIN);
      const a = state(await post(s.outingId, s.org, { text: 'B' }).expect(201)).update!;
      advance(MIN);
      await post(s.outingId, s.org, { text: 'C' }).expect(201);
      expect(code(await closeUpdate(s.outingId, s.org, a.id).expect(409))).toBe('update_closed');
    });

    it('replays a clientRef, 404 for a foreign update', async () => {
      const a = await group();
      const b = await group();
      const foreign = state(await post(b.outingId, b.org).expect(201)).update!;
      await closeUpdate(a.outingId, a.org, foreign.id).expect(404);
      const u = state(await post(a.outingId, a.org).expect(201)).update!;
      const clientRef = randomUUID();
      await closeUpdate(a.outingId, a.org, u.id, clientRef).expect(200);
      await closeUpdate(a.outingId, a.org, u.id, clientRef).expect(200);
    });
  });

  describe('authorization', () => {
    it('refuses others on all three routes', async () => {
      const s = await group();
      const u = state(await post(s.outingId, s.org).expect(201)).update!;
      const other = await t.signedIn();
      const pending = await t.addMember(s.outingId, { status: 'pending' });
      const removed = await t.addMember(s.outingId, { status: 'removed' });
      const cases: [Auth, number][] = [
        [{}, 401],
        [{ session: other.session }, 404],
        [{ guest: pending.guest }, 403],
        [{ guest: removed.guest }, 403],
      ];
      for (const [auth, status] of cases) {
        await post(s.outingId, auth).expect(status);
        await replyTo(s.outingId, auth, u.id).expect(status);
        await closeUpdate(s.outingId, auth, u.id).expect(status);
      }
    });
  });

  describe('read', () => {
    it('has no update before one is posted and idle people', async () => {
      const s = await group();
      const res = state(await read(s.outingId, s.org).expect(200));
      expect(res.update).toBeNull();
      expect(res.people.map((p) => p.state)).toEqual(['idle', 'idle', 'idle', 'idle']);
    });

    it('drops people who left from the counts but keeps current ones', async () => {
      const s = await group();
      const u = state(await post(s.outingId, s.org).expect(201)).update!;
      await replyTo(s.outingId, { guest: s.guest.guest }, u.id).expect(201);
      await prisma.member.update({ where: { id: s.guest.member.id }, data: { status: 'left' } });
      const res = state(await read(s.outingId, s.org).expect(200));
      expect(res.update).toMatchObject({ askedCount: 2, repliedCount: 0 });
      expect(res.people.map((p) => p.participant.displayName)).toEqual([
        'Test Organizer',
        'Cleo',
        'Ozzy',
      ]);
    });
  });

  describe('push to a member who has left', () => {
    it('sends nothing to a member who left after the update was posted', async () => {
      const s = await group();
      const subOther = await t.subscribe(s.outingId, s.other.member.id);
      const subLeft = await t.subscribe(s.outingId, s.guest.member.id);
      await prisma.member.update({ where: { id: s.guest.member.id }, data: { status: 'left' } });
      await post(s.outingId, s.org).expect(201);
      await idle();
      expect(h.pushFake.sent.map((x) => x.target.endpoint)).toEqual([subOther.endpoint]);
      expect(h.pushFake.sent.map((x) => x.target.endpoint)).not.toContain(subLeft.endpoint);
    });
  });

  describe('activity', () => {
    const page = (outingId: string, auth: Auth, cursor?: string) =>
      t.send('get', `${base(outingId)}/activity${cursor ? `?cursor=${cursor}` : ''}`, auth);
    const seedReports = async (outingId: string, childId: string, count: number) => {
      await prisma.childReport.createMany({
        data: Array.from({ length: count }, (_, i) => ({
          outingId,
          childId,
          memberId: null,
          kind: 'with_me' as const,
          tappedAt: new Date(T0.getTime() + i * 1000),
          receivedAt: new Date(T0.getTime() + i * 1000),
          late: false,
        })),
      });
    };

    it('returns the 20 newest with a cursor, then 50, then the rest with a null cursor', async () => {
      const s = await group();
      const child = await t.addChild(s.outingId, 'Ada');
      await seedReports(s.outingId, child.id, 75);
      const first = state(await read(s.outingId, s.org).expect(200));
      expect(first.activity).toHaveLength(20);
      expect(first.activityCursor).not.toBeNull();
      const second = (await page(s.outingId, s.org, first.activityCursor!).expect(200))
        .body as ActivityPage;
      expect(second.entries).toHaveLength(50);
      expect(second.cursor).not.toBeNull();
      const third = (await page(s.outingId, s.org, second.cursor!).expect(200))
        .body as ActivityPage;
      expect(third.entries).toHaveLength(5);
      expect(third.cursor).toBeNull();
      const ids = [...first.activity, ...second.entries, ...third.entries].map((e) => e.id);
      expect(new Set(ids).size).toBe(75);
    });

    it('has a null cursor when everything fits in the first 20', async () => {
      const s = await group();
      const child = await t.addChild(s.outingId, 'Ada');
      await seedReports(s.outingId, child.id, 3);
      const res = state(await read(s.outingId, s.org).expect(200));
      expect(res.activity).toHaveLength(3);
      expect(res.activityCursor).toBeNull();
    });

    it('keeps asked, reminder and closed entries of a question closed over an hour ago', async () => {
      const s = await group();
      const child = await t.addChild(s.outingId, 'Ada');
      const q = await t.addQuestion(s.outingId, child.id, { status: 'canceled' });
      await prisma.questionReminder.create({
        data: { questionId: q.id, sentByMemberId: null, sentAt: T0, recipientCount: 2 },
      });
      advance(3 * HOUR);
      const res = state(await read(s.outingId, s.org).expect(200));
      expect(res.questions).toHaveLength(0);
      expect(res.activity.map((e) => e.kind).sort()).toEqual([
        'question_asked',
        'question_closed',
        'reminder',
      ]);
      const reminder = res.activity.find((e) => e.kind === 'reminder');
      expect(reminder).toMatchObject({ childName: 'Ada', recipientCount: 2 });
    });

    it('includes a question, a reply with its note, an update and its reply, newest first', async () => {
      const s = await group();
      const child = await t.addChild(s.outingId, 'Ada');
      const q = await t.addQuestion(s.outingId, child.id);
      await t
        .send(
          'post',
          `${base(s.outingId)}/questions/${q.id}/replies`,
          { guest: s.guest.guest },
          { kind: 'checking', note: 'Looking now', elapsedMs: 0, clientRef: randomUUID() },
        )
        .expect(201);
      advance(MIN);
      const u = state(
        await post(s.outingId, s.org, { text: 'Meet at the gate' }).expect(201),
      ).update!;
      advance(MIN);
      await replyTo(s.outingId, { guest: s.guest.guest }, u.id, {
        kind: 'on_my_way',
        note: 'Two minutes',
      }).expect(201);
      const res = state(await read(s.outingId, s.org).expect(200));
      expect(res.activity.map((e) => e.kind)).toEqual([
        'update_reply',
        'update_posted',
        'question_reply',
        'question_asked',
      ]);
      expect(res.activity[0]).toMatchObject({
        reply: 'on_my_way',
        note: 'Two minutes',
        by: { displayName: 'Gus' },
      });
      expect(res.activity[1]).toMatchObject({
        text: 'Meet at the gate',
        by: { participantId: 'organizer' },
      });
      expect(res.activity[2]).toMatchObject({ reply: 'checking', note: 'Looking now' });
    });

    it('shows a place reply once, as a report with its note, not as a second reply entry', async () => {
      const s = await group();
      const child = await t.addChild(s.outingId, 'Ada');
      const q = await t.addQuestion(s.outingId, child.id);
      await t
        .send(
          'post',
          `${base(s.outingId)}/questions/${q.id}/replies`,
          { guest: s.guest.guest },
          {
            kind: 'with_me',
            place: 'Swings',
            note: 'Holding hands',
            elapsedMs: 0,
            clientRef: randomUUID(),
          },
        )
        .expect(201);
      const res = state(await read(s.outingId, s.org).expect(200));
      expect(res.activity.map((e) => e.kind)).toEqual(['report', 'question_asked']);
      expect(res.activity[0]).toMatchObject({
        report: 'with_me',
        place: 'Swings',
        note: 'Holding hands',
        by: { displayName: 'Gus' },
      });
    });

    it('shows alert entries only while urgent alerts are on', async () => {
      const s = await group();
      const child = await t.addChild(s.outingId, 'Ada');
      const alert = await prisma.urgentAlert.create({
        data: {
          outingId: s.outingId,
          childId: child.id,
          raisedByMemberId: null,
          note: 'By the lake',
          tappedAt: T0,
          receivedAt: T0,
          late: false,
        },
      });
      await prisma.alertResponse.create({
        data: {
          alertId: alert.id,
          memberId: s.guest.member.id,
          kind: 'checking',
          note: 'Checking',
          tappedAt: new Date(T0.getTime() + 1000),
          receivedAt: new Date(T0.getTime() + 1000),
          late: false,
        },
      });
      const on = state(await read(s.outingId, s.org).expect(200));
      expect(on.activity.map((e) => e.kind)).toEqual(['alert_response', 'alert_raised']);
      const off = await buildApp({ URGENT_ALERTS_ENABLED: 'false' });
      try {
        const offT = coordinationHelpers(off, prisma);
        const res = (await offT.send('get', base(s.outingId), s.org).expect(200))
          .body as CoordinationResponse;
        expect(res.activity).toEqual([]);
      } finally {
        await off.close();
      }
    });

    it('shows a report written by an alert response as a plain report with alerts off', async () => {
      const s = await group();
      const child = await t.addChild(s.outingId, 'Ada');
      const alert = await prisma.urgentAlert.create({
        data: {
          outingId: s.outingId,
          childId: child.id,
          raisedByMemberId: null,
          tappedAt: T0,
          receivedAt: T0,
          late: false,
        },
      });
      const rep = await prisma.childReport.create({
        data: {
          outingId: s.outingId,
          childId: child.id,
          memberId: s.guest.member.id,
          kind: 'can_see',
          tappedAt: new Date(T0.getTime() + 1000),
          receivedAt: new Date(T0.getTime() + 1000),
          late: false,
          alertId: alert.id,
        },
      });
      await prisma.alertResponse.create({
        data: {
          alertId: alert.id,
          memberId: s.guest.member.id,
          kind: 'can_see',
          note: 'Alert note',
          reportId: rep.id,
          tappedAt: new Date(T0.getTime() + 1000),
          receivedAt: new Date(T0.getTime() + 1000),
          late: false,
        },
      });
      const off = await buildApp({ URGENT_ALERTS_ENABLED: 'false' });
      try {
        const offT = coordinationHelpers(off, prisma);
        const res = (await offT.send('get', base(s.outingId), s.org).expect(200))
          .body as CoordinationResponse;
        expect(res.activity).toHaveLength(1);
        expect(res.activity[0]).toMatchObject({ kind: 'report', note: null });
      } finally {
        await off.close();
      }
    });

    it('puts a late report at the top when it arrives', async () => {
      const s = await group();
      const child = await t.addChild(s.outingId, 'Ada');
      await seedReports(s.outingId, child.id, 3);
      advance(10 * MIN);
      await t
        .send(
          'post',
          `${base(s.outingId)}/reports`,
          { guest: s.guest.guest },
          {
            childId: child.id,
            kind: 'can_see',
            elapsedMs: 5 * MIN,
            clientRef: randomUUID(),
          },
        )
        .expect(201);
      const res = state(await read(s.outingId, s.org).expect(200));
      expect(res.activity[0]).toMatchObject({ kind: 'report', late: true, report: 'can_see' });
    });

    it('is the same feed for the organizer and a guest', async () => {
      const s = await group();
      const child = await t.addChild(s.outingId, 'Ada');
      await seedReports(s.outingId, child.id, 4);
      await post(s.outingId, s.org).expect(201);
      const a = state(await read(s.outingId, s.org).expect(200));
      const b = state(await read(s.outingId, { guest: s.guest.guest }).expect(200));
      expect(b.activity).toEqual(a.activity);
      expect(b.activityCursor).toEqual(a.activityCursor);
    });

    it('refuses a removed guest, others, and a bad cursor', async () => {
      const s = await group();
      const removed = await t.addMember(s.outingId, { status: 'removed' });
      const pending = await t.addMember(s.outingId, { status: 'pending' });
      const other = await t.signedIn();
      await page(s.outingId, {}).expect(401);
      await page(s.outingId, { guest: removed.guest }).expect(403);
      await page(s.outingId, { guest: pending.guest }).expect(403);
      await page(s.outingId, { session: other.session }).expect(404);
      for (const bad of ['!!!', 'e30', 'bm90IGpzb24']) {
        const res = await page(s.outingId, s.org, bad).expect(400);
        expect(code(res)).toBe('invalid_cursor');
      }
      await t.send('get', `${base(s.outingId)}/activity`, s.org).expect(400);
    });

    it('drops a guest who is removed after reading from paging', async () => {
      const s = await group();
      const child = await t.addChild(s.outingId, 'Ada');
      await seedReports(s.outingId, child.id, 30);
      const first = state(await read(s.outingId, { guest: s.guest.guest }).expect(200));
      await prisma.member.update({ where: { id: s.guest.member.id }, data: { status: 'removed' } });
      await page(s.outingId, { guest: s.guest.guest }, first.activityCursor!).expect(403);
    });
  });

  describe('notes on question replies', () => {
    it('stores the note, shows it in the asked list and never on the child', async () => {
      const s = await group();
      const child = await t.addChild(s.outingId, 'Ada');
      const q = await t.addQuestion(s.outingId, child.id);
      const res = state(
        await t
          .send(
            'post',
            `${base(s.outingId)}/questions/${q.id}/replies`,
            { guest: s.guest.guest },
            {
              kind: 'checking',
              note: 'On my way to look',
              elapsedMs: 0,
              clientRef: randomUUID(),
            },
          )
          .expect(201),
      );
      const asked = res.questions[0]!.asked.find((a) => a.by.displayName === 'Gus');
      expect(asked?.latest?.note).toBe('On my way to look');
      expect(JSON.stringify(res.children)).not.toContain('On my way');
      for (const c of res.children) {
        expect(c.recent.every((r) => r.note === null)).toBe(true);
      }
      const row = await prisma.questionReply.findFirstOrThrow({ where: { questionId: q.id } });
      expect(row.note).toBe('On my way to look');
    });

    it('rejects an over-long note', async () => {
      const s = await group();
      const child = await t.addChild(s.outingId, 'Ada');
      const q = await t.addQuestion(s.outingId, child.id);
      await t
        .send('post', `${base(s.outingId)}/questions/${q.id}/replies`, s.org, {
          kind: 'checking',
          note: 'n'.repeat(141),
          elapsedMs: 0,
          clientRef: randomUUID(),
        })
        .expect(400);
    });
  });
});
