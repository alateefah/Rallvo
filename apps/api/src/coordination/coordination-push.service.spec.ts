import { Logger } from '@nestjs/common';
import { ORGANIZER_PARTICIPANT_ID } from '@rallvo/shared';
import { FakePushProvider } from '../integrations/push/fake-push.provider';
import { CoordinationPushService } from './coordination-push.service';

const sub = (id: string, memberId: string | null) => ({
  id,
  outingId: 'o1',
  memberId,
  endpoint: `https://push.example.test/${id}`,
  p256dh: 'p',
  auth: 'a',
});

const NOW = new Date('2030-01-01T00:00:00Z');

const OPEN = {
  status: 'scheduled',
  closedAt: null as Date | null,
  endsAt: new Date('2030-01-02T00:00:00Z'),
};

function build(
  subs: ReturnType<typeof sub>[],
  opts: { current?: boolean; outing?: Partial<typeof OPEN> | null } = {},
) {
  const provider = new FakePushProvider();
  const prisma = {
    outing: {
      findUnique: jest
        .fn()
        .mockResolvedValue(opts.outing === null ? null : { ...OPEN, ...opts.outing }),
    },
    pushSubscription: { findMany: jest.fn().mockResolvedValue(subs) },
    member: { findFirst: jest.fn().mockResolvedValue(opts.current === false ? null : { id: 'm' }) },
    urgentAlert: { findFirst: jest.fn().mockResolvedValue({ id: 'a1' }) },
    alertDelivery: {
      findMany: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const notifications = { handleGone: jest.fn().mockResolvedValue(true) };
  const service = new CoordinationPushService(
    prisma as never,
    notifications as never,
    provider,
    () => NOW,
  );
  return { provider, prisma, notifications, service };
}

const delivery = (
  id: string,
  memberId: string | null,
  subscription: ReturnType<typeof sub> | null,
) => ({
  id,
  memberId,
  subscription,
});

describe('CoordinationPushService', () => {
  const logged: unknown[] = [];
  beforeEach(() => {
    logged.length = 0;
    jest.spyOn(Logger.prototype, 'log').mockImplementation((m: unknown) => void logged.push(m));
  });
  afterEach(() => jest.restoreAllMocks());

  it('sends the exact payload with the right url per recipient type', async () => {
    const { provider, service } = build([sub('s1', null), sub('s2', 'm1')]);
    await service.notify('o1', 'question', [ORGANIZER_PARTICIPANT_ID, 'm1']);
    expect(provider.sent.map((s) => s.payload)).toEqual([
      '{"kind":"question","url":"/outings/o1"}',
      '{"kind":"question","url":"/g/o1"}',
    ]);
    expect(logged).toEqual([
      {
        event: 'coordination.push',
        outingId: 'o1',
        kind: 'question',
        sent: 2,
        gone: 0,
        failed: 0,
        skipped: 0,
      },
    ]);
  });

  it('sends the exact update payload: kind and url only', async () => {
    const { provider, service } = build([sub('s1', null), sub('s2', 'm1')]);
    await service.notify('o1', 'update', [ORGANIZER_PARTICIPANT_ID, 'm1']);
    expect(provider.sent.map((s) => s.payload)).toEqual([
      '{"kind":"update","url":"/outings/o1"}',
      '{"kind":"update","url":"/g/o1"}',
    ]);
    expect(logged).toEqual([
      expect.objectContaining({ event: 'coordination.push', kind: 'update', sent: 2 }),
    ]);
  });

  it('sends no update push to a member who left, and only queries the named recipients', async () => {
    const { provider, prisma, service } = build([sub('s1', 'm1')], { current: false });
    await service.notify('o1', 'update', ['m1']);
    expect(provider.sent).toEqual([]);
    expect(logged).toEqual([expect.objectContaining({ kind: 'update', sent: 0, skipped: 1 })]);
    expect(prisma.pushSubscription.findMany.mock.calls[0]?.[0].where).toEqual({
      outingId: 'o1',
      OR: [{ memberId: { in: ['m1'] } }],
    });
  });

  it.each([
    ['completed', { status: 'completed' }],
    ['closed', { closedAt: NOW }],
    ['past its end', { endsAt: NOW }],
    ['missing', null],
  ])('sends nothing for an outing that is %s', async (_name, outing) => {
    const { provider, service } = build([sub('s1', 'm1')], { outing });
    await service.notify('o1', 'question', ['m1']);
    expect(provider.sent).toHaveLength(0);
    expect(logged).toEqual([expect.objectContaining({ sent: 0, skipped: 1 })]);
  });

  it('dispatch never rejects (no unhandled rejection), even if the final log throws', async () => {
    const { service } = build([sub('s1', 'm1')]);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {
      throw new Error('logger down');
    });
    service.dispatch('o1', 'question', ['m1']);
    // idle() awaits the dispatched chain itself: it rejects if that chain can reject.
    await expect(service.idle()).resolves.toBeUndefined();
  });

  it('queries only the named recipients', async () => {
    const { prisma, service } = build([]);
    await service.notify('o1', 'reminder', ['m1']);
    expect(prisma.pushSubscription.findMany.mock.calls[0]?.[0].where).toEqual({
      outingId: 'o1',
      OR: [{ memberId: { in: ['m1'] } }],
    });
  });

  it('calls handleGone for gone and counts failures, never throwing', async () => {
    const { provider, notifications, service } = build([sub('s1', 'm1'), sub('s2', 'm2')]);
    provider.nextResult({ kind: 'gone' });
    provider.nextResult({ kind: 'failed', statusCode: 500 });
    await expect(service.notify('o1', 'reminder', ['m1', 'm2'])).resolves.toBeUndefined();
    expect(notifications.handleGone).toHaveBeenCalledTimes(1);
    expect(logged[0]).toMatchObject({ sent: 0, gone: 1, failed: 1 });
  });

  it('never throws when the lookup itself fails', async () => {
    const { prisma, service } = build([]);
    prisma.pushSubscription.findMany.mockRejectedValue(new Error('db'));
    await expect(service.notify('o1', 'question', ['m1'])).resolves.toBeUndefined();
    expect(logged[0]).toMatchObject({ failed: 1 });
  });

  it('skips a recipient who is no longer an approved member of the outing, for every kind', async () => {
    const { provider, prisma, service } = build([sub('s1', 'm1')], { current: false });
    await service.notify('o1', 'question', ['m1']);
    expect(provider.sent).toEqual([]);
    expect(prisma.member.findFirst.mock.calls[0]?.[0].where).toEqual({
      id: 'm1',
      outingId: 'o1',
      status: 'approved',
    });
    expect(logged[0]).toMatchObject({ sent: 0, skipped: 1 });
  });

  it('sends alert_closed with only kind, url and alertId, logged as alert.push', async () => {
    const { provider, service } = build([sub('s1', 'm1')]);
    await service.notify('o1', 'alert_closed', ['m1'], 'a1');
    expect(provider.sent.map((s) => s.payload)).toEqual([
      '{"kind":"alert_closed","url":"/g/o1","alertId":"a1"}',
    ]);
    expect(logged[0]).toMatchObject({ event: 'alert.push', kind: 'alert_closed', sent: 1 });
  });

  describe('dispatchAlert (alert)', () => {
    const alertPush = (ids: string[]) => ({
      kind: 'alert' as const,
      alertId: 'a1',
      deliveries: ids.map((id) => ({ id, subscriptionId: `s-${id}`, token: `tok-${id}` })),
    });

    it('sends kind, url, alertId, receipt per delivery row and settles each row', async () => {
      const { provider, prisma, service } = build([]);
      prisma.alertDelivery.findMany.mockResolvedValue([
        delivery('d1', null, sub('s1', null)),
        delivery('d2', 'm1', sub('s2', 'm1')),
      ]);
      service.dispatchAlert('o1', alertPush(['d1', 'd2']), ['organizer', 'm1']);
      await service.idle();
      expect(provider.sent.map((s) => s.payload)).toEqual([
        '{"kind":"alert","url":"/outings/o1","alertId":"a1","receipt":"tok-d1"}',
        '{"kind":"alert","url":"/g/o1","alertId":"a1","receipt":"tok-d2"}',
      ]);
      expect(prisma.alertDelivery.updateMany).toHaveBeenCalledWith({
        where: { id: 'd1', state: 'pending' },
        data: { state: 'sent', sentAt: NOW },
      });
      expect(logged[0]).toEqual({
        event: 'alert.push',
        outingId: 'o1',
        kind: 'alert',
        sent: 2,
        gone: 0,
        failed: 0,
        skipped: 0,
      });
    });

    it('marks failed and gone rows failed, and drops a gone subscription', async () => {
      const { provider, prisma, notifications, service } = build([]);
      prisma.alertDelivery.findMany.mockResolvedValue([
        delivery('d1', 'm1', sub('s1', 'm1')),
        delivery('d2', 'm2', sub('s2', 'm2')),
      ]);
      provider.nextResult({ kind: 'gone' });
      provider.nextResult({ kind: 'failed', statusCode: 500 });
      await service.dispatchAlert('o1', alertPush(['d1', 'd2']), ['m1', 'm2']);
      await service.idle();
      expect(notifications.handleGone).toHaveBeenCalledTimes(1);
      const states = prisma.alertDelivery.updateMany.mock.calls.map((c) => c[0].data.state);
      expect(states).toEqual(['failed', 'failed']);
      expect(logged[0]).toMatchObject({ sent: 0, gone: 1, failed: 1 });
    });

    it('skips a removed member and marks the row failed', async () => {
      const { provider, prisma, service } = build([], { current: false });
      prisma.alertDelivery.findMany.mockResolvedValue([delivery('d1', 'm1', sub('s1', 'm1'))]);
      service.dispatchAlert('o1', alertPush(['d1']), ['m1']);
      await service.idle();
      expect(provider.sent).toEqual([]);
      expect(prisma.alertDelivery.updateMany).toHaveBeenCalledWith({
        where: { id: 'd1', state: 'pending' },
        data: { state: 'failed' },
      });
      expect(logged[0]).toMatchObject({ sent: 0, skipped: 1 });
    });

    it('stops sending raise pushes once the alert is closed, so a late raise cannot replace the close', async () => {
      const { provider, prisma, service } = build([]);
      prisma.alertDelivery.findMany.mockResolvedValue([
        delivery('d1', null, sub('s1', null)),
        delivery('d2', 'm1', sub('s2', 'm1')),
        delivery('d3', 'm2', sub('s3', 'm2')),
      ]);
      // Open for the first send, closed by the time of the second.
      prisma.urgentAlert.findFirst.mockResolvedValueOnce({ id: 'a1' }).mockResolvedValue(null);
      service.dispatchAlert('o1', alertPush(['d1', 'd2', 'd3']), ['organizer', 'm1', 'm2']);
      await service.idle();
      expect(provider.sent.map((s) => s.payload)).toEqual([
        '{"kind":"alert","url":"/outings/o1","alertId":"a1","receipt":"tok-d1"}',
      ]);
      expect(prisma.urgentAlert.findFirst).toHaveBeenCalledWith({
        where: { id: 'a1', closedAt: null },
        select: { id: true },
      });
      const failed = prisma.alertDelivery.updateMany.mock.calls
        .filter((c) => c[0].data.state === 'failed')
        .map((c) => c[0].where.id);
      expect(failed).toEqual(['d2', 'd3']);
      expect(logged[0]).toMatchObject({ sent: 1, skipped: 2 });
    });

    it('sends concurrently, up to 10 in flight, without waiting for earlier sends', async () => {
      const { provider, prisma, service } = build([]);
      const ids = Array.from({ length: 12 }, (_, i) => `d${i + 1}`);
      prisma.alertDelivery.findMany.mockResolvedValue(
        ids.map((id) => delivery(id, 'm1', sub(`s-${id}`, 'm1'))),
      );
      let inFlight = 0;
      let peak = 0;
      const releases: (() => void)[] = [];
      jest.spyOn(provider, 'send').mockImplementation(async () => {
        inFlight += 1;
        peak = Math.max(peak, inFlight);
        await new Promise<void>((r) => releases.push(r));
        inFlight -= 1;
        return { kind: 'sent' };
      });
      service.dispatchAlert('o1', alertPush(ids), ['m1']);
      await new Promise((r) => setTimeout(r, 20));
      // All first-wave sends have started while none has finished.
      expect(releases).toHaveLength(10);
      expect(inFlight).toBe(10);
      while (releases.length > 0 || inFlight > 0) {
        releases.splice(0).forEach((r) => r());
        await new Promise((r) => setTimeout(r, 5));
      }
      await service.idle();
      expect(peak).toBe(10);
      expect(logged[0]).toMatchObject({ sent: 12 });
    });

    it('marks a row whose subscription is gone failed without sending', async () => {
      const { provider, prisma, service } = build([]);
      prisma.alertDelivery.findMany.mockResolvedValue([delivery('d1', 'm1', null)]);
      service.dispatchAlert('o1', alertPush(['d1']), ['m1']);
      await service.idle();
      expect(provider.sent).toEqual([]);
      expect(logged[0]).toMatchObject({ failed: 1 });
    });

    it('never rejects when the lookup fails', async () => {
      const { prisma, service } = build([]);
      prisma.alertDelivery.findMany.mockRejectedValue(new Error('db'));
      service.dispatchAlert('o1', alertPush(['d1']), ['m1']);
      await expect(service.idle()).resolves.toBeUndefined();
      expect(logged[0]).toMatchObject({ failed: 1 });
    });
  });
});
