import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Payment } from '@rallvo/database';
import { formatCad } from '@rallvo/shared';
import { randomUUID } from 'node:crypto';
import { FakePaymentProvider } from '../integrations/stripe/fake-payment.provider';
import { PAYMENT_PROVIDER, type PaymentProvider } from '../integrations/stripe/payment-provider';
import { PrismaService } from '../prisma/prisma.service';
import { checkoutReturnUrls } from './domain/checkout-return-urls';
import type { FakeCheckoutOutcome } from './dto/fake-checkout-request.dto';
import { fakeCheckoutPage } from './fake-checkout.page';
import { WebhookService } from './webhook.service';

/** Local-only stand-in for paying on Stripe. Reached only through FakeCheckoutController. */
@Injectable()
export class FakeCheckoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly webhook: WebhookService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  async page(organizerId: string, sessionId: string): Promise<string> {
    const payment = await this.ownPayment(organizerId, sessionId);
    return fakeCheckoutPage(sessionId, formatCad(payment.amountMinor));
  }

  /** Returns where to send the browser next. Never writes payment state directly. */
  async complete(
    organizerId: string,
    sessionId: string,
    outcome: FakeCheckoutOutcome,
  ): Promise<string> {
    const payment = await this.ownPayment(organizerId, sessionId);
    const { successUrl, cancelUrl } = checkoutReturnUrls(
      this.config.getOrThrow<string>('webUrl'),
      payment.outingId,
    );
    // Cancelling sends nothing: the cancelled page asks the API to close the checkout, as it does
    // after leaving the real Stripe page.
    if (outcome === 'cancel') return cancelUrl;

    const fake = this.fake();
    const paid = outcome === 'paid';
    const session = {
      id: sessionId,
      status: 'complete' as const,
      payment_status: paid ? ('paid' as const) : ('unpaid' as const),
      client_reference_id: payment.id,
      metadata: { appEnv: this.config.getOrThrow<string>('appEnv'), paymentId: payment.id },
      payment_intent: `pi_fake_${randomUUID()}`,
      amount_subtotal: payment.amountMinor,
      amount_total: payment.amountMinor,
      currency: payment.currency.toLowerCase(),
      livemode: false,
    };
    // A fresh event id every time: the counter in `event()` restarts with the API, and a repeat
    // would be dropped as a duplicate.
    const signed = fake.event(
      paid ? 'checkout.session.completed' : 'checkout.session.async_payment_failed',
      session,
      { id: `evt_fake_${randomUUID()}` },
    );
    // The same path a real webhook takes: verify the signature, then process.
    await this.webhook.handle(await fake.verifyWebhook(signed.rawBody, signed.signature));
    return successUrl;
  }

  /** The Payment of this session, only if `organizerId` bought it. Anyone else gets a 404. */
  private async ownPayment(organizerId: string, sessionId: string): Promise<Payment> {
    const payment = await this.prisma.payment.findFirst({
      where: { providerCheckoutSessionId: sessionId, purchaserId: organizerId },
    });
    if (!payment) throw new NotFoundException();
    return payment;
  }

  private fake(): FakePaymentProvider {
    if (!(this.provider instanceof FakePaymentProvider)) throw new NotFoundException();
    return this.provider;
  }
}
