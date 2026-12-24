import { CONTACT_RETENTION_MONTHS } from '@rallvo/shared';
import { Logger } from '@nestjs/common';
import { CONTACT_CLEANUP_INTERVAL_MS, CONTACT_CLEANUP_STARTUP_DELAY_MS } from './contact.constants';
import { ContactCleanupTimer } from './contact-cleanup.timer';

const NOW = new Date('2030-06-01T12:00:00Z');

function timerWith(opts: { enabled: boolean; locked?: boolean; deleteExpired?: jest.Mock }) {
  const deleteExpired = opts.deleteExpired ?? jest.fn().mockResolvedValue(0);
  const tx = { $queryRaw: jest.fn().mockResolvedValue([{ locked: opts.locked ?? true }]) };
  const prisma = { $transaction: jest.fn((fn: (t: typeof tx) => Promise<void>) => fn(tx)) };
  const timer = new ContactCleanupTimer(
    { get: () => opts.enabled } as never,
    prisma as never,
    { deleteExpired } as never,
    () => NOW,
  );
  return { timer, deleteExpired, prisma, tx };
}

describe('ContactCleanupTimer', () => {
  const lines: string[] = [];
  const record = (m: unknown) => void lines.push(JSON.stringify(m));

  beforeEach(() => {
    jest.useFakeTimers();
    lines.length = 0;
    jest.spyOn(Logger.prototype, 'log').mockImplementation(record);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(record);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(record);
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('runs one sweep shortly after boot', async () => {
    const { timer, deleteExpired, tx } = timerWith({ enabled: true });
    timer.onModuleInit();
    await jest.advanceTimersByTimeAsync(CONTACT_CLEANUP_STARTUP_DELAY_MS - 1);
    expect(deleteExpired).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    expect(deleteExpired).toHaveBeenCalledTimes(1);
    expect(deleteExpired).toHaveBeenCalledWith(NOW, CONTACT_RETENTION_MONTHS, tx);
    timer.onModuleDestroy();
  });

  it('then runs hourly, and stops on destroy', async () => {
    const { timer, deleteExpired } = timerWith({ enabled: true });
    timer.onModuleInit();
    await jest.advanceTimersByTimeAsync(CONTACT_CLEANUP_STARTUP_DELAY_MS);
    expect(deleteExpired).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(CONTACT_CLEANUP_INTERVAL_MS);
    expect(deleteExpired).toHaveBeenCalledTimes(2);
    timer.onModuleDestroy();
    await jest.advanceTimersByTimeAsync(CONTACT_CLEANUP_INTERVAL_MS * 3);
    expect(deleteExpired).toHaveBeenCalledTimes(2);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('clears a pending startup timer on destroy', async () => {
    const { timer, deleteExpired } = timerWith({ enabled: true });
    timer.onModuleInit();
    timer.onModuleDestroy();
    expect(jest.getTimerCount()).toBe(0);
    await jest.advanceTimersByTimeAsync(CONTACT_CLEANUP_INTERVAL_MS * 2);
    expect(deleteExpired).not.toHaveBeenCalled();
  });

  it('does not start when the config says no', async () => {
    const { timer, deleteExpired } = timerWith({ enabled: false });
    timer.onModuleInit();
    await jest.advanceTimersByTimeAsync(CONTACT_CLEANUP_INTERVAL_MS * 2);
    expect(deleteExpired).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('never keeps the process alive (the startup timer is unref’d)', () => {
    const { timer } = timerWith({ enabled: true });
    const spyTimeout = jest.spyOn(global, 'setTimeout');
    timer.onModuleInit();
    const startup = spyTimeout.mock.results[0]?.value as { hasRef: () => boolean };
    expect(startup.hasRef()).toBe(false);
    timer.onModuleDestroy();
  });

  it('unrefs the hourly interval', async () => {
    const { timer } = timerWith({ enabled: true });
    const spyInterval = jest.spyOn(global, 'setInterval');
    timer.onModuleInit();
    const handle = spyInterval.mock.results[0]?.value as { hasRef: () => boolean };
    expect(handle.hasRef()).toBe(false);
    timer.onModuleDestroy();
  });

  it('gives the lock-holding transaction an explicit timeout and maxWait', async () => {
    const { timer, prisma } = timerWith({ enabled: true });
    await timer.tick();
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      timeout: 4 * 60_000,
      maxWait: 5_000,
    });
  });

  it('runs the delete on the lock-holding transaction client, not the main client', async () => {
    const { timer, deleteExpired, tx } = timerWith({ enabled: true });
    await timer.tick();
    expect(deleteExpired.mock.calls[0]?.[2]).toBe(tx);
  });

  it('skips the sweep when another instance holds the lock', async () => {
    const { timer, deleteExpired } = timerWith({ enabled: true, locked: false });
    await timer.tick();
    expect(deleteExpired).not.toHaveBeenCalled();
  });

  it('a failing sweep is logged by error name only and the next tick runs', async () => {
    const deleteExpired = jest
      .fn()
      .mockRejectedValueOnce(new TypeError('secret detail'))
      .mockResolvedValue(0);
    const { timer } = timerWith({ enabled: true, deleteExpired });
    await expect(timer.tick()).resolves.toBeUndefined();
    expect(lines).toContain(
      JSON.stringify({ event: 'contact_cleanup_failed', error: 'TypeError' }),
    );
    expect(lines.join('')).not.toContain('secret detail');
    await timer.tick();
    expect(deleteExpired).toHaveBeenCalledTimes(2);
  });

  it('an overlapping tick is skipped while one is running', async () => {
    let release!: () => void;
    const deleteExpired = jest
      .fn()
      .mockImplementation(() => new Promise<number>((r) => (release = () => r(0))));
    const { timer } = timerWith({ enabled: true, deleteExpired });
    const first = timer.tick();
    await timer.tick();
    expect(deleteExpired).toHaveBeenCalledTimes(1);
    release();
    await first;
  });

  it('logs carry counts only', async () => {
    const { timer } = timerWith({ enabled: true, deleteExpired: jest.fn().mockResolvedValue(2) });
    await timer.tick();
    expect(lines).toEqual([JSON.stringify({ event: 'contact_cleanup', deleted: 2 })]);
  });
});
