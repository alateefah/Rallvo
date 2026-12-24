import { NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { FakePaymentProvider } from '../integrations/stripe/fake-payment.provider';
import type { PaymentProvider } from '../integrations/stripe/payment-provider';
import { FakeCheckoutEnabledGuard } from './fake-checkout.guard';

const guard = (appEnv: string, provider: string, impl: PaymentProvider) =>
  new FakeCheckoutEnabledGuard(
    { get: (key: string) => ({ appEnv, paymentsProvider: provider })[key] } as ConfigService,
    impl,
  );

describe('FakeCheckoutEnabledGuard', () => {
  const fake = new FakePaymentProvider();

  it('allows only a local run with the fake provider', () => {
    expect(guard('local', 'fake', fake).canActivate()).toBe(true);
  });

  it.each([
    ['staging', 'fake'],
    ['production', 'fake'],
    ['local', 'stripe'],
  ])('answers 404 for APP_ENV=%s PAYMENTS_PROVIDER=%s', (appEnv, provider) => {
    expect(() => guard(appEnv, provider, fake).canActivate()).toThrow(NotFoundException);
  });

  it('answers 404 when the provider in use is not the fake, whatever the config says', () => {
    expect(() => guard('local', 'fake', {} as PaymentProvider).canActivate()).toThrow(
      NotFoundException,
    );
  });
});
