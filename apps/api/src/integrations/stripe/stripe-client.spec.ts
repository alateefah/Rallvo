import Stripe from 'stripe';
import { createStripeClient } from './stripe-client';
import { STRIPE_API_VERSION } from './stripe.constants';

jest.mock('stripe', () => ({ __esModule: true, default: jest.fn() }));

describe('createStripeClient', () => {
  it('builds the client with the pinned apiVersion and a 20-second timeout', () => {
    createStripeClient('sk_test_x');
    expect(Stripe).toHaveBeenCalledWith('sk_test_x', {
      apiVersion: STRIPE_API_VERSION,
      maxNetworkRetries: 2,
      timeout: 20_000,
    });
  });
});
