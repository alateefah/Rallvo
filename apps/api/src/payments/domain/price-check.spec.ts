import { isExpectedPrice } from './price-check';

const good = {
  unitAmount: 1499,
  currency: 'cad',
  type: 'one_time' as const,
  active: true,
  livemode: false,
  taxBehavior: 'exclusive' as const,
};

describe('isExpectedPrice', () => {
  it('accepts exactly 1499 CAD one_time, active, in the right mode', () => {
    expect(isExpectedPrice(good, false)).toBe(true);
    expect(isExpectedPrice({ ...good, livemode: true }, true)).toBe(true);
    expect(isExpectedPrice({ ...good, currency: 'CAD' }, false)).toBe(true);
  });

  it.each([
    ['amount', { unitAmount: 1500 }],
    ['currency', { currency: 'usd' }],
    ['type', { type: 'recurring' as const }],
    ['active', { active: false }],
    ['livemode', { livemode: true }],
    ['tax behavior inclusive', { taxBehavior: 'inclusive' as const }],
    ['tax behavior unspecified', { taxBehavior: 'unspecified' as const }],
    ['tax behavior missing', { taxBehavior: null }],
  ])('rejects a wrong %s', (_name, override) => {
    expect(isExpectedPrice({ ...good, ...override }, false)).toBe(false);
  });
});
