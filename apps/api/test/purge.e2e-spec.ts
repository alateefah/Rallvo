import { Logger } from '@nestjs/common';
import { PrismaClient } from '@rallvo/database';
import { randomUUID } from 'node:crypto';
import { dueForPurge } from '../src/closure/domain/select-due';
import { reportState } from '../src/closure/domain/report-state';
import { PURGE_TABLES, emptyCounts } from '../src/closure/domain/purge-plan';
import { PurgeService } from '../src/closure/purge.service';
import {
  buildApp,
  coordinationHelpers,
  HOUR,
  T0,
  type Harness,
} from './support/coordination-harness';

const ENDS = new Date(T0.getTime() + 54 * HOUR);
const CLOSED = ENDS;
const DUE = new Date(CLOSED.getTime() + 24 * HOUR);

describe('Purge (integration)', () => {
  const prisma = new PrismaClient();
  let h: Harness;
  let t: ReturnType<typeof coordinationHelpers>;
  let purge: PurgeService;

  const row = (id: string) => prisma.outing.findUniqueOrThrow({ where: { id } });
  const closed = (id: string) =>
    prisma.outing.update({ where: { id }, data: { status: 'completed', closedAt: CLOSED } });

  /** One outing with a row in every table the purge deletes, plus a payment and a refund. */
  const seed = async () => {
    const s = await t.setup(true);
    const { outingId } = s;
    const outing = await row(outingId);
    await prisma.outing.update({
      where: { id: outingId },
      data: { destination: 'Riverside park', venueContact: 'Front desk' },
    });
    const a = await t.addMember(outingId);
    const b = await t.addMember(outingId);
    const child = await t.addChild(outingId, 'Ada');
    const report = await t.addReport(outingId, child.id, { memberId: a.member.id, place: 'Pool' });
    const question = await t.addQuestion(outingId, child.id);
    await prisma.questionReply.create({
      data: {
        questionId: question.id,
        memberId: a.member.id,
        kind: 'with_me',
        tappedAt: T0,
        receivedAt: T0,
        late: false,
      },
    });
    await prisma.questionReminder.create({
      data: { questionId: question.id, sentByMemberId: null, sentAt: T0, recipientCount: 1 },
    });
    const alert = await prisma.urgentAlert.create({
      data: {
        outingId,
        childId: child.id,
        raisedByMemberId: a.member.id,
        note: 'blue coat',
        tappedAt: T0,
        receivedAt: T0,
        late: false,
      },
    });
    await prisma.alertResponse.create({
      data: {
        alertId: alert.id,
        memberId: b.member.id,
        kind: 'checking',
        tappedAt: T0,
        receivedAt: T0,
        late: false,
      },
    });
    await prisma.alertRecipient.create({ data: { alertId: alert.id, memberId: b.member.id } });
    const orgSub = await t.subscribe(outingId, null);
    await t.subscribe(outingId, a.member.id);
    await prisma.alertDelivery.create({
      data: {
        alertId: alert.id,
        memberId: null,
        subscriptionId: orgSub.id,
        receiptHash: randomUUID(),
      },
    });
    const update = await prisma.groupUpdate.create({
      data: {
        outingId,
        postedByMemberId: a.member.id,
        text: 'Meet at the gate',
        tappedAt: T0,
        receivedAt: T0,
        late: false,
      },
    });
    await prisma.updateReply.create({
      data: {
        updateId: update.id,
        memberId: b.member.id,
        kind: 'on_my_way',
        note: 'Five minutes',
        tappedAt: T0,
        receivedAt: T0,
        late: false,
      },
    });
    await prisma.clientTap.create({ data: { outingId, clientRef: randomUUID() } });
    const payment = await prisma.payment.create({
      data: {
        productCode: 'GROUP_PASS_7D',
        livemode: false,
        amountMinor: 500,
        currency: 'USD',
        outingId,
        purchaserId: outing.organizerId,
        scheduleStartsAt: outing.startsAt,
        scheduleEndsAt: outing.endsAt,
      },
    });
    await prisma.refund.create({
      data: {
        paymentId: payment.id,
        providerRefundId: randomUUID(),
        amountMinor: 100,
        status: 'ok',
      },
    });
    await prisma.organizerFeedback.create({
      data: {
        organizerId: outing.organizerId,
        rating: 'went_well',
        comment: 'fine',
        outingEndedOn: ENDS,
        outingRef: outingId,
      },
    });
    void report;
    return { ...s, outing };
  };

  const remaining = async (outingId: string) => ({
    alertDelivery: await prisma.alertDelivery.count({ where: { alert: { outingId } } }),
    alertRecipient: await prisma.alertRecipient.count({ where: { alert: { outingId } } }),
    alertResponse: await prisma.alertResponse.count({ where: { alert: { outingId } } }),
    urgentAlert: await prisma.urgentAlert.count({ where: { outingId } }),
    questionReminder: await prisma.questionReminder.count({ where: { question: { outingId } } }),
    questionReply: await prisma.questionReply.count({ where: { question: { outingId } } }),
    whereaboutsQuestion: await prisma.whereaboutsQuestion.count({ where: { outingId } }),
    childReport: await prisma.childReport.count({ where: { outingId } }),
    updateReply: await prisma.updateReply.count({ where: { update: { outingId } } }),
    groupUpdate: await prisma.groupUpdate.count({ where: { outingId } }),
    clientTap: await prisma.clientTap.count({ where: { outingId } }),
    pushSubscription: await prisma.pushSubscription.count({ where: { outingId } }),
    guestSession: await prisma.guestSession.count({ where: { member: { outingId } } }),
    child: await prisma.child.count({ where: { outingId } }),
    member: await prisma.member.count({ where: { outingId } }),
    invitation: await prisma.invitation.count({ where: { outingId } }),
  });

  beforeAll(async () => {
    h = await buildApp({});
    t = coordinationHelpers(h, prisma);
    purge = h.app.get(PurgeService);
  });
  afterAll(async () => {
    await h.close();
    await prisma.$disconnect();
  });
  afterEach(() => jest.restoreAllMocks());

  it('seeds every table, so the checks below are meaningful', async () => {
    const s = await seed();
    const counts = await remaining(s.outingId);
    for (const table of PURGE_TABLES)
      expect({ table, n: counts[table] > 0 }).toEqual({ table, n: true });
  });

  it('deletes all group data, keeps billing, neutralises the outing and clears outingRef', async () => {
    const s = await seed();
    await closed(s.outingId);
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    expect(await purge.purgeOuting(s.outingId, DUE, { early: false })).toBe('purged');
    const counts = await remaining(s.outingId);
    expect(counts).toEqual(emptyCounts());
    const o = await row(s.outingId);
    expect(o.purgedAt).toEqual(DUE);
    expect(o.reportDeletedEarly).toBe(false);
    expect(o.name).toBe('Outing on 3 Jun');
    expect(o.destination).toBeNull();
    expect(o.venueContact).toBeNull();
    expect(await prisma.payment.count({ where: { outingId: s.outingId } })).toBe(1);
    expect(await prisma.refund.count({ where: { payment: { outingId: s.outingId } } })).toBe(1);
    expect(await prisma.entitlement.count({ where: { outingId: s.outingId } })).toBe(1);
    const fb = await prisma.organizerFeedback.findFirstOrThrow({
      where: { organizerId: o.organizerId },
    });
    expect(fb.outingRef).toBeNull();
    expect(fb.rating).toBe('went_well');
    const entry = log.mock.calls
      .map((c) => c[0] as Record<string, unknown>)
      .find((e) => e.event === 'outing.purged');
    expect(entry).toEqual({
      event: 'outing.purged',
      outingId: s.outingId,
      counts: expect.any(Object),
      early: false,
    });
    expect(JSON.stringify(entry)).not.toMatch(/Ada|Park day|Riverside|blue coat|Pool/);
  });

  it('a second run is a no-op that leaves purgedAt unchanged', async () => {
    const s = await seed();
    await closed(s.outingId);
    await purge.purgeOuting(s.outingId, DUE, { early: false });
    const before = await row(s.outingId);
    const later = new Date(DUE.getTime() + HOUR);
    expect(await purge.purgeOuting(s.outingId, later, { early: false })).toBe('already');
    expect(await row(s.outingId)).toEqual(before);
  });

  it('does nothing for an outing that has not closed, even early', async () => {
    const s = await seed();
    expect(await purge.purgeOuting(s.outingId, DUE, { early: false })).toBe('not_due');
    expect(await purge.purgeOuting(s.outingId, DUE, { early: true })).toBe('not_due');
    expect((await row(s.outingId)).purgedAt).toBeNull();
    expect((await remaining(s.outingId)).member).toBeGreaterThan(0);
  });

  it('does nothing before the 24 hour window is over unless early', async () => {
    const s = await seed();
    await closed(s.outingId);
    const justBefore = new Date(DUE.getTime() - 1);
    expect(await purge.purgeOuting(s.outingId, justBefore, { early: false })).toBe('not_due');
    expect((await remaining(s.outingId)).member).toBeGreaterThan(0);
  });

  it('early purges inside the window and records reportDeletedEarly', async () => {
    const s = await seed();
    await closed(s.outingId);
    const soon = new Date(CLOSED.getTime() + HOUR);
    expect(await purge.purgeOuting(s.outingId, soon, { early: true })).toBe('purged');
    const o = await row(s.outingId);
    expect(o.purgedAt).toEqual(soon);
    expect(o.reportDeletedEarly).toBe(true);
    expect(await remaining(s.outingId)).toEqual(emptyCounts());
  });

  it('a leftover row found by verification leaves purgedAt null, logs the error, and the next run retries', async () => {
    const s = await seed();
    await closed(s.outingId);
    const err = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const spy = jest
      .spyOn(purge as never as { countRemaining: () => Promise<unknown> }, 'countRemaining')
      .mockResolvedValueOnce({ ...emptyCounts(), member: 2 });
    expect(await purge.purgeOuting(s.outingId, DUE, { early: false })).toBe('incomplete');
    expect((await row(s.outingId)).purgedAt).toBeNull();
    expect(err).toHaveBeenCalledWith({
      event: 'outing.purge_incomplete',
      outingId: s.outingId,
      counts: { ...emptyCounts(), member: 2 },
    });
    spy.mockRestore();
    // The next tick selects it again (purgedAt null) and finishes.
    expect(
      await purge.purgeOuting(s.outingId, new Date(DUE.getTime() + 60_000), { early: false }),
    ).toBe('purged');
    expect((await row(s.outingId)).purgedAt).not.toBeNull();
  });

  it('an early purge that ends incomplete keeps the early intent, reads as deleted, and the next tick finishes it inside the window', async () => {
    const s = await seed();
    await closed(s.outingId);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const soon = new Date(CLOSED.getTime() + HOUR);
    jest
      .spyOn(purge as never as { countRemaining: () => Promise<unknown> }, 'countRemaining')
      .mockResolvedValueOnce({ ...emptyCounts(), member: 1 });
    expect(await purge.purgeOuting(s.outingId, soon, { early: true })).toBe('incomplete');
    const o = await row(s.outingId);
    expect(o.purgedAt).toBeNull();
    expect(o.reportDeletedEarly).toBe(true);
    expect(reportState({ ...o, hasEntitlement: true }, soon)).toBe('deleted');
    // Selected by the sweep although the 24 hour window is not over.
    const due = await prisma.outing.findMany({ ...dueForPurge(soon), select: { id: true } });
    expect(due.map((r) => r.id)).toContain(s.outingId);
    // The sweep passes early: false; the saved intent keeps it early.
    const later = new Date(soon.getTime() + 60_000);
    expect(await purge.purgeOuting(s.outingId, later, { early: false })).toBe('purged');
    const done = await row(s.outingId);
    expect(done.purgedAt).toEqual(later);
    expect(done.reportDeletedEarly).toBe(true);
  });

  it('leaves a second outing untouched, including push subscriptions and feedback outingRef', async () => {
    const first = await seed();
    const second = await seed();
    await closed(first.outingId);
    const before = await remaining(second.outingId);
    expect(await purge.purgeOuting(first.outingId, DUE, { early: false })).toBe('purged');
    expect(await remaining(second.outingId)).toEqual(before);
    expect(before.pushSubscription).toBeGreaterThan(0);
    const other = await row(second.outingId);
    expect(other.name).toBe('Park day');
    expect(other.destination).toBe('Riverside park');
    expect(other.purgedAt).toBeNull();
    const fb = await prisma.organizerFeedback.findMany({ where: { outingRef: second.outingId } });
    expect(fb).toHaveLength(1);
  });
});
