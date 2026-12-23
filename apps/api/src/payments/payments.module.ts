import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { EntitlementsModule } from '../entitlements/entitlements.module';
import { StripeModule } from '../integrations/stripe/stripe.module';
import { OutingsModule } from '../outings/outings.module';
import { CheckoutService } from './checkout.service';
import { CompetingSessionsService } from './competing-sessions.service';
import { FakeCheckoutController } from './fake-checkout.controller';
import { FakeCheckoutEnabledGuard } from './fake-checkout.guard';
import { FakeCheckoutService } from './fake-checkout.service';
import { PaymentsController } from './payments.controller';
import { ReconcileTimer } from './reconcile.timer';
import { StripeWebhookController } from './stripe-webhook.controller';
import { WebhookService } from './webhook.service';

@Module({
  imports: [AuthModule, OutingsModule, StripeModule, EntitlementsModule],
  // The fake checkout routes are always declared but answer 404 unless local + fake provider.
  controllers: [PaymentsController, StripeWebhookController, FakeCheckoutController],
  providers: [
    CheckoutService,
    WebhookService,
    CompetingSessionsService,
    ReconcileTimer,
    FakeCheckoutService,
    FakeCheckoutEnabledGuard,
  ],
  exports: [CheckoutService],
})
export class PaymentsModule {}
