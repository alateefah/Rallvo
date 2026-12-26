import { isFresh, observedAt, tapTiming } from './timing';

const MIN = 60_000;
const received = new Date('2026-12-25T12:00:00.000Z');

describe('tapTiming', () => {
  it('clamps negative and > 30 min', () => {
    expect(tapTiming(received, -5000)).toEqual({ tappedAt: received, late: false });
    const big = tapTiming(received, 90 * MIN);
    expect(big.tappedAt.getTime()).toBe(received.getTime() - 30 * MIN);
    expect(big.late).toBe(true);
  });
  it('marks late at exactly 2 min', () => {
    expect(tapTiming(received, 2 * MIN - 1).late).toBe(false);
    expect(tapTiming(received, 2 * MIN).late).toBe(true);
  });
});

describe('observedAt', () => {
  it('counts back from tappedAt', () => {
    expect(observedAt(received, 10)?.getTime()).toBe(received.getTime() - 10 * MIN);
    expect(observedAt(received, undefined)).toBeNull();
  });
});

describe('isFresh', () => {
  it('is fresh under 15 minutes', () => {
    expect(isFresh(new Date(received.getTime() - 14 * MIN), received)).toBe(true);
    expect(isFresh(new Date(received.getTime() - 15 * MIN), received)).toBe(false);
  });
});
