import { RECONCILE_INTERVAL_MS, ReconcileTimer, SWEEP_DEADLINE_MARGIN_MS } from './reconcile.timer';

const NOW = new Date('2030-06-01T12:00:00Z');

function timerWith(opts: { enabled: boolean; locked?: boolean; reconcile?: jest.Mock }) {
  const reconcile = opts.reconcile ?? jest.fn().mockResolvedValue(undefined);
  const tx = { $queryRaw: jest.fn().mockResolvedValue([{ locked: opts.locked ?? true }]) };
  const prisma = { $transaction: jest.fn((fn: (t: typeof tx) => Promise<void>) => fn(tx)) };
  const timer = new ReconcileTimer(
    { get: () => opts.enabled } as never,
    prisma as never,
    { reconcile } as never,
    () => NOW,
  );
  return { timer, reconcile, prisma };
}

describe('ReconcileTimer', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('runs reconcile(now) every 5 minutes when enabled, and stops on destroy', async () => {
    const { timer, reconcile } = timerWith({ enabled: true });
    timer.onModuleInit();
    await jest.advanceTimersByTimeAsync(RECONCILE_INTERVAL_MS - 1);
    expect(reconcile).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    expect(reconcile).toHaveBeenCalledWith(NOW, expect.any(Date));
    await jest.advanceTimersByTimeAsync(RECONCILE_INTERVAL_MS);
    expect(reconcile).toHaveBeenCalledTimes(2);
    timer.onModuleDestroy();
    await jest.advanceTimersByTimeAsync(RECONCILE_INTERVAL_MS * 3);
    expect(reconcile).toHaveBeenCalledTimes(2);
  });

  it('does not start when the config says no', async () => {
    const { timer, reconcile } = timerWith({ enabled: false });
    timer.onModuleInit();
    await jest.advanceTimersByTimeAsync(RECONCILE_INTERVAL_MS * 2);
    expect(reconcile).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('never keeps the process alive (the interval is unref’d)', () => {
    const { timer } = timerWith({ enabled: true });
    const unref = jest.spyOn(global, 'setInterval');
    timer.onModuleInit();
    const handle = unref.mock.results[0]?.value as { hasRef: () => boolean };
    expect(handle.hasRef()).toBe(false);
    timer.onModuleDestroy();
  });

  it('skips the sweep when another instance holds the lock', async () => {
    const { timer, reconcile } = timerWith({ enabled: true, locked: false });
    await timer.tick();
    expect(reconcile).not.toHaveBeenCalled();
  });

  it('a failing sweep is swallowed so the next tick still runs', async () => {
    const reconcile = jest
      .fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue(undefined);
    const { timer } = timerWith({ enabled: true, reconcile });
    await expect(timer.tick()).resolves.toBeUndefined();
    await timer.tick();
    expect(reconcile).toHaveBeenCalledTimes(2);
  });

  it('passes a deadline of start + 4 min - 30 s, so work stops while the lock is held', async () => {
    const { timer, reconcile } = timerWith({ enabled: true });
    await timer.tick();
    const deadline = reconcile.mock.calls[0][1] as Date;
    expect(deadline.getTime()).toBe(NOW.getTime() + 4 * 60_000 - SWEEP_DEADLINE_MARGIN_MS);
  });
});
