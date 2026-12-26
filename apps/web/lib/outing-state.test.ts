import { makeOuting } from '@/testing/outing';
import { canEndOutingNow } from './outing-state';

const active = makeOuting({ status: 'active', isPaid: true, hasEntitlement: true });

describe('canEndOutingNow', () => {
  it('is true for a paid outing under way', () => {
    expect(canEndOutingNow(active)).toBe(true);
  });

  it.each([
    ['scheduled', { status: 'scheduled' as const }],
    ['completed', { status: 'completed' as const }],
    ['expired', { status: 'expired' as const }],
    ['refunded (not paid)', { isPaid: false }],
    ['held for review', { underReview: true }],
    ['no pass', { hasEntitlement: false }],
    ['closed', { closedAt: '2027-01-10T12:00:00.000Z' }],
  ])('is false when %s', (_name, over) => {
    expect(canEndOutingNow({ ...active, ...over })).toBe(false);
  });
});
