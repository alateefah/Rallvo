import { securityHeaders } from './security-headers';

const keys = (indexable: boolean) =>
  Object.fromEntries(securityHeaders({ indexable }).map((h) => [h.key, h.value]));

describe('securityHeaders', () => {
  it('blocks framing and MIME sniffing everywhere', () => {
    for (const indexable of [true, false]) {
      expect(keys(indexable)).toMatchObject({
        'X-Frame-Options': 'DENY',
        'Content-Security-Policy': "frame-ancestors 'none'",
        'X-Content-Type-Options': 'nosniff',
      });
    }
  });

  it('adds noindex only when the site is not indexable', () => {
    expect(keys(false)['X-Robots-Tag']).toBe('noindex, nofollow');
    expect(keys(true)['X-Robots-Tag']).toBeUndefined();
  });
});
