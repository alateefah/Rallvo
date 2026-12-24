export interface CreateCheckoutInput {
  priceId: string;
  paymentId: string;
  outingId: string;
  appEnv: string;
  successUrl: string;
  cancelUrl: string;
  expiresAt: Date;
  idempotencyKey: string;
  /** Sends `automatic_tax: { enabled: true }` when true; the key is omitted when false. */
  automaticTax: boolean;
}
