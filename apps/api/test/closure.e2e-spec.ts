import { PrismaClient } from '@rallvo/database';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { ClosureService } from '../src/closure/closure.service';
import { CoordinationPushService } from '../src/coordination/coordination-push.service';
import { NotificationsService } from '../src/notifications/notifications.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  buildApp,
  coordinationHelpers,
  HOUR,
  T0,
  type Auth,
  type Harness,
} from './support/coordination-harness';

const code = (res: { body: unknown }) => (res.body as { code: string }).code;
// The harness outing runs T0 + 48 h to T0 + 54 h.
const RUNNING = new Date(T0.getTime() + 49 * HOUR);
const ENDS = new Date(T0.getTime() + 54 * HOUR);

describe('Closure: manual end and what closing does (integration)', () => {
  const prisma = new PrismaClient();
  let h: Harness;
  let t: ReturnType<typeof coordinationHelpers>;
  /** Creates the outing at T0 (the API refuses a start in the past), then moves to RUNNING. */
  const setup = async (paid = true) => {
    h.clock.now = new Date(T0);
    const s = await t.setup(paid);
    // The harness pays by inserting an entitlement only; a real paid outing is scheduled.
    if (paid)
      await prisma.outing.update({ where: { id: s.outingId }, data: { status: 'scheduled' } });
    h.clock.now = new Date(RUNNING);
    return s;
  };

  beforeAll(async () => {
    h = await buildApp({});
    t = coordinationHelpers(h, prisma);
  });
  afterAll(async () => {
    await h.close();
    await prisma.$disconnect();
  });
  beforeEach(() => {
    h.clock.now = new Date(RUNNING);
    h.pushFake.sent.length = 0;
  });

  const end = (outingId: string, auth: Auth) => t.send('post', `/v1/outings/${outingId}/end`, auth);
  const base = (outingId: string) => `/v1/outings/${outingId}/coordination`;
  const outingRow = (id: string) => prisma.outing.findUniqueOrThrow({ where: { id } });
  const idle = () => h.app.get(CoordinationPushService).idle();
  const closeNow = (id: string) =>
    h.app
      .get(PrismaService)
      .$transaction((tx) => h.app.get(ClosureService).closeOuting(tx, id, new Date(h.clock.now)));

  describe('POST /outings/:id/end', () => {
    it('ends a running outing, then replays as 200', async () => {
      const s = await setup();
      const res = await end(s.outingId, s.org).expect(200);
      expect(res.body).toMatchObject({
        status: 'completed',
        endedAt: RUNNING.toISOString(),
        closedAt: RUNNING.toISOString(),
        reportState: 'available',
      });
      const row = await outingRow(s.outingId);
      expect(row.status).toBe('completed');
      expect(row.endedAt).toEqual(RUNNING);
      expect(row.closedAt).toEqual(RUNNING);
      h.clock.now = new Date(RUNNING.getTime() + HOUR);
      const again = await end(s.outingId, s.org).expect(200);
      expect(again.body).toMatchObject({ status: 'completed', endedAt: RUNNING.toISOString() });
      expect((await outingRow(s.outingId)).endedAt).toEqual(RUNNING);
    });

    it('responds without waiting for a hung report email provider (CR3)', async () => {
      const s = await setup();
      const realSend = h.fake.send.bind(h.fake);
      let started = false;
      h.fake.send = () => {
        started = true;
        return new Promise<void>(() => undefined);
      };
      try {
        const res = await end(s.outingId, s.org).expect(200);
        expect(res.body).toMatchObject({ status: 'completed' });
        // The email was started in the background and is still hung.
        await new Promise((r) => setTimeout(r, 50));
        expect(started).toBe(true);
      } finally {
        h.fake.send = realSend;
      }
    });

    it('is 409 outing_not_active before the start, unpaid, after the end, or with a suspended pass', async () => {
      const early = await setup();
      h.clock.now = new Date(T0);
      expect(code(await end(early.outingId, early.org).expect(409))).toBe('outing_not_active');

      h.clock.now = new Date(RUNNING);
      const unpaid = await setup(false);
      expect(code(await end(unpaid.outingId, unpaid.org).expect(409))).toBe('outing_not_active');

      const suspended = await setup();
      await prisma.entitlement.update({
        where: { outingId: suspended.outingId },
        data: { suspendedAt: T0 },
      });
      expect(code(await end(suspended.outingId, suspended.org).expect(409))).toBe(
        'outing_not_active',
      );

      const late = await setup();
      h.clock.now = new Date(ENDS.getTime() + 1);
      expect(code(await end(late.outingId, late.org).expect(409))).toBe('outing_not_active');
      expect((await outingRow(late.outingId)).closedAt).toBeNull();
    });

    it('is 404 for another organizer and 401 with no session', async () => {
      const s = await setup();
      const other = await t.signedIn();
      await end(s.outingId, { session: other.session }).expect(404);
      await end(s.outingId, {}).expect(401);
      expect((await outingRow(s.outingId)).status).toBe('scheduled');
    });
  });

  describe('closure effects', () => {
    /** Outing with a child, two members, a pending request, an open alert and an open question. */
    const busy = async () => {
      const s = await setup();
      const child = await t.addChild(s.outingId, 'Zed');
      const guest = await t.addMember(s.outingId);
      const pending = await t.addMember(s.outingId, { status: 'pending' });
      const alert = await prisma.urgentAlert.create({
        data: {
          outingId: s.outingId,
          childId: child.id,
          tappedAt: RUNNING,
          receivedAt: RUNNING,
          late: false,
        },
      });
      const question = await t.addQuestion(s.outingId, child.id);
      return { ...s, child, guest, pending, alert, question };
    };

    it('revokes the invitation, ends sessions, declines pending, records open items as unresolved', async () => {
      const s = await busy();
      await end(s.outingId, s.org).expect(200);

      const invitations = await prisma.invitation.findMany({ where: { outingId: s.outingId } });
      expect(invitations.every((i) => i.revokedAt?.getTime() === RUNNING.getTime())).toBe(true);
      const sessions = await prisma.guestSession.findMany({
        where: { member: { outingId: s.outingId } },
      });
      expect(sessions).toHaveLength(2);
      expect(sessions.every((x) => x.expiresAt.getTime() === RUNNING.getTime())).toBe(true);
      const pending = await prisma.member.findUniqueOrThrow({ where: { id: s.pending.member.id } });
      expect(pending).toMatchObject({ status: 'declined' });
      expect(pending.decidedAt).toEqual(RUNNING);
      const approved = await prisma.member.findUniqueOrThrow({ where: { id: s.guest.member.id } });
      expect(approved.status).toBe('approved');

      const alert = await prisma.urgentAlert.findUniqueOrThrow({ where: { id: s.alert.id } });
      expect(alert).toMatchObject({
        status: 'unresolved',
        closedByMemberId: null,
        closedByOrganizer: false,
      });
      expect(alert.closedAt).toEqual(RUNNING);
      const question = await prisma.whereaboutsQuestion.findUniqueOrThrow({
        where: { id: s.question.id },
      });
      expect(question).toMatchObject({
        status: 'unresolved',
        closedByMemberId: null,
        closedByOrganizer: false,
      });
      expect(question.closedAt).toEqual(RUNNING);
    });

    it('closeOuting returns true, then false, and changes nothing the second time', async () => {
      const s = await busy();
      // The outing has ended on its own: closure at the time-based end uses endsAt.
      h.clock.now = new Date(ENDS.getTime() + 5 * HOUR);
      expect(await closeNow(s.outingId)).toBe(true);
      const first = await outingRow(s.outingId);
      expect(first.closedAt).toEqual(ENDS);
      expect(first.status).toBe('scheduled');
      expect(await closeNow(s.outingId)).toBe(false);
      expect((await outingRow(s.outingId)).closedAt).toEqual(ENDS);
      const alert = await prisma.urgentAlert.findUniqueOrThrow({ where: { id: s.alert.id } });
      expect(alert.closedAt).toEqual(ENDS);
    });

    it('does not close an outing that is still running and was not ended', async () => {
      const s = await setup();
      expect(await closeNow(s.outingId)).toBe(false);
      expect((await outingRow(s.outingId)).closedAt).toBeNull();
    });

    it('gives an ended guest closedReason ended with no group data, inside the grace window, and 403 on coordination', async () => {
      const s = await busy();
      await end(s.outingId, s.org).expect(200);
      h.clock.now = new Date(RUNNING.getTime() + HOUR);
      const read = await t
        .send('get', `/v1/guest/outings/${s.outingId}`, { guest: s.guest.guest })
        .expect(200);
      expect(read.body).toMatchObject({
        closedReason: 'ended',
        outing: null,
        adults: null,
        children: null,
        manage: null,
      });
      await t.send('get', base(s.outingId), { guest: s.guest.guest }).expect(403);
      await t
        .send(
          'post',
          `${base(s.outingId)}/questions`,
          { guest: s.guest.guest },
          { childId: s.child.id, elapsedMs: 0, clientRef: randomUUID() },
        )
        .expect(403);
      await t
        .send('post', `/v1/outings/${s.outingId}/invitation`, { guest: s.guest.guest })
        .expect(403);
      // Past the existing 24 h grace the guest page gets the "link no longer works" 404.
      h.clock.now = new Date(RUNNING.getTime() + 25 * HOUR);
      await t.send('get', `/v1/guest/outings/${s.outingId}`, { guest: s.guest.guest }).expect(404);
    });

    it('makes the invite link unavailable', async () => {
      const s = await busy();
      const token = (await prisma.invitation.findFirstOrThrow({ where: { outingId: s.outingId } }))
        .token;
      await t.send('post', '/v1/invitations/preview', {}, { token }).expect(201);
      await end(s.outingId, s.org).expect(200);
      const res = await t.send('post', '/v1/invitations/preview', {}, { token }).expect(404);
      expect(code(res)).toBe('invite_unavailable');
    });

    it('refuses an organizer alert close and every coordination write after the end (group_closed)', async () => {
      const s = await busy();
      await end(s.outingId, s.org).expect(200);
      const res = await t
        .send('post', `${base(s.outingId)}/alerts/${s.alert.id}/close`, s.org, {
          outcome: 'unresolved',
          clientRef: randomUUID(),
        })
        .expect(409);
      expect(code(res)).toBe('group_closed');
      const ask = await t
        .send('post', `${base(s.outingId)}/questions`, s.org, {
          childId: s.child.id,
          elapsedMs: 0,
          clientRef: randomUUID(),
        })
        .expect(409);
      expect(code(ask)).toBe('group_closed');
    });
  });

  describe('PATCH after closure', () => {
    it('is refused after closure and after purge, and cannot restore the destination', async () => {
      const s = await setup();
      await prisma.outing.update({ where: { id: s.outingId }, data: { destination: 'Park' } });
      await end(s.outingId, s.org).expect(200);
      const patch = (body: object) => t.send('patch', `/v1/outings/${s.outingId}`, s.org, body);
      expect(code(await patch({ destination: 'Zoo' }).expect(409))).toBe('field_locked');
      // Purge (Task 4) clears the destination and sets purgedAt; closed outings stay locked.
      await prisma.outing.update({
        where: { id: s.outingId },
        data: { destination: null, purgedAt: RUNNING },
      });
      expect(code(await patch({ destination: 'Zoo' }).expect(409))).toBe('field_locked');
      expect(code(await patch({ name: 'New' }).expect(409))).toBe('field_locked');
      expect((await outingRow(s.outingId)).destination).toBeNull();
    });

    it('is refused when closure set closedAt on a still-scheduled outing', async () => {
      const s = await setup();
      await prisma.outing.update({ where: { id: s.outingId }, data: { closedAt: RUNNING } });
      h.clock.now = new Date(T0); // the stored dates alone would still allow editing the name
      expect(
        code(await t.send('patch', `/v1/outings/${s.outingId}`, s.org, { name: 'X' }).expect(409)),
      ).toBe('field_locked');
    });
  });

  describe('push and receipts after closure', () => {
    it('skips the remaining sends when the outing closes mid-batch', async () => {
      const s = await setup();
      const members = [
        await t.addMember(s.outingId),
        await t.addMember(s.outingId),
        await t.addMember(s.outingId),
      ];
      for (const m of members) await t.subscribe(s.outingId, m.member.id);
      const realSend = h.pushFake.send.bind(h.pushFake);
      let calls = 0;
      h.pushFake.send = async (...args) => {
        const result = await realSend(...args);
        calls += 1;
        if (calls === 1) {
          await prisma.outing.update({
            where: { id: s.outingId },
            data: { status: 'completed', endedAt: RUNNING, closedAt: RUNNING },
          });
        }
        return result;
      };
      try {
        await h.app.get(CoordinationPushService).notify(
          s.outingId,
          'question',
          members.map((m) => m.member.id),
        );
      } finally {
        h.pushFake.send = realSend;
      }
      expect(h.pushFake.sent).toHaveLength(1);
    });

    it('sends nothing for an outing that is already closed', async () => {
      const s = await setup();
      const m = await t.addMember(s.outingId);
      await t.subscribe(s.outingId, m.member.id);
      await t.subscribe(s.outingId, null);
      await end(s.outingId, s.org).expect(200);
      const svc = h.app.get(CoordinationPushService);
      await svc.notify(s.outingId, 'reminder', [m.member.id, 'organizer']);
      expect(h.pushFake.sent).toHaveLength(0);
    });

    it('sends nothing for an alert close once the outing is closed', async () => {
      const s = await setup();
      const m = await t.addMember(s.outingId);
      await t.subscribe(s.outingId, m.member.id);
      await end(s.outingId, s.org).expect(200);
      h.app
        .get(CoordinationPushService)
        .dispatchAlert(s.outingId, { kind: 'alert_closed', alertId: randomUUID() }, [m.member.id]);
      await idle();
      expect(h.pushFake.sent).toHaveLength(0);
    });

    it('skips an alert raise send once the outing has passed endsAt, before it is closed', async () => {
      const s = await setup();
      const child = await t.addChild(s.outingId);
      const m = await t.addMember(s.outingId);
      const sub = await t.subscribe(s.outingId, m.member.id);
      const alert = await prisma.urgentAlert.create({
        data: {
          outingId: s.outingId,
          childId: child.id,
          tappedAt: RUNNING,
          receivedAt: RUNNING,
          late: false,
        },
      });
      const delivery = await prisma.alertDelivery.create({
        data: {
          alertId: alert.id,
          memberId: m.member.id,
          subscriptionId: sub.id,
          receiptHash: randomUUID(),
        },
      });
      // Past the end time, but the sweep has not closed it yet.
      h.clock.now = new Date(ENDS.getTime() + 1);
      expect((await outingRow(s.outingId)).closedAt).toBeNull();
      h.app.get(CoordinationPushService).dispatchAlert(
        s.outingId,
        {
          kind: 'alert',
          alertId: alert.id,
          deliveries: [{ id: delivery.id, subscriptionId: sub.id, token: 'x'.repeat(43) }],
        },
        [m.member.id],
      );
      await idle();
      expect(h.pushFake.sent).toHaveLength(0);
      expect(
        (await prisma.alertDelivery.findUniqueOrThrow({ where: { id: delivery.id } })).state,
      ).toBe('failed');
    });

    it('refuses the notification test send after closure, including a close between the check and the send', async () => {
      const s = await setup();
      await t.subscribe(s.outingId, null);
      const path = `/v1/outings/${s.outingId}/notifications/test`;
      // Closed between the open check and the send.
      const svc = h.app.get(NotificationsService) as unknown as {
        locked: (...a: unknown[]) => Promise<unknown>;
      };
      const realLocked = svc.locked.bind(svc);
      svc.locked = async (...a) => {
        const r = await realLocked(...a);
        await prisma.outing.update({ where: { id: s.outingId }, data: { closedAt: RUNNING } });
        return r;
      };
      try {
        expect(code(await t.send('post', path, s.org).expect(409))).toBe('group_closed');
      } finally {
        svc.locked = realLocked;
      }
      expect(h.pushFake.sent).toHaveLength(0);
      // And plainly after closure.
      expect(code(await t.send('post', path, s.org).expect(409))).toBe('group_closed');
      expect(h.pushFake.sent).toHaveLength(0);
    });

    it('leaves deviceAt null for a receipt that arrives after closure', async () => {
      const s = await setup();
      const child = await t.addChild(s.outingId);
      const m = await t.addMember(s.outingId);
      const sub = await t.subscribe(s.outingId, m.member.id);
      const raised = await t
        .send('post', `${base(s.outingId)}/alerts`, s.org, {
          childId: child.id,
          elapsedMs: 0,
          clientRef: randomUUID(),
        })
        .expect(201);
      expect(raised.status).toBe(201);
      await idle();
      const sent = h.pushFake.sent.find((x) => x.target.endpoint === sub.endpoint)!;
      const token = (JSON.parse(sent.payload) as { receipt: string }).receipt;
      await end(s.outingId, s.org).expect(200);
      await request(h.app.getHttpServer()).post('/v1/push/receipts').send({ token }).expect(204);
      const rows = await prisma.alertDelivery.findMany({
        where: { alert: { outingId: s.outingId } },
      });
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((r) => r.deviceAt === null)).toBe(true);
    });
  });
});
