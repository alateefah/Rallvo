import { formatAgo, formatAsked } from './relative-time';

const now = new Date('2026-12-25T12:00:00.000Z');
const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();

describe('formatAsked', () => {
  it('says just now under a minute, then minutes, then hours', () => {
    expect(formatAsked(ago(30_000), now)).toBe('asked just now');
    expect(formatAsked(ago(60_000), now)).toBe('asked 1 min ago');
    expect(formatAsked(ago(2 * 60_000 + 5000), now)).toBe('asked 2 min ago');
    expect(formatAsked(ago(59 * 60_000), now)).toBe('asked 59 min ago');
    expect(formatAsked(ago(60 * 60_000), now)).toBe('asked 1 h ago');
    expect(formatAsked(ago(5 * 3_600_000 + 60_000), now)).toBe('asked 5 h ago');
  });

  it('treats a time slightly in the future (clock skew) as just now', () => {
    expect(formatAsked(ago(-10_000), now)).toBe('asked just now');
  });
});

describe('formatAgo', () => {
  const now = new Date('2026-12-26T12:00:00Z');
  it('reads just now, minutes and hours', () => {
    expect(formatAgo('2026-12-26T11:59:30Z', now)).toBe('just now');
    expect(formatAgo('2026-12-26T11:58:00Z', now)).toBe('2 min ago');
    expect(formatAgo('2026-12-26T09:00:00Z', now)).toBe('3 h ago');
  });
  it('reads days from 24 hours', () => {
    expect(formatAgo('2026-12-25T13:00:00Z', now)).toBe('23 h ago');
    expect(formatAgo('2026-12-25T12:00:00Z', now)).toBe('1 day ago');
    expect(formatAgo('2026-12-24T11:00:00Z', now)).toBe('2 days ago');
    expect(formatAgo('2026-12-19T12:00:00Z', now)).toBe('7 days ago');
  });
});

describe('formatAsked at a day or more', () => {
  it('keeps counting hours', () => {
    expect(formatAsked(ago(30 * 3_600_000), now)).toBe('asked 30 h ago');
  });
});
