import { formatAsked } from './relative-time';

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
