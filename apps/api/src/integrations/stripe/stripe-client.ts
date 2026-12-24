import Stripe from 'stripe';
import { STRIPE_API_VERSION } from './stripe.constants';

export const createStripeClient = (secretKey: string): Stripe =>
  new Stripe(secretKey, { apiVersion: STRIPE_API_VERSION, maxNetworkRetries: 2 });
