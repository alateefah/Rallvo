import { CanActivate, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FakePaymentProvider } from '../integrations/stripe/fake-payment.provider';
import { PAYMENT_PROVIDER, type PaymentProvider } from '../integrations/stripe/payment-provider';

/**
 * Makes the fake checkout routes answer 404, as if absent, unless this is a local run with the
 * fake payment provider. Boot already refuses PAYMENTS_PROVIDER=fake outside APP_ENV=local; this
 * is the second lock, checked on every request.
 */
@Injectable()
export class FakeCheckoutEnabledGuard implements CanActivate {
  constructor(
    private readonly config: ConfigService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  canActivate(): boolean {
    const enabled =
      this.config.get<string>('appEnv') === 'local' &&
      this.config.get<string>('paymentsProvider') === 'fake' &&
      this.provider instanceof FakePaymentProvider;
    if (!enabled) throw new NotFoundException();
    return true;
  }
}
