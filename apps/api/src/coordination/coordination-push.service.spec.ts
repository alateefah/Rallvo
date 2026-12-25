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

function build(subs: ReturnType<typeof sub>[]) {
  const provider = new FakePushProvider();
  const prisma = { pushSubscription: { findMany: jest.fn().mockResolvedValue(subs) } };
  const notifications = { handleGone: jest.fn().mockResolvedValue(true) };
  const service = new CoordinationPushService(prisma as never, notifications as never, provider);
  return { provider, prisma, notifications, service };
}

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
      { event: 'coordination.push', outingId: 'o1', kind: 'question', sent: 2, gone: 0, failed: 0 },
    ]);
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
});
