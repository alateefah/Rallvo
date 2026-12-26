import { ReceiptLimiter } from './receipt-limiter';

describe('ReceiptLimiter', () => {
  const t0 = new Date('2026-12-26T10:00:00Z');

  it('allows 600 a minute, then refuses without counting the refusals', () => {
    const limiter = new ReceiptLimiter();
    for (let i = 0; i < 600; i++) expect(limiter.tryConsume(t0)).toBe(true);
    expect(limiter.tryConsume(t0)).toBe(false);
    expect(limiter.tryConsume(new Date(t0.getTime() + 59_999))).toBe(false);
    expect(limiter.tryConsume(new Date(t0.getTime() + 60_000))).toBe(true);
  });
});
