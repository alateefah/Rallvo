export interface StripeConfig {
  secretKey?: string;
  webhookSecret?: string;
  priceGroupPass?: string;
  mode: 'test' | 'live' | 'none';
}
