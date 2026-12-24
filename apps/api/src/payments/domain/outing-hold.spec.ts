import { shouldReleaseOuting } from './outing-hold';

const none = { status: 'expired' as const, reviewReason: null, reviewResolvedAt: null };

describe('shouldReleaseOuting', () => {
  const held = { status: 'payment_pending', hasEntitlement: false };

  it('releases a held outing with nothing else keeping it held', () => {
    expect(shouldReleaseOuting(held, [none])).toBe(true);
    expect(shouldReleaseOuting(held, [])).toBe(true);
  });

  it('never touches an outing that is not payment_pending', () => {
    expect(shouldReleaseOuting({ ...held, status: 'draft' }, [none])).toBe(false);
    expect(shouldReleaseOuting({ ...held, status: 'scheduled' }, [none])).toBe(false);
    expect(shouldReleaseOuting({ ...held, status: 'canceled' }, [none])).toBe(false);
  });

  it('keeps an entitled outing', () => {
    expect(shouldReleaseOuting({ ...held, hasEntitlement: true }, [none])).toBe(false);
  });

  it('keeps an outing with another open attempt', () => {
    expect(shouldReleaseOuting(held, [none, { ...none, status: 'pending' }])).toBe(false);
  });

  it('keeps an outing with an unresolved review, and releases once resolved', () => {
    const flagged = { status: 'paid' as const, reviewReason: 'schedule_changed' };
    expect(shouldReleaseOuting(held, [{ ...flagged, reviewResolvedAt: null }])).toBe(false);
    expect(shouldReleaseOuting(held, [{ ...flagged, reviewResolvedAt: new Date() }])).toBe(true);
  });
});
