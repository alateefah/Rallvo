export interface CreateCheckoutInput {
  priceId: string;
  paymentId: string;
  outingId: string;
  appEnv: string;
  successUrl: string;
  cancelUrl: string;
  expiresAt: Date;
  idempotencyKey: string;
}
