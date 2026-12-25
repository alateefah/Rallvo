import { CHECKOUT_MIN_TTL_MS, CHECKOUT_TTL_MS, checkoutExpiry } from './checkout-expiry';

const MIN = 60_000;
const HOUR = 60 * MIN;
const now = new Date('2026-12-25T12:00:00.000Z');
const plus = (ms: number) => new Date(now.getTime() + ms);

describe('checkoutExpiry', () => {
  it('is 24 hours less 5 minutes when the outing ends later than that', () => {
    expect(CHECKOUT_TTL_MS).toBe(24 * HOUR - 5 * MIN);
    expect(checkoutExpiry(now, plus(3 * 24 * HOUR))).toEqual(plus(24 * HOUR - 5 * MIN));
  });

  it('is the outing end when the end comes first', () => {
    expect(checkoutExpiry(now, plus(5 * HOUR))).toEqual(plus(5 * HOUR));
  });

  it("never goes below Stripe's 30 minutes (31 with the latency margin)", () => {
    expect(CHECKOUT_MIN_TTL_MS).toBe(31 * MIN);
    expect(checkoutExpiry(now, plus(10 * MIN))).toEqual(plus(31 * MIN));
  });
});
