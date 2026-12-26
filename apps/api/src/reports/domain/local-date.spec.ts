import { localDate } from './local-date';

describe('localDate', () => {
  it('uses the date in the outing time zone', () => {
    const at = new Date('2026-12-27T23:30:00Z');
    expect(localDate(at, 'UTC').toISOString()).toBe('2026-12-27T00:00:00.000Z');
    expect(localDate(at, 'Asia/Tokyo').toISOString()).toBe('2026-12-28T00:00:00.000Z');
    expect(localDate(at, 'America/Toronto').toISOString()).toBe('2026-12-27T00:00:00.000Z');
  });
});
