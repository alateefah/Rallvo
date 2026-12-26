import { toOutingResponse, type OutingRecord } from './to-outing-response';

const NOW = new Date('2030-06-01T12:00:00Z');
const base = (over: Partial<OutingRecord> = {}): OutingRecord => ({
  id: 'o1',
  name: 'Day',
  timeZone: 'UTC',
  destination: null,
  venueContact: null,
  endedAt: null,
  closedAt: null,
  purgedAt: null,
  status: 'scheduled',
  startsAt: new Date('2030-06-02T12:00:00Z'),
  endsAt: new Date('2030-06-02T18:00:00Z'),
  payments: [],
  ...over,
});
const payment = (over: object = {}) => ({
  id: 'p1',
  status: 'pending' as const,
  createdAt: NOW,
  checkoutExpiresAt: new Date(NOW.getTime() + 60_000),
  reviewReason: null,
  reviewResolvedAt: null,
  ...over,
});

describe('toOutingResponse', () => {
  it('derives status and serialises dates as ISO strings', () => {
    const res = toOutingResponse(base({ startsAt: new Date('2030-06-01T11:00:00Z') }), NOW);
    expect(res.status).toBe('active');
    expect(res.startsAt).toBe('2030-06-01T11:00:00.000Z');
  });

  it('an open checkout is a pending payment that has not expired', () => {
    expect(toOutingResponse(base({ payments: [payment()] }), NOW).hasOpenCheckout).toBe(true);
    const expired = payment({ checkoutExpiresAt: new Date(NOW.getTime() - 1) });
    expect(toOutingResponse(base({ payments: [expired] }), NOW).hasOpenCheckout).toBe(false);
  });

  it('isPaid covers paid and partially refunded, not refunded or failed', () => {
    const paid = (status: string) =>
      toOutingResponse(base({ payments: [payment({ status })] }), NOW).isPaid;
    expect(paid('paid')).toBe(true);
    expect(paid('partially_refunded')).toBe(true);
    expect(paid('refunded')).toBe(false);
    expect(paid('failed')).toBe(false);
  });

  it('hasEntitlement follows the entitlement row, not the payment status', () => {
    const refunded = payment({ status: 'refunded' });
    const res = toOutingResponse(base({ payments: [refunded], entitlement: { id: 'e1' } }), NOW);
    expect(res.hasEntitlement).toBe(true);
    expect(res.isPaid).toBe(false);
    expect(toOutingResponse(base({ payments: [refunded] }), NOW).hasEntitlement).toBe(false);
  });

  it('underReview is an unresolved review reason only', () => {
    const flag = (over: object) =>
      toOutingResponse(base({ payments: [payment(over)] }), NOW).underReview;
    expect(flag({ reviewReason: 'x' })).toBe(true);
    expect(flag({ reviewReason: 'x', reviewResolvedAt: NOW })).toBe(false);
    expect(flag({})).toBe(false);
  });

  it('reports no closure fields while the outing is open', () => {
    const res = toOutingResponse(base({ entitlement: { id: 'e1' } }), NOW);
    expect(res).toMatchObject({
      endedAt: null,
      closedAt: null,
      reportState: 'pending',
      reportAvailableUntil: null,
      reportDeletedAt: null,
    });
  });

  it('an early end sets endedAt, closedAt, the report window and an available report', () => {
    const endedAt = new Date('2030-06-01T11:00:00Z');
    const res = toOutingResponse(
      base({ status: 'completed', entitlement: { id: 'e1' }, endedAt, closedAt: endedAt }),
      NOW,
    );
    expect(res).toMatchObject({
      status: 'completed',
      endedAt: '2030-06-01T11:00:00.000Z',
      closedAt: '2030-06-01T11:00:00.000Z',
      reportState: 'available',
      reportAvailableUntil: '2030-06-02T11:00:00.000Z',
    });
  });

  it('a purged outing is deleted and carries reportDeletedAt', () => {
    const closedAt = new Date('2030-05-30T10:00:00Z');
    const purgedAt = new Date('2030-05-31T10:05:00Z');
    const res = toOutingResponse(
      base({ status: 'scheduled', entitlement: { id: 'e1' }, closedAt, purgedAt }),
      NOW,
    );
    expect(res.reportState).toBe('deleted');
    expect(res.reportDeletedAt).toBe('2030-05-31T10:05:00.000Z');
  });

  it('an unpaid outing has no report', () =>
    expect(toOutingResponse(base(), NOW).reportState).toBe('none'));
});
