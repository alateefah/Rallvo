export type StripeMode = 'test' | 'live' | 'none';

/**
 * Derives the Stripe mode from the key prefix. Never includes the key in the error.
 */
export function getStripeMode(key: string | undefined): StripeMode {
  if (key === undefined || key === '') return 'none';
  if (key.startsWith('sk_test_') || key.startsWith('rk_test_')) return 'test';
  if (key.startsWith('sk_live_') || key.startsWith('rk_live_')) return 'live';
  throw new Error('unknown Stripe key prefix (expected sk_test_, rk_test_, sk_live_ or rk_live_)');
}
