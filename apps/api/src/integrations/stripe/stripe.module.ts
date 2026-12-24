import { randomBytes } from 'node:crypto';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { StripeConfig } from './dto/stripe-config.dto';
import { FakePaymentProvider } from './fake-payment.provider';
import { PAYMENT_PROVIDER, type PaymentProvider } from './payment-provider';
import { createStripeClient } from './stripe-client';
import { StripePaymentProvider } from './stripe-payment.provider';

@Module({
  providers: [
    {
      provide: PAYMENT_PROVIDER,
      inject: [ConfigService],
      useFactory: (config: ConfigService): PaymentProvider => {
        if (config.getOrThrow<'stripe' | 'fake'>('paymentsProvider') === 'fake') {
          // Local runs: "pay" on the API's own fake checkout page, reached through the web app so
          // the browser's Origin matches FRONTEND_URL (see apps/web/next.config.ts).
          const web = config.getOrThrow<string>('webUrl');
          return new FakePaymentProvider({
            checkoutUrl: (sessionId) => `${web}/test-only/fake-checkout/${sessionId}`,
            sessionPrefix: `cs_test_fake_${randomBytes(4).toString('hex')}_`,
          });
        }
        const stripe = config.getOrThrow<StripeConfig>('stripe');
        // Missing keys must not stop the API booting (the organizer flag may be off, as in
        // production). env.validation requires them when it is on; otherwise calls fail on use.
        return new StripePaymentProvider(
          stripe.secretKey ? createStripeClient(stripe.secretKey) : null,
          stripe.webhookSecret || null,
        );
      },
    },
  ],
  exports: [PAYMENT_PROVIDER],
})
export class StripeModule {}
