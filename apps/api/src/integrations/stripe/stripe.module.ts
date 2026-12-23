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
          return new FakePaymentProvider();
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
