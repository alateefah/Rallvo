import { getStripeMode } from './stripe-mode';

describe('getStripeMode', () => {
  it('returns none when no key is set', () => {
    expect(getStripeMode(undefined)).toBe('none');
    expect(getStripeMode('')).toBe('none');
  });

  it('maps secret and restricted test keys to test', () => {
    expect(getStripeMode('sk_test_x')).toBe('test');
    expect(getStripeMode('rk_test_x')).toBe('test');
  });

  it('maps secret and restricted live keys to live', () => {
    expect(getStripeMode('sk_live_x')).toBe('live');
    expect(getStripeMode('rk_live_x')).toBe('live');
  });

  it('throws on an unknown prefix without echoing the key', () => {
    expect(() => getStripeMode('pk_test_secretvalue')).toThrow(/unknown Stripe key/);
    let message: string | undefined;
    try {
      getStripeMode('pk_test_secretvalue');
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toBeDefined();
    expect(message).not.toContain('secretvalue');
    expect(() => getStripeMode('garbage')).toThrow(/unknown Stripe key/);
  });
});
