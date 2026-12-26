import { PrismaClient } from '@rallvo/database';
import { Logger } from '@nestjs/common';
import request from 'supertest';
import { createHash, randomUUID } from 'node:crypto';
import type { CoordinationResponse } from '@rallvo/shared';
import { PrismaService } from '../src/prisma/prisma.service';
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

describe('Urgent alerts (integration)', () => {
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
  const raise = (
    outingId: string,
    auth: Auth,
    childId: string,
    over: Record<string, unknown> = {},
  ) =>
    t.send('post', `${base(outingId)}/alerts`, auth, {
      childId,
      elapsedMs: 0,
      clientRef: randomUUID(),
      ...over,
    });
  const respond = (
    outingId: string,
    auth: Auth,
    alertId: string,
    over: Record<string, unknown> = {},
  ) =>
    t.send('post', `${base(outingId)}/alerts/${alertId}/responses`, auth, {
      kind: 'acknowledge',
      elapsedMs: 0,
      clientRef: randomUUID(),
      ...over,
    });
  const closeAlert = (
    outingId: string,
    auth: Auth,
    alertId: string,
    outcome: string,
    clientRef: string = randomUUID(),
  ) => t.send('post', `${base(outingId)}/alerts/${alertId}/close`, auth, { outcome, clientRef });
  const read = (outingId: string, auth: Auth) => t.send('get', base(outingId), auth);
  const idle = () => h.app.get(CoordinationPushService).idle();
  const advance = (ms: number) => {
    h.clock.now = new Date(h.clock.now.getTime() + ms);
  };
  const sentTo = (endpoint: string) =>
    h.pushFake.sent.filter((s) => s.target.endpoint === endpoint).map((s) => s.payload);

  /** Organizer outing with a child, a guest, a co-organizer and a raised alert (by the organizer). */
  const withAlert = async () => {
    const s = await t.setup();
    const child = await t.addChild(s.outingId, 'Zed Childname');
    const guest = await t.addMember(s.outingId, { name: 'Gus' });
    const co = await t.addMember(s.outingId, { name: 'Cleo', role: 'co_organizer' });
    const res = await raise(s.outingId, s.org, child.id).expect(201);
    const alertId = state(res).alerts[0]!.id;
    return { ...s, child, guest, co, alertId };
  };

  describe('authorization', () => {
    it('allows organizer, co-organizer and guest on every route', async () => {
      const s = await t.setup();
      const child = await t.addChild(s.outingId);
      const child2 = await t.addChild(s.outingId, 'Bo');
      const guest = await t.addMember(s.outingId);
      const co = await t.addMember(s.outingId, { role: 'co_organizer' });
      const a = state(await raise(s.outingId, { guest: guest.guest }, child.id).expect(201));
      await raise(s.outingId, { guest: co.guest }, child2.id).expect(201);
      await respond(s.outingId, s.org, a.alerts[0]!.id).expect(201);
      await respond(s.outingId, { guest: co.guest }, a.alerts[0]!.id).expect(201);
      await closeAlert(s.outingId, s.org, a.alerts[0]!.id, 'unresolved').expect(200);
    });

    it('refuses others on all three routes', async () => {
      const s = await withAlert();
      const other = await t.signedIn();
      const pending = await t.addMember(s.outingId, { status: 'pending' });
      const removed = await t.addMember(s.outingId, { status: 'removed' });
      const left = await t.addMember(s.outingId, { status: 'left' });
      const expired = await t.addMember(s.outingId, {
        sessionExpiresAt: new Date(T0.getTime() + HOUR),
      });
      const cases: [string, Auth, number][] = [
        ['no cookie', {}, 401],
        ['other organizer', { session: other.session }, 404],
        ['pending', { guest: pending.guest }, 403],
        ['removed', { guest: removed.guest }, 403],
        ['left', { guest: left.guest }, 403],
      ];
      for (const [, auth, status] of cases) {
        await raise(s.outingId, auth, s.child.id).expect(status);
        await respond(s.outingId, auth, s.alertId).expect(status);
        await closeAlert(s.outingId, auth, s.alertId, 'mistaken').expect(status);
      }
      advance(2 * HOUR);
      await raise(s.outingId, { guest: expired.guest }, s.child.id).expect(403);
      await respond(s.outingId, { guest: expired.guest }, s.alertId).expect(403);
      await closeAlert(s.outingId, { guest: expired.guest }, s.alertId, 'mistaken').expect(403);
    });

    it('is 409 group_closed for a guest on an unpaid outing', async () => {
      const s = await t.setup(false);
      const child = await t.addChild(s.outingId);
      const guest = await t.addMember(s.outingId);
      const res = await raise(s.outingId, { guest: guest.guest }, child.id).expect(409);
      expect(code(res)).toBe('group_closed');
    });

    it('lets the organizer close an open alert after the outing ends, while raise and respond are still group_closed', async () => {
      const o = await t.setup();
      const child = await t.addChild(o.outingId, 'Zed Childname');
      const second = await t.addChild(o.outingId, 'Second Kid');
      const alertId = state(await raise(o.outingId, o.org, child.id).expect(201)).alerts[0]!.id;
      advance(60 * HOUR); // past the 54 hour end
      expect(code(await raise(o.outingId, o.org, second.id).expect(409))).toBe('group_closed');
      expect(code(await respond(o.outingId, o.org, alertId).expect(409))).toBe('group_closed');
      // the reunion gate still applies
      expect(code(await closeAlert(o.outingId, o.org, alertId, 'reunited').expect(409))).toBe(
        'not_reunited_yet',
      );
      await closeAlert(o.outingId, o.org, alertId, 'unresolved').expect(200);
      expect((await prisma.urgentAlert.findUniqueOrThrow({ where: { id: alertId } })).status).toBe(
        'unresolved',
      );
      // an organizer of another outing still gets 404
      const other = await t.signedIn();
      await closeAlert(o.outingId, { session: other.session }, alertId, 'unresolved').expect(404);
    });

    it('is 404 across outings for a child and for an alert', async () => {
      const s = await withAlert();
      const second = await t.makeOuting(s.session);
      const secondChild = await t.addChild(second);
      await raise(second, s.org, s.child.id).expect(404);
      await respond(second, s.org, s.alertId).expect(404);
      await closeAlert(second, s.org, s.alertId, 'mistaken').expect(404);
      await raise(s.outingId, s.org, secondChild.id).expect(404);
    });
  });

  describe('feature switch', () => {
    it('404s the routes and reads alertsEnabled false when off', async () => {
      const off = await buildApp({ URGENT_ALERTS_ENABLED: 'false' });
      try {
        const o = coordinationHelpers(off, prisma);
        const s = await o.setup();
        const child = await o.addChild(s.outingId);
        const p = `${base(s.outingId)}/alerts`;
        const id = randomUUID();
        await o
          .send('post', p, s.org, { childId: child.id, elapsedMs: 0, clientRef: id })
          .expect(404);
        await o
          .send('post', `${p}/${id}/responses`, s.org, {
            kind: 'acknowledge',
            elapsedMs: 0,
            clientRef: id,
          })
          .expect(404);
        await o
          .send('post', `${p}/${id}/close`, s.org, { outcome: 'mistaken', clientRef: id })
          .expect(404);
        const res = await o.send('get', base(s.outingId), s.org).expect(200);
        expect(res.body).toMatchObject({ alertsEnabled: false, alerts: [] });
        expect(state(res).children[0]?.openAlertId).toBeNull();
      } finally {
        await off.close();
      }
    });
  });

  describe('raise', () => {
    it('creates an alert, announces it on the read and sets openAlertId', async () => {
      const s = await t.setup();
      const child = await t.addChild(s.outingId, 'Ada');
      const res = await raise(s.outingId, s.org, child.id, {
        note: ' Near the pool\u0000 ',
      }).expect(201);
      const body = state(res);
      expect(body.alertsEnabled).toBe(true);
      expect(body.alerts).toHaveLength(1);
      expect(body.alerts[0]).toMatchObject({
        childName: 'Ada',
        note: 'Near the pool',
        status: 'open',
        raisedBy: { participantId: 'organizer' },
      });
      expect(body.children[0]?.openAlertId).toBe(body.alerts[0]?.id);
    });

    it('rejects an over-long note and a JSON null note with 400', async () => {
      const s = await t.setup();
      const child = await t.addChild(s.outingId);
      await raise(s.outingId, s.org, child.id, { note: 'x'.repeat(141) }).expect(400);
      await raise(s.outingId, s.org, child.id, { note: null }).expect(400);
      await raise(s.outingId, s.org, child.id, { questionId: null }).expect(400);
    });

    it('links a question of the same child; 404 for another child; 409 when closed', async () => {
      const s = await t.setup();
      const child = await t.addChild(s.outingId);
      const other = await t.addChild(s.outingId, 'Bo');
      const closed = await t.addQuestion(s.outingId, child.id, { status: 'resolved' });
      const otherQ = await t.addQuestion(s.outingId, other.id);
      const q = await t.addQuestion(s.outingId, child.id);
      expect(
        code(await raise(s.outingId, s.org, child.id, { questionId: otherQ.id }).expect(404)),
      ).toBe('not_found');
      expect(
        code(await raise(s.outingId, s.org, child.id, { questionId: closed.id }).expect(409)),
      ).toBe('question_closed');
      const ok = await raise(s.outingId, s.org, child.id, { questionId: q.id }).expect(201);
      expect(state(ok).alerts[0]?.questionId).toBe(q.id);
    });

    it('replays a clientRef with 200 and creates nothing', async () => {
      const s = await t.setup();
      const child = await t.addChild(s.outingId);
      const clientRef = randomUUID();
      await raise(s.outingId, s.org, child.id, { clientRef }).expect(201);
      await raise(s.outingId, s.org, child.id, { clientRef }).expect(200);
      expect(await prisma.urgentAlert.count({ where: { outingId: s.outingId } })).toBe(1);
    });

    it('returns the same alert (200) for a second raise and does not count it', async () => {
      const s = await t.setup();
      const [a, b, c, d] = await Promise.all(
        ['A', 'B', 'C', 'D'].map((n) => t.addChild(s.outingId, n)),
      );
      const first = state(await raise(s.outingId, s.org, a!.id).expect(201)).alerts[0]!.id;
      const again = state(await raise(s.outingId, s.org, a!.id).expect(200));
      expect(again.alerts).toHaveLength(1);
      expect(again.alerts[0]?.id).toBe(first);
      await raise(s.outingId, s.org, b!.id).expect(201);
      await raise(s.outingId, s.org, c!.id).expect(201);
      const res = await raise(s.outingId, s.org, d!.id).expect(429);
      expect(code(res)).toBe('too_many_alerts');
      advance(15 * MIN + 1000);
      await raise(s.outingId, s.org, d!.id).expect(201);
    });

    it('makes concurrent raises for one child produce one alert', async () => {
      const s = await t.setup();
      const child = await t.addChild(s.outingId);
      const results = await Promise.all([1, 2, 3].map(() => raise(s.outingId, s.org, child.id)));
      expect(results.map((r) => r.status).sort()).toEqual([200, 200, 201]);
      expect(await prisma.urgentAlert.count({ where: { outingId: s.outingId } })).toBe(1);
    });

    it('is not blocked by an exhausted Phase 3 limiter, and neither is a report about the alerted child', async () => {
      const s = await t.setup();
      const a = await t.addChild(s.outingId, 'A');
      const b = await t.addChild(s.outingId, 'B');
      const report = (childId: string) =>
        t.send('post', `${base(s.outingId)}/reports`, s.org, {
          childId,
          kind: 'with_me',
          elapsedMs: 0,
          clientRef: randomUUID(),
        });
      for (let i = 0; i < 30; i++) await report(a.id).expect(201);
      expect(code(await report(a.id).expect(429))).toBe('too_many_actions');
      await raise(s.outingId, s.org, a.id).expect(201);
      await report(a.id).expect(201); // urgent path: the alert limiter
      expect(code(await report(b.id).expect(429))).toBe('too_many_actions');
      // a reply about the alerted child is urgent too
      const q = await t.addQuestion(s.outingId, a.id);
      await t
        .send('post', `${base(s.outingId)}/questions/${q.id}/replies`, s.org, {
          kind: 'checking',
          elapsedMs: 0,
          clientRef: randomUUID(),
        })
        .expect(201);
    });

    it('uses the Phase 3 limiter for a report about an alerted child when urgent alerts are off', async () => {
      const s = await t.setup();
      const a = await t.addChild(s.outingId, 'A');
      await raise(s.outingId, s.org, a.id).expect(201);
      const off = await buildApp({ URGENT_ALERTS_ENABLED: 'false' });
      try {
        const offT = coordinationHelpers(off, prisma);
        const report = () =>
          offT.send('post', `${base(s.outingId)}/reports`, s.org, {
            childId: a.id,
            kind: 'with_me',
            elapsedMs: 0,
            clientRef: randomUUID(),
          });
        for (let i = 0; i < 30; i++) await report().expect(201);
        expect(code(await report().expect(429))).toBe('too_many_actions');
      } finally {
        await off.close();
      }
    });

    it('returns 200 for a second raise even when the alert limiter is exhausted (preCheck first)', async () => {
      const s = await t.setup();
      const child = await t.addChild(s.outingId);
      const alertId = state(await raise(s.outingId, s.org, child.id).expect(201)).alerts[0]!.id;
      for (let i = 0; i < 19; i++) await respond(s.outingId, s.org, alertId).expect(201);
      expect(code(await respond(s.outingId, s.org, alertId).expect(429))).toBe('too_many_actions');
      await raise(s.outingId, s.org, child.id).expect(200);
    });
  });

  describe('responses', () => {
    it('applies the field rules', async () => {
      const s = await withAlert();
      const bad: Record<string, unknown>[] = [
        { kind: 'acknowledge', place: 'Pool' },
        { kind: 'checking', place: 'Pool' },
        { kind: 'staff_contacted', place: 'Pool' },
        { kind: 'can_see', observedMinutesAgo: 5 },
        { kind: 'with_child', observedMinutesAgo: 5 },
        { kind: 'acknowledge', note: 'hi' },
        { kind: 'can_see', note: 'hi' },
        { kind: 'staff_contacted', note: 'x'.repeat(61) },
        { kind: 'can_see', place: null },
        { kind: 'saw_earlier', observedMinutesAgo: null },
        { kind: 'staff_contacted', note: null },
        { kind: 'nonsense' },
      ];
      for (const over of bad) await respond(s.outingId, s.org, s.alertId, over).expect(400);
      await respond(s.outingId, s.org, s.alertId, {
        kind: 'saw_earlier',
        place: 'Slide',
        observedMinutesAgo: 5,
      }).expect(201);
      await respond(s.outingId, s.org, s.alertId, {
        kind: 'staff_contacted',
        note: 'Lifeguard at wave pool',
      }).expect(201);
    });

    it('creates a linked report for can_see, saw_earlier and with_child, and changes the card', async () => {
      const s = await withAlert();
      advance(1000);
      for (const [kind, reportKind] of [
        ['can_see', 'can_see'],
        ['saw_earlier', 'saw_earlier'],
        ['with_child', 'with_me'],
      ] as const) {
        await respond(s.outingId, { guest: s.guest.guest }, s.alertId, {
          kind,
          place: 'Pool',
        }).expect(201);
        const response = await prisma.alertResponse.findFirstOrThrow({
          where: { alertId: s.alertId, kind },
        });
        expect(response.reportId).not.toBeNull();
        const report = await prisma.childReport.findUniqueOrThrow({
          where: { id: response.reportId! },
        });
        expect(report).toMatchObject({
          kind: reportKind,
          alertId: s.alertId,
          place: 'Pool',
          childId: s.child.id,
        });
      }
      const res = await read(s.outingId, { guest: s.guest.guest }).expect(200);
      expect(state(res).children[0]?.state).toBe('with');
    });

    it('does not create a report or change the card for acknowledge, checking or staff_contacted', async () => {
      const s = await withAlert();
      for (const over of [
        { kind: 'acknowledge' },
        { kind: 'checking' },
        { kind: 'staff_contacted', note: 'Sam at desk' },
      ]) {
        await respond(s.outingId, { guest: s.guest.guest }, s.alertId, over).expect(201);
      }
      expect(await prisma.childReport.count({ where: { outingId: s.outingId } })).toBe(0);
      const res = state(await read(s.outingId, s.org).expect(200));
      expect(res.children[0]?.state).toBe('none');
      expect(res.alerts[0]?.respondedCount).toBe(1);
      expect(res.alerts[0]?.askedCount).toBe(2);
    });

    it('is 409 alert_closed on a closed alert', async () => {
      const s = await withAlert();
      await closeAlert(s.outingId, s.org, s.alertId, 'mistaken').expect(200);
      expect(code(await respond(s.outingId, s.org, s.alertId).expect(409))).toBe('alert_closed');
    });
  });

  describe('close', () => {
    it('needs the viewer to be with the child for reunited', async () => {
      const s = await t.setup();
      const child = await t.addChild(s.outingId);
      const guest = await t.addMember(s.outingId, { name: 'Gus' });
      await t.addReport(s.outingId, child.id, {
        memberId: guest.member.id,
        kind: 'with_me',
        at: T0,
      });
      advance(MIN);
      const alertId = state(await raise(s.outingId, s.org, child.id).expect(201)).alerts[0]!.id;
      const g = { guest: guest.guest };
      const refused = await closeAlert(s.outingId, g, alertId, 'reunited').expect(409);
      expect(code(refused)).toBe('not_reunited_yet');
      advance(1000);
      await respond(s.outingId, g, alertId, { kind: 'with_child' }).expect(201);
      const ok = state(await closeAlert(s.outingId, g, alertId, 'reunited').expect(200));
      expect(ok.alerts[0]).toMatchObject({ status: 'reunited', reunitedWith: 'Gus' });
    });

    it('lets only the raiser or a manager close mistaken or unresolved', async () => {
      const s = await t.setup();
      const child = await t.addChild(s.outingId);
      const raiser = await t.addMember(s.outingId, { name: 'Rae' });
      const other = await t.addMember(s.outingId, { name: 'Oz' });
      const alertId = state(await raise(s.outingId, { guest: raiser.guest }, child.id).expect(201))
        .alerts[0]!.id;
      const refused = await closeAlert(
        s.outingId,
        { guest: other.guest },
        alertId,
        'mistaken',
      ).expect(403);
      expect(code(refused)).toBe('cannot_close');
      expect((refused.body as { message: string }).message).toBe("You can't close this alert.");
      expect(
        code(
          await closeAlert(s.outingId, { guest: other.guest }, alertId, 'unresolved').expect(403),
        ),
      ).toBe('cannot_close');
      await closeAlert(s.outingId, { guest: raiser.guest }, alertId, 'mistaken').expect(200);
    });

    it('is 200 for the same outcome twice and 409 alert_closed for a different one', async () => {
      const s = await withAlert();
      await closeAlert(s.outingId, s.org, s.alertId, 'unresolved').expect(200);
      await closeAlert(s.outingId, s.org, s.alertId, 'unresolved').expect(200);
      expect(code(await closeAlert(s.outingId, s.org, s.alertId, 'mistaken').expect(409))).toBe(
        'alert_closed',
      );
    });

    it('sends no second alert_closed push for a repeated close', async () => {
      const s = await withAlert();
      await t.subscribe(s.outingId, s.guest.member.id);
      await closeAlert(s.outingId, s.org, s.alertId, 'mistaken').expect(200);
      await idle();
      const count = h.pushFake.sent.length;
      expect(count).toBe(1);
      await closeAlert(s.outingId, s.org, s.alertId, 'mistaken').expect(200);
      await idle();
      expect(h.pushFake.sent).toHaveLength(count);
    });
  });

  describe('read', () => {
    it('orders open newest first, then closed; hides closed after 60 minutes', async () => {
      const s = await t.setup();
      const [a, b, c] = await Promise.all(['A', 'B', 'C'].map((n) => t.addChild(s.outingId, n)));
      const idA = state(await raise(s.outingId, s.org, a!.id).expect(201)).alerts[0]!.id;
      advance(1000);
      const idB = state(await raise(s.outingId, s.org, b!.id).expect(201)).alerts[0]!.id;
      advance(1000);
      const idC = state(await raise(s.outingId, s.org, c!.id).expect(201)).alerts[0]!.id;
      await closeAlert(s.outingId, s.org, idA, 'mistaken').expect(200);
      const body = state(await read(s.outingId, s.org).expect(200));
      expect(body.alerts.map((x) => x.id)).toEqual([idC, idB, idA]);
      const openBy = Object.fromEntries(body.children.map((x) => [x.id, x.openAlertId]));
      expect(openBy).toEqual({ [a!.id]: null, [b!.id]: idB, [c!.id]: idC });
      advance(59 * MIN);
      expect(state(await read(s.outingId, s.org).expect(200)).alerts.map((x) => x.id)).toContain(
        idA,
      );
      advance(2 * MIN);
      expect(
        state(await read(s.outingId, s.org).expect(200)).alerts.map((x) => x.id),
      ).not.toContain(idA);
    });

    it('shows notification status to organizer and co-organizer only', async () => {
      const s = await withAlert();
      await t.subscribe(s.outingId, s.guest.member.id);
      const org = state(await read(s.outingId, s.org).expect(200)).alerts[0]!;
      expect(org.people.every((p) => p.notification !== null)).toBe(true);
      const co = state(await read(s.outingId, { guest: s.co.guest }).expect(200)).alerts[0]!;
      expect(co.people.every((p) => p.notification !== null)).toBe(true);
      const guest = state(await read(s.outingId, { guest: s.guest.guest }).expect(200)).alerts[0]!;
      expect(guest.people.every((p) => p.notification === null)).toBe(true);
    });
  });

  describe('push', () => {
    it('sends exact payloads, never to the raiser, with no names and a hashed receipt', async () => {
      const s = await t.setup();
      const raiser = await t.addMember(s.outingId, { name: 'Rae' });
      const other = await t.addMember(s.outingId, { name: 'Oz' });
      const child = await t.addChild(s.outingId, 'Zed Childname');
      const subOrg = await t.subscribe(s.outingId, null);
      const subRaiser = await t.subscribe(s.outingId, raiser.member.id);
      const subOther = await t.subscribe(s.outingId, other.member.id);
      const res = await raise(s.outingId, { guest: raiser.guest }, child.id, {
        note: 'Secret note',
      }).expect(201);
      const alertId = state(res).alerts[0]!.id;
      await idle();
      expect(sentTo(subRaiser.endpoint)).toEqual([]);
      const toOther = sentTo(subOther.endpoint).map((p) => JSON.parse(p) as Record<string, string>);
      expect(toOther).toHaveLength(1);
      expect(Object.keys(toOther[0]!)).toEqual(['kind', 'url', 'alertId', 'receipt']);
      expect(toOther[0]).toMatchObject({ kind: 'alert', url: `/g/${s.outingId}`, alertId });
      expect(toOther[0]!.receipt).toMatch(/^[A-Za-z0-9_-]{43}$/);
      const toOrg = JSON.parse(sentTo(subOrg.endpoint)[0]!) as Record<string, string>;
      expect(toOrg.url).toBe(`/outings/${s.outingId}`);
      for (const s2 of h.pushFake.sent) {
        expect(s2.payload).not.toMatch(/Zed|Secret|Park/);
      }
      const rows = await prisma.alertDelivery.findMany({ where: { alertId } });
      expect(rows).toHaveLength(2);
      expect(rows.every((r) => r.state === 'sent' && r.sentAt !== null)).toBe(true);
      const hash = createHash('sha256').update(toOther[0]!.receipt!).digest('hex');
      expect(rows.map((r) => r.receiptHash)).toContain(hash);
      const recipients = await prisma.alertRecipient.findMany({ where: { alertId } });
      expect(recipients).toHaveLength(2); // organizer + other; never the raiser
    });

    it('sends alert_closed with only kind, url and alertId, and writes no rows', async () => {
      const s = await withAlert();
      const sub = await t.subscribe(s.outingId, s.guest.member.id);
      await idle();
      h.pushFake.sent.length = 0;
      await closeAlert(s.outingId, s.org, s.alertId, 'unresolved').expect(200);
      await idle();
      const payload = JSON.parse(sentTo(sub.endpoint)[0]!) as Record<string, string>;
      expect(Object.keys(payload)).toEqual(['kind', 'url', 'alertId']);
      expect(payload).toMatchObject({ kind: 'alert_closed', alertId: s.alertId });
      expect(await prisma.alertDelivery.count({ where: { alertId: s.alertId } })).toBe(0);
    });

    it('writes pending delivery rows in the transaction, then marks them sent', async () => {
      const s = await t.setup();
      const m = await t.addMember(s.outingId);
      const child = await t.addChild(s.outingId);
      await t.subscribe(s.outingId, m.member.id);
      const push = h.app.get(CoordinationPushService);
      const original = push.dispatchAlert.bind(push);
      const spy = jest.spyOn(push, 'dispatchAlert').mockImplementation(() => undefined);
      try {
        const alertId = state(await raise(s.outingId, s.org, child.id).expect(201)).alerts[0]!.id;
        const [row] = await prisma.alertDelivery.findMany({ where: { alertId } });
        expect(row?.state).toBe('pending');
        const view = state(await read(s.outingId, s.org).expect(200)).alerts[0]!;
        expect(view.people[0]?.notification?.state).toBe('pending');
        original(...(spy.mock.calls[0] as Parameters<typeof original>));
        await idle();
        expect(
          (await prisma.alertDelivery.findUniqueOrThrow({ where: { id: row!.id } })).state,
        ).toBe('sent');
      } finally {
        spy.mockRestore();
      }
    });

    it('skips a member removed between raise and dispatch (alert row failed)', async () => {
      const s = await t.setup();
      const m = await t.addMember(s.outingId);
      const child = await t.addChild(s.outingId);
      const sub = await t.subscribe(s.outingId, m.member.id);
      const push = h.app.get(CoordinationPushService);
      const original = push.dispatchAlert.bind(push);
      const spy = jest.spyOn(push, 'dispatchAlert').mockImplementation(() => undefined);
      try {
        const alertId = state(await raise(s.outingId, s.org, child.id).expect(201)).alerts[0]!.id;
        await prisma.member.update({ where: { id: m.member.id }, data: { status: 'removed' } });
        original(...(spy.mock.calls[0] as Parameters<typeof original>));
        await idle();
        expect(sentTo(sub.endpoint)).toEqual([]);
        const [row] = await prisma.alertDelivery.findMany({ where: { alertId } });
        expect(row?.state).toBe('failed');
      } finally {
        spy.mockRestore();
      }
    });

    it('also skips a removed member for a Phase 3 question push', async () => {
      const s = await t.setup();
      const m = await t.addMember(s.outingId);
      const child = await t.addChild(s.outingId);
      const sub = await t.subscribe(s.outingId, m.member.id);
      const push = h.app.get(CoordinationPushService);
      const spy = jest.spyOn(push, 'dispatch').mockImplementation(() => undefined);
      try {
        await t
          .send('post', `${base(s.outingId)}/questions`, s.org, {
            childId: child.id,
            elapsedMs: 0,
            clientRef: randomUUID(),
          })
          .expect(201);
        await prisma.member.update({ where: { id: m.member.id }, data: { status: 'removed' } });
        const args = spy.mock.calls[0]!;
        await push.notify(args[0], args[1], args[2]);
        expect(sentTo(sub.endpoint)).toEqual([]);
      } finally {
        spy.mockRestore();
      }
    });

    it('resets readiness on gone and marks the row failed', async () => {
      const s = await t.setup();
      const m = await t.addMember(s.outingId);
      const child = await t.addChild(s.outingId);
      const sub = await t.subscribe(s.outingId, m.member.id);
      await prisma.member.update({ where: { id: m.member.id }, data: { notifyStatus: 'ready' } });
      h.pushFake.nextResult({ kind: 'gone' });
      const alertId = state(await raise(s.outingId, s.org, child.id).expect(201)).alerts[0]!.id;
      await idle();
      expect(await prisma.pushSubscription.findUnique({ where: { id: sub.id } })).toBeNull();
      const member = await prisma.member.findUniqueOrThrow({ where: { id: m.member.id } });
      expect(member.notifyStatus).toBe('not_confirmed');
      const [row] = await prisma.alertDelivery.findMany({ where: { alertId } });
      expect(row?.state).toBe('failed');
    });

    it('logs only event, outing id, kind and counts', async () => {
      const s = await t.setup();
      const m = await t.addMember(s.outingId);
      const child = await t.addChild(s.outingId, 'Zed');
      await t.subscribe(s.outingId, m.member.id);
      const spy = jest.spyOn(Logger.prototype, 'log');
      try {
        const alertId = state(
          await raise(s.outingId, s.org, child.id, { note: 'Secret' }).expect(201),
        ).alerts[0]!.id;
        await idle();
        const calls = spy.mock.calls.map((c) => c[0]) as Record<string, unknown>[];
        expect(calls).toContainEqual({ event: 'alert.raised', outingId: s.outingId });
        expect(calls).toContainEqual({
          event: 'alert.push',
          outingId: s.outingId,
          kind: 'alert',
          sent: 1,
          gone: 0,
          failed: 0,
          skipped: 0,
        });
        expect(JSON.stringify(calls)).not.toMatch(new RegExp(`Zed|Secret|${alertId}`));
      } finally {
        spy.mockRestore();
      }
    });
  });
  describe('device receipts', () => {
    const RECEIPTS = '/v1/push/receipts';
    /** A raised alert with one subscribed guest; returns the guest's real receipt token. */
    const withReceipt = async () => {
      const s = await t.setup();
      const m = await t.addMember(s.outingId, { name: 'Oz' });
      const child = await t.addChild(s.outingId, 'Zed');
      const sub = await t.subscribe(s.outingId, m.member.id);
      await raise(s.outingId, s.org, child.id).expect(201);
      await idle();
      const payload = JSON.parse(sentTo(sub.endpoint)[0]!) as { receipt: string; alertId: string };
      const hash = createHash('sha256').update(payload.receipt).digest('hex');
      return { ...s, token: payload.receipt, hash };
    };
    // No Origin header, like the website's server forwarding a receipt.
    const receipt = (body: unknown, server = h) =>
      request(server.app.getHttpServer())
        .post(RECEIPTS)
        .send(body as object);

    it('is accepted without an Origin, sets deviceAt once and keeps the first time', async () => {
      const r = await withReceipt();
      await receipt({ token: r.token }).expect(204);
      const first = await prisma.alertDelivery.findUniqueOrThrow({
        where: { receiptHash: r.hash },
      });
      expect(first.deviceAt).toEqual(T0);
      advance(5 * MIN);
      await receipt({ token: r.token }).expect(204);
      const second = await prisma.alertDelivery.findUniqueOrThrow({
        where: { receiptHash: r.hash },
      });
      expect(second.deviceAt).toEqual(T0);
    });

    it('still refuses other POSTs without an Origin', async () => {
      await request(h.app.getHttpServer()).post('/v1/auth/sign-in').send({}).expect(403);
    });

    it('answers 204 and changes nothing for unknown, malformed and odd bodies', async () => {
      const r = await withReceipt();
      const before = await prisma.alertDelivery.count({ where: { deviceAt: { not: null } } });
      await receipt({ token: 'A'.repeat(43) }).expect(204);
      for (const body of [
        {},
        { token: 'short' },
        { token: 42 },
        { token: null },
        { token: `${r.token}x` },
        [],
      ]) {
        await receipt(body).expect(204);
      }
      await request(h.app.getHttpServer()).post(RECEIPTS).expect(204);
      expect(await prisma.alertDelivery.count({ where: { deviceAt: { not: null } } })).toBe(before);
    });

    it('ignores extra fields', async () => {
      const r = await withReceipt();
      await receipt({ token: r.token, extra: 1 }).expect(204);
      const row = await prisma.alertDelivery.findUniqueOrThrow({ where: { receiptHash: r.hash } });
      expect(row.deviceAt).not.toBeNull();
    });

    it('stores only the hash: no column holds the token', async () => {
      const r = await withReceipt();
      const rows = await prisma.alertDelivery.findMany({ where: { receiptHash: r.hash } });
      expect(JSON.stringify(rows)).not.toContain(r.token);
    });

    it('logs only the event and outing id, and only when newly marked', async () => {
      const r = await withReceipt();
      const spy = jest.spyOn(Logger.prototype, 'log');
      try {
        await receipt({ token: r.token }).expect(204);
        await receipt({ token: r.token }).expect(204);
        await receipt({ token: 'B'.repeat(43) }).expect(204);
        const calls = spy.mock.calls.map((c) => c[0]) as Record<string, unknown>[];
        const mine = calls.filter((c) => c.event === 'alert.receipt');
        expect(mine).toEqual([{ event: 'alert.receipt', outingId: r.outingId }]);
        expect(JSON.stringify(calls)).not.toContain(r.token);
      } finally {
        spy.mockRestore();
      }
    });

    it('still answers 204 and logs a token-free error when the database fails', async () => {
      const r = await withReceipt();
      const db = h.app.get(PrismaService);
      const fail = jest
        .spyOn(db.alertDelivery, 'findUnique')
        .mockRejectedValueOnce(new Error('db down'));
      const spy = jest.spyOn(Logger.prototype, 'error');
      try {
        await receipt({ token: r.token }).expect(204);
        const calls = spy.mock.calls.map((c) => c[0]);
        expect(calls).toContainEqual({ event: 'alert.receipt_error' });
        expect(JSON.stringify(calls)).not.toContain(r.token);
      } finally {
        spy.mockRestore();
        fail.mockRestore();
      }
    });

    it('404s when urgent alerts are off', async () => {
      const off = await buildApp({ URGENT_ALERTS_ENABLED: 'false' });
      try {
        await receipt({ token: 'A'.repeat(43) }, off).expect(404);
      } finally {
        await off.close();
      }
    });

    it('writes nothing over 600 a minute but still answers 204', async () => {
      const r = await withReceipt();
      h.clock.now = new Date(T0.getTime() + 10 * HOUR);
      for (let i = 0; i < 600; i++) await receipt({ token: 'C'.repeat(43) }).expect(204);
      await receipt({ token: r.token }).expect(204);
      const row = await prisma.alertDelivery.findUniqueOrThrow({ where: { receiptHash: r.hash } });
      expect(row.deviceAt).toBeNull();
      advance(61_000);
      await receipt({ token: r.token }).expect(204);
      expect(
        (await prisma.alertDelivery.findUniqueOrThrow({ where: { receiptHash: r.hash } })).deviceAt,
      ).not.toBeNull();
    });
  });

  describe('removing a child with an open alert', () => {
    it('is refused with 409 child_has_open_alert, then allowed once the alert is closed', async () => {
      const s = await withAlert();
      const path = `/v1/outings/${s.outingId}/children/${s.child.id}`;
      const refused = await t.send('delete', path, s.org).expect(409);
      expect(code(refused)).toBe('child_has_open_alert');
      expect((refused.body as { message: string }).message).toBe(
        'This child has an urgent alert open. Close the alert first.',
      );
      expect(await prisma.child.count({ where: { id: s.child.id } })).toBe(1);
      expect(await prisma.urgentAlert.count({ where: { id: s.alertId, closedAt: null } })).toBe(1);

      await closeAlert(s.outingId, s.org, s.alertId, 'unresolved').expect(200);
      await t.send('delete', path, s.org).expect(200);
      expect(await prisma.child.count({ where: { id: s.child.id } })).toBe(0);
    });

    it('is allowed when urgent alerts are switched off, even with an alert still open', async () => {
      const s = await withAlert();
      const off = await buildApp({ URGENT_ALERTS_ENABLED: 'false' });
      try {
        const offT = coordinationHelpers(off, prisma);
        const path = `/v1/outings/${s.outingId}/children/${s.child.id}`;
        await offT.send('delete', path, s.org).expect(200);
        expect(await prisma.child.count({ where: { id: s.child.id } })).toBe(0);
      } finally {
        await off.close();
      }
    });
  });
});
