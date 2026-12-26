import { Logger } from '@nestjs/common';
import { CLOSURE_SWEEP_INTERVAL_MS, CLOSURE_SWEEP_STARTUP_DELAY_MS } from './closure.constants';
import { OutingClosureTimer } from './outing-closure.timer';

const NOW = new Date('2030-06-01T12:00:00Z');

function timerWith(enabled: boolean, findMany: jest.Mock = jest.fn().mockResolvedValue([])) {
  const prisma = {
    outing: { findMany },
    organizerFeedback: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
  };
  const timer = new OutingClosureTimer(
    { get: () => enabled } as never,
    prisma as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    () => NOW,
  );
  return { timer, findMany };
}

describe('OutingClosureTimer scheduling', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('starts no timers when disabled', () => {
    const { timer } = timerWith(false);
    timer.onModuleInit();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('warns once at boot when disabled, with no data, and stays quiet when enabled', () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    timerWith(true).timer.onModuleInit();
    expect(warn).not.toHaveBeenCalled();
    timerWith(false).timer.onModuleInit();
    const messages = warn.mock.calls.map(([m]) =>
      String(typeof m === 'string' ? m : JSON.stringify(m)),
    );
    expect(messages.join(' ')).toMatch(/will not close or be purged automatically/);
  });

  it('sweeps shortly after boot, then every minute, and stops on destroy', async () => {
    const { timer, findMany } = timerWith(true);
    timer.onModuleInit();
    await jest.advanceTimersByTimeAsync(CLOSURE_SWEEP_STARTUP_DELAY_MS);
    const afterFirst = findMany.mock.calls.length;
    expect(afterFirst).toBeGreaterThan(0);
    await jest.advanceTimersByTimeAsync(CLOSURE_SWEEP_INTERVAL_MS);
    expect(findMany.mock.calls.length).toBeGreaterThan(afterFirst);
    timer.onModuleDestroy();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('never throws, and an overlapping tick is skipped', async () => {
    let release: () => void = () => undefined;
    const findMany = jest
      .fn()
      .mockImplementationOnce(() => new Promise((r) => (release = () => r([]))))
      .mockResolvedValue([]);
    const { timer } = timerWith(true, findMany);
    const first = timer.tick();
    await timer.tick();
    expect(findMany).toHaveBeenCalledTimes(1);
    release();
    await expect(first).resolves.toBeUndefined();
    const failing = timerWith(true, jest.fn().mockRejectedValue(new Error('db down')));
    await expect(failing.timer.tick()).resolves.toBeUndefined();
  });
});
