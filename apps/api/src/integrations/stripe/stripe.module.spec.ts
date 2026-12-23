import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { FakePaymentProvider } from './fake-payment.provider';
import { PAYMENT_PROVIDER } from './payment-provider';
import { InvalidSignatureError, PaymentProviderError } from './payment-provider.errors';
import { StripePaymentProvider } from './stripe-payment.provider';
import { StripeModule } from './stripe.module';

const providerFor = async (config: object) => {
  const moduleRef = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({ ignoreEnvFile: true, isGlobal: true, load: [() => config] }),
      StripeModule,
    ],
  }).compile();
  return moduleRef.get(PAYMENT_PROVIDER);
};

describe('StripeModule', () => {
  it('picks the fake provider', async () => {
    expect(await providerFor({ paymentsProvider: 'fake' })).toBeInstanceOf(FakePaymentProvider);
  });

  it('picks the stripe provider', async () => {
    const provider = await providerFor({
      paymentsProvider: 'stripe',
      stripe: { secretKey: 'sk_test_x', webhookSecret: 'whsec_x', mode: 'test' },
    });
    expect(provider).toBeInstanceOf(StripePaymentProvider);
  });

  it('boots without Stripe keys, and then fails on first use with PaymentProviderError', async () => {
    const provider = await providerFor({ paymentsProvider: 'stripe', stripe: { mode: 'none' } });
    expect(provider).toBeInstanceOf(StripePaymentProvider);
    await expect(provider.getPrice('price_x')).rejects.toBeInstanceOf(PaymentProviderError);
    await expect(provider.verifyWebhook(Buffer.from('{}'), 't=1,v1=x')).rejects.toBeInstanceOf(
      InvalidSignatureError,
    );
  });
});
