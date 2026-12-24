import { canSettleAsRefunded, canTransition, type PaymentState } from './payment-state-machine';

const ALL: PaymentState[] = [
  'pending',
  'paid',
  'failed',
  'expired',
  'partially_refunded',
  'refunded',
];

const ALLOWED: Array<[PaymentState, PaymentState]> = [
  ['pending', 'paid'],
  ['pending', 'failed'],
  ['pending', 'expired'],
  ['failed', 'paid'],
  ['expired', 'paid'],
  ['paid', 'partially_refunded'],
  ['paid', 'refunded'],
  ['partially_refunded', 'refunded'],
];

describe('canTransition', () => {
  it.each(ALLOWED)('allows %s -> %s', (from, to) => {
    expect(canTransition(from, to)).toBe(true);
  });

  it('rejects every pair that is not in the table', () => {
    for (const from of ALL) {
      for (const to of ALL) {
        const listed = ALLOWED.some(([f, t]) => f === from && t === to);
        expect([from, to, canTransition(from, to)]).toEqual([from, to, listed]);
      }
    }
  });

  it.each<[PaymentState, PaymentState]>([
    ['refunded', 'paid'],
    ['paid', 'expired'],
    ['paid', 'pending'],
    ['partially_refunded', 'paid'],
    ['pending', 'refunded'],
  ])('rejects %s -> %s (out of order)', (from, to) => {
    expect(canTransition(from, to)).toBe(false);
  });
});

describe('canSettleAsRefunded', () => {
  it('is pending/failed/expired -> paid -> refunded in one step, both rows being in the table', () => {
    for (const from of ALL) {
      expect([from, canSettleAsRefunded(from)]).toEqual([
        from,
        ['pending', 'failed', 'expired'].includes(from),
      ]);
    }
  });
});
