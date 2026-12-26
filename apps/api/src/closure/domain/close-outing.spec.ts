import { closureTime, isOutingOpen } from './close-outing';

const startsAt = new Date('2026-12-27T10:00:00Z');
const endsAt = new Date('2026-12-27T16:00:00Z');
const open = { status: 'scheduled', closedAt: null, endsAt };

describe('isOutingOpen', () => {
  it('is open before the end time', () => {
    expect(isOutingOpen(open, new Date(endsAt.getTime() - 1))).toBe(true);
  });
  it('is closed from the end time on', () => {
    expect(isOutingOpen(open, endsAt)).toBe(false);
    expect(isOutingOpen(open, new Date(endsAt.getTime() + 1))).toBe(false);
  });
  it('is closed once completed, even before the end time', () => {
    expect(isOutingOpen({ ...open, status: 'completed' }, startsAt)).toBe(false);
  });
  it('is closed once closedAt is set', () => {
    expect(isOutingOpen({ ...open, closedAt: startsAt }, startsAt)).toBe(false);
  });
});

describe('closureTime', () => {
  it('is endedAt for a manual end', () => {
    const endedAt = new Date('2026-12-27T12:00:00Z');
    expect(closureTime({ endedAt, endsAt })).toEqual(endedAt);
  });
  it('is endsAt for a time-based end', () => {
    expect(closureTime({ endedAt: null, endsAt })).toEqual(endsAt);
  });
});
