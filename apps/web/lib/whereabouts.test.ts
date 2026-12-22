import { formatAge, formatAgo, isStale, minutesSince, STALE_AFTER_MINUTES } from './whereabouts';

const NOW = Date.UTC(2026, 11, 21, 15, 0, 0);
const minutesAgo = (m: number) => NOW - m * 60_000;

describe('whereabouts timing', () => {
  it('is stale from the threshold onwards, never before', () => {
    expect(STALE_AFTER_MINUTES).toBe(15);
    expect(isStale(minutesAgo(14), NOW)).toBe(false);
    expect(isStale(minutesAgo(14.99), NOW)).toBe(false);
    expect(isStale(minutesAgo(15), NOW)).toBe(true);
    expect(isStale(minutesAgo(40), NOW)).toBe(true);
  });

  it('never treats "no report" as stale (that is "unknown")', () => {
    expect(isStale(null, NOW)).toBe(false);
  });

  it('formats ages for people', () => {
    expect(formatAgo(minutesAgo(0), NOW)).toBe('just now');
    expect(formatAgo(minutesAgo(8), NOW)).toBe('8 min ago');
    expect(formatAgo(minutesAgo(60), NOW)).toBe('1 h ago');
    expect(formatAgo(minutesAgo(65), NOW)).toBe('1 h 5 min ago');
    expect(formatAge(minutesAgo(40), NOW)).toBe('40 min');
  });

  it('does not go negative if a clock is slightly ahead', () => {
    expect(minutesSince(NOW + 5_000, NOW)).toBe(0);
  });
});
