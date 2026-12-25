import Stripe from 'stripe';
import { STRIPE_API_VERSION } from './stripe.constants';

export const createStripeClient = (secretKey: string): Stripe =>
  // 20 s per attempt (Stripe's default is 80 s): with 2 retries a call ends well inside the
  // 5-minute grace after which a sessionless checkout attempt may be closed.
  new Stripe(secretKey, { apiVersion: STRIPE_API_VERSION, maxNetworkRetries: 2, timeout: 20_000 });
