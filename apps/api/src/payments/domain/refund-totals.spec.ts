import { refundStatusFor, succeededRefundTotal } from './refund-totals';

describe('succeededRefundTotal', () => {
  it('counts only succeeded refunds', () => {
    expect(
      succeededRefundTotal([
        { status: 'succeeded', amountMinor: 500 },
        { status: 'pending', amountMinor: 400 },
        { status: 'failed', amountMinor: 300 },
        { status: 'canceled', amountMinor: 200 },
        { status: 'succeeded', amountMinor: 100 },
      ]),
    ).toBe(600);
  });

  it('is 0 for no refunds', () => {
    expect(succeededRefundTotal([])).toBe(0);
  });
});

describe('refundStatusFor', () => {
  it('maps the total against the amount charged', () => {
    expect(refundStatusFor(1499, 0)).toBeNull();
    expect(refundStatusFor(1499, 500)).toBe('partially_refunded');
    expect(refundStatusFor(1499, 1499)).toBe('refunded');
    expect(refundStatusFor(1499, 2000)).toBe('refunded');
  });

  it('measures a full refund against the tax-inclusive amount charged', () => {
    expect(refundStatusFor(1694, 1499)).toBe('partially_refunded');
    expect(refundStatusFor(1694, 1694)).toBe('refunded');
  });

  it('never calls anything refunded when the charged amount is unknown or zero', () => {
    expect(refundStatusFor(null, 500)).toBeNull();
    expect(refundStatusFor(0, 0)).toBeNull();
  });
});
