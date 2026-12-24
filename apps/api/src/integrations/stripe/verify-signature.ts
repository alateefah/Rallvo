import Stripe from 'stripe';
import { InvalidSignatureError } from './payment-provider.errors';

/**
 * Synchronous signature check: local HMAC only, no network call and no API key needed.
 * Throws InvalidSignatureError on any failure.
 */
export function verifySignature(rawBody: Buffer, signature: string, secret: string): Stripe.Event {
  if (!signature || !secret) throw new InvalidSignatureError();
  try {
    return Stripe.webhooks.constructEvent(rawBody, signature, secret);
  } catch {
    // Never rethrow the SDK error: its message can include the payload.
    throw new InvalidSignatureError();
  }
}
