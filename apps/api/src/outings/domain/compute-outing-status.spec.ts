import { computeOutingStatus } from './compute-outing-status';

const startsAt = new Date('2027-02-01T15:00:00Z');
const endsAt = new Date('2027-02-01T17:00:00Z');
const scheduled = { status: 'scheduled' as const, startsAt, endsAt };

describe('computeOutingStatus', () => {
  it('is scheduled just before startsAt', () => {
    expect(computeOutingStatus(scheduled, new Date(startsAt.getTime() - 1))).toBe('scheduled');
  });
  it('is active at startsAt', () => {
    expect(computeOutingStatus(scheduled, startsAt)).toBe('active');
  });
  it('is active just before endsAt', () => {
    expect(computeOutingStatus(scheduled, new Date(endsAt.getTime() - 1))).toBe('active');
  });
  it('is expired at endsAt', () => {
    expect(computeOutingStatus(scheduled, endsAt)).toBe('expired');
  });
  it.each(['draft', 'payment_pending', 'canceled', 'completed'] as const)(
    'passes %s through unchanged, even past the dates',
    (status) => {
      const later = new Date(endsAt.getTime() + 1000);
      expect(computeOutingStatus({ status, startsAt, endsAt }, later)).toBe(status);
      expect(computeOutingStatus({ status, startsAt, endsAt }, startsAt)).toBe(status);
    },
  );
});
