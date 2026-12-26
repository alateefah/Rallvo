import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@rallvo/database';
import { ClosureService } from '../src/closure/closure.service';
import { PURGE_RUNNER } from '../src/closure/closure.constants';
import { OutingClosureTimer } from '../src/closure/outing-closure.timer';
import type { PurgeRunner } from '../src/closure/dto/purge-runner.dto';
import { CoordinationPushService } from '../src/coordination/coordination-push.service';
import { GroupService } from '../src/group/group.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  buildApp,
  coordinationHelpers,
  HOUR,
  T0,
  type Harness,
} from './support/coordination-harness';

const MIN = 60_000;
const ENDS = new Date(T0.getTime() + 54 * HOUR);

describe('Closure sweep (integration)', () => {
  const prisma = new PrismaClient();
  let h: Harness;
  let t: ReturnType<typeof coordinationHelpers>;
  let timer: OutingClosureTimer;

  const setup = async () => {
    h.clock.now = new Date(T0);
    const s = await t.setup(true);
    await prisma.outing.update({ where: { id: s.outingId }, data: { status: 'scheduled' } });
    return s;
  };
  const row = (id: string) => prisma.outing.findUniqueOrThrow({ where: { id } });
  const emails = () =>
    h.fake.sent.filter((m) => m.subject === 'Your Rallvo outing report is ready');
  const secondTimer = () =>
    new OutingClosureTimer(
      h.app.get(ConfigService),
      h.app.get(PrismaService),
      h.app.get(GroupService),
      h.app.get(ClosureService),
      h.app.get(CoordinationPushService),
      h.app.get(PURGE_RUNNER),
      () => new Date(h.clock.now),
    );

  beforeAll(async () => {
    h = await buildApp({});
    t = coordinationHelpers(h, prisma);
    timer = h.app.get(OutingClosureTimer);
  });
  afterAll(async () => {
    await h.close();
    await prisma.$disconnect();
  });
  beforeEach(async () => {
    // Relies on `jest --runInBand` (package.json test:integration): this marks every outing
    // closed and purged, which would break other spec files running in parallel.
    // Outings left by earlier tests or other spec files must not be swept: mark them purged.
    await prisma.outing.updateMany({
      data: { closedAt: T0, purgedAt: T0, closingWarnedAt: T0 },
    });
    h.pushFake.sent.length = 0;
    h.fake.sent.length = 0;
  });

  describe('warning push', () => {
    it('claims once across two ticks and two concurrent instances, to ready people only', async () => {
      const s = await setup();
      const ready = await t.addMember(s.outingId);
      const notReady = await t.addMember(s.outingId);
      await prisma.member.update({
        where: { id: ready.member.id },
        data: { notifyStatus: 'ready' },
      });
      await prisma.outing.update({
        where: { id: s.outingId },
        data: { organizerNotifyStatus: 'ready' },
      });
      await t.subscribe(s.outingId, ready.member.id);
      await t.subscribe(s.outingId, notReady.member.id);
      await t.subscribe(s.outingId, null);
      h.clock.now = new Date(ENDS.getTime() - 14 * MIN);
      await Promise.all([timer.tick(), secondTimer().tick()]);
      await timer.tick();
      await timer.idle();
      await h.app.get(CoordinationPushService).idle();
      expect(h.pushFake.sent).toHaveLength(2);
      const bodies = h.pushFake.sent.map((x) => JSON.parse(x.payload) as Record<string, string>);
      for (const b of bodies) {
        expect(Object.keys(b).sort()).toEqual(['kind', 'url']);
        expect(b.kind).toBe('closing');
      }
      expect(bodies.map((b) => b.url).sort()).toEqual(
        [`/g/${s.outingId}`, `/outings/${s.outingId}`].sort(),
      );
      expect((await row(s.outingId)).closingWarnedAt).toEqual(h.clock.now);
    });

    it('does not warn before the window, and never warns an outing shorter than 15 minutes', async () => {
      const early = await setup();
      await t.subscribe(early.outingId, null);
      await prisma.outing.update({
        where: { id: early.outingId },
        data: { organizerNotifyStatus: 'ready' },
      });
      const short = await setup();
      await t.subscribe(short.outingId, null);
      await prisma.outing.update({
        where: { id: short.outingId },
        data: {
          organizerNotifyStatus: 'ready',
          startsAt: new Date(ENDS.getTime() - 10 * MIN),
          endsAt: ENDS,
        },
      });
      h.clock.now = new Date(ENDS.getTime() - 20 * MIN);
      await timer.tick();
      h.clock.now = new Date(ENDS.getTime() - 5 * MIN);
      await timer.tick();
      await timer.idle();
      await h.app.get(CoordinationPushService).idle();
      const warned = await prisma.outing.findMany({
        where: { id: { in: [early.outingId, short.outingId] } },
        select: { id: true, closingWarnedAt: true },
      });
      expect(warned.find((w) => w.id === short.outingId)!.closingWarnedAt).toBeNull();
      expect(warned.find((w) => w.id === early.outingId)!.closingWarnedAt).not.toBeNull();
      expect(h.pushFake.sent).toHaveLength(1);
    });
  });

  describe('closing', () => {
    it('stamps closedAt = endsAt on a late tick and sends the report email once', async () => {
      const s = await setup();
      h.clock.now = new Date(ENDS.getTime() + 10 * MIN);
      await Promise.all([timer.tick(), secondTimer().tick()]);
      await timer.tick();
      await h.app.get(ClosureService).idle();
      const closed = await row(s.outingId);
      expect(closed.closedAt).toEqual(ENDS);
      const mails = emails().filter((m) => m.text.includes('/outings'));
      const organizer = await prisma.organizer.findUniqueOrThrow({
        where: { id: closed.organizerId },
      });
      expect(mails.filter((m) => m.to === organizer.email)).toHaveLength(1);
      const mail = mails.find((m) => m.to === organizer.email)!;
      expect(mail.text).not.toContain(closed.name);
      expect(mail.text).toContain('https://app.example.test/outings');
    });

    it('sends no email for an outing that ended more than 24 hours ago (deploy day)', async () => {
      const s = await setup();
      h.clock.now = new Date(ENDS.getTime() + 25 * HOUR);
      await timer.tick();
      await h.app.get(ClosureService).idle();
      expect((await row(s.outingId)).closedAt).toEqual(ENDS);
      expect(emails()).toHaveLength(0);
    });

    it('does not close an unpaid outing', async () => {
      h.clock.now = new Date(T0);
      const s = await t.setup(false);
      h.clock.now = new Date(ENDS.getTime() + MIN);
      await timer.tick();
      expect((await row(s.outingId)).closedAt).toBeNull();
    });

    it('an outing that fails to close does not stop the others, and the sweep never throws', async () => {
      const a = await setup();
      const b = await setup();
      await prisma.outing.update({
        where: { id: a.outingId },
        data: { endsAt: new Date(ENDS.getTime() - HOUR) },
      });
      h.clock.now = new Date(ENDS.getTime() + MIN);
      const closure = h.app.get(ClosureService);
      const real = closure.closeInOwnTransaction.bind(closure);
      const spy = jest
        .spyOn(closure, 'closeInOwnTransaction')
        .mockImplementation((id, now) =>
          id === a.outingId ? Promise.reject(new Error('boom')) : real(id, now),
        );
      try {
        await expect(timer.tick()).resolves.toBeUndefined();
      } finally {
        spy.mockRestore();
      }
      expect((await row(a.outingId)).closedAt).toBeNull();
      expect((await row(b.outingId)).closedAt).toEqual(ENDS);
    });
  });

  describe('a stalled email', () => {
    it('does not block the next tick from warning and closing', async () => {
      const closing = await setup();
      const warning = await setup();
      await t.subscribe(warning.outingId, null);
      await prisma.outing.update({
        where: { id: warning.outingId },
        data: { organizerNotifyStatus: 'ready', endsAt: new Date(ENDS.getTime() + 30 * MIN) },
      });
      const realSend = h.fake.send.bind(h.fake);
      h.fake.send = () => new Promise<void>(() => undefined);
      try {
        h.clock.now = new Date(ENDS.getTime() + MIN);
        await timer.tick();
        expect((await row(closing.outingId)).closedAt).toEqual(ENDS);
        // The email is hung, yet the next tick runs its warn step.
        h.clock.now = new Date(ENDS.getTime() + 20 * MIN);
        await timer.tick();
        await timer.idle();
        await h.app.get(CoordinationPushService).idle();
        expect((await row(warning.outingId)).closingWarnedAt).not.toBeNull();
        expect(h.pushFake.sent).toHaveLength(1);
      } finally {
        h.fake.send = realSend;
      }
    });
  });

  describe('purge step and feedback comments', () => {
    it('hands outings closed 24 hours ago to the purge runner, and clears comments older than 30 days', async () => {
      const s = await setup();
      const runner = h.app.get<PurgeRunner>(PURGE_RUNNER);
      const spy = jest.spyOn(runner, 'purgeOuting');
      h.clock.now = new Date(ENDS.getTime() + 25 * HOUR);
      const organizerId = (await row(s.outingId)).organizerId;
      const old = await prisma.organizerFeedback.create({
        data: {
          organizerId,
          rating: 'went_well',
          comment: 'old',
          commentWrittenAt: new Date(h.clock.now.getTime() - 31 * 24 * HOUR),
          outingEndedOn: ENDS,
          outingRef: 'a',
        },
      });
      const fresh = await prisma.organizerFeedback.create({
        data: {
          organizerId,
          rating: 'mixed',
          comment: 'new',
          commentWrittenAt: h.clock.now,
          outingEndedOn: ENDS,
          outingRef: 'b',
        },
      });
      try {
        await timer.tick();
        expect(spy).toHaveBeenCalledWith(s.outingId, h.clock.now, { early: false });
      } finally {
        spy.mockRestore();
      }
      const rows = await prisma.organizerFeedback.findMany({
        where: { id: { in: [old.id, fresh.id] } },
      });
      expect(rows.find((r) => r.id === old.id)!.comment).toBeNull();
      expect(rows.find((r) => r.id === fresh.id)!.comment).toBe('new');
    });

    it('a purge after the comment was written does not extend its life (CR2)', async () => {
      const s = await setup();
      h.clock.now = new Date(ENDS.getTime() + 25 * HOUR);
      const organizerId = (await row(s.outingId)).organizerId;
      const written = new Date(h.clock.now.getTime() - 31 * 24 * HOUR);
      const fb = await prisma.organizerFeedback.create({
        data: {
          organizerId,
          rating: 'mixed',
          comment: 'ok',
          commentWrittenAt: written,
          outingEndedOn: ENDS,
          outingRef: s.outingId,
        },
      });
      // The purge nulls outingRef, which bumps updatedAt to the real now; the comment still goes.
      await prisma.outing.update({ where: { id: s.outingId }, data: { closedAt: ENDS } });
      await timer.tick();
      const after = await prisma.organizerFeedback.findUniqueOrThrow({ where: { id: fb.id } });
      expect(after.outingRef).toBeNull();
      expect(after.comment).toBeNull();
      expect(after.commentWrittenAt).toBeNull();
    });
  });

  describe('back-off for outings the sweep keeps failing on (CR4)', () => {
    it('20 outings that keep failing do not starve a healthy due outing', async () => {
      const bad: string[] = [];
      for (let i = 0; i < 20; i += 1) {
        const s = await setup();
        await prisma.outing.update({
          where: { id: s.outingId },
          data: { closedAt: new Date(ENDS.getTime() - (60 + i) * 60_000), purgedAt: null },
        });
        bad.push(s.outingId);
      }
      const good = await setup();
      await prisma.outing.update({
        where: { id: good.outingId },
        data: { closedAt: ENDS, purgedAt: null },
      });
      h.clock.now = new Date(ENDS.getTime() + 25 * HOUR);
      const runner = h.app.get<PurgeRunner>(PURGE_RUNNER);
      const real = runner.purgeOuting.bind(runner);
      const spy = jest
        .spyOn(runner, 'purgeOuting')
        .mockImplementation((id, now, options) =>
          bad.includes(id) ? Promise.reject(new Error('boom')) : real(id, now, options),
        );
      try {
        await timer.tick();
        await timer.tick();
      } finally {
        spy.mockRestore();
      }
      expect((await row(good.outingId)).purgedAt).not.toBeNull();
      expect((await row(good.outingId)).sweepFailedAt).toBeNull();
      expect((await row(bad[0]!)).sweepFailedAt).toEqual(h.clock.now);
    });

    it('an incomplete purge is stamped, and a later success clears the stamp', async () => {
      const s = await setup();
      h.clock.now = new Date(ENDS.getTime() + 25 * HOUR);
      await prisma.outing.update({ where: { id: s.outingId }, data: { closedAt: ENDS } });
      const runner = h.app.get<PurgeRunner>(PURGE_RUNNER);
      const spy = jest.spyOn(runner, 'purgeOuting').mockResolvedValueOnce('incomplete');
      try {
        await timer.tick();
      } finally {
        spy.mockRestore();
      }
      expect((await row(s.outingId)).sweepFailedAt).toEqual(h.clock.now);
      await timer.tick();
      const after = await row(s.outingId);
      expect(after.purgedAt).not.toBeNull();
      expect(after.sweepFailedAt).toBeNull();
    });
  });

  describe('slow warning pushes (CR6)', () => {
    it('a slow push does not delay closing a due outing in the same tick', async () => {
      const warning = await setup();
      await t.subscribe(warning.outingId, null);
      await prisma.outing.update({
        where: { id: warning.outingId },
        data: { organizerNotifyStatus: 'ready' },
      });
      const closing = await setup();
      await prisma.outing.update({
        where: { id: closing.outingId },
        data: {
          startsAt: new Date(ENDS.getTime() - 3 * HOUR),
          endsAt: new Date(ENDS.getTime() - 20 * MIN),
        },
      });
      h.clock.now = new Date(ENDS.getTime() - 14 * MIN);
      const push = h.app.get(CoordinationPushService);
      let release: () => void = () => undefined;
      const spy = jest
        .spyOn(push, 'notify')
        .mockImplementation(() => new Promise<void>((r) => (release = r)));
      try {
        await timer.tick();
        // The tick returned while the push is still hung, and the due outing is closed.
        expect((await row(closing.outingId)).closedAt).not.toBeNull();
        for (let i = 0; i < 50 && spy.mock.calls.length === 0; i += 1)
          await new Promise((r) => setTimeout(r, 20));
        expect(spy).toHaveBeenCalledTimes(1);
      } finally {
        release();
        await timer.idle();
        spy.mockRestore();
      }
    });
  });
});
