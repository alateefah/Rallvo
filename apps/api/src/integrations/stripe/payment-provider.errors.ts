/** The webhook signature was missing or did not verify. Carries no payload data. */
export class InvalidSignatureError extends Error {
  constructor() {
    super('Invalid webhook signature');
    this.name = 'InvalidSignatureError';
  }
}

/**
 * A Stripe call failed. The message is fixed and never copies Stripe's own message, which can
 * echo request data. Only the error type, code and HTTP status are kept.
 */
export class PaymentProviderError extends Error {
  constructor(
    readonly operation: string,
    readonly stripeType: string | null,
    readonly stripeCode: string | null,
    readonly statusCode: number | null,
  ) {
    super(`Payment provider call failed: ${operation}`);
    this.name = 'PaymentProviderError';
  }
}
