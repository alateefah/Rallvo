import { Inject, Injectable, Logger } from '@nestjs/common';
import { CLOCK } from '../common/clock';
import {
  PAYMENT_PROVIDER,
  PaymentProviderError,
  type PaymentProvider,
} from '../integrations/stripe/payment-provider';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Closes Checkout Sessions that must not stay payable once an outing has its pass. A session whose
 * expiry fails stays `pending` with `checkoutClosedAt` null (a "pending expiry") and is retried by
 * the sweep until it closes. A payment that lands in the meantime is flagged `duplicate_payment`.
 */
@Injectable()
export class CompetingSessionsService {
  private readonly logger = new Logger(CompetingSessionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    @Inject(CLOCK) private readonly now: () => Date,
  ) {}

  /** After a grant: expire every other open session for the outing. */
  async expireOthers(outingId: string, exceptPaymentId: string): Promise<void> {
    const open = await this.prisma.payment.findMany({
      where: { outingId, status: 'pending', id: { not: exceptPaymentId } },
    });
    for (const payment of open) await this.expireOne(payment);
  }

  /** The sweep: retry the pending expiries of outings that already have their pass. */
  async retryPendingExpiries(): Promise<void> {
    const open = await this.prisma.payment.findMany({
      where: {
        status: 'pending',
        checkoutClosedAt: null,
        providerCheckoutSessionId: { not: null },
        outing: { entitlement: { isNot: null } },
      },
    });
    for (const payment of open) await this.expireOne(payment);
  }

  private async expireOne(payment: {
    id: string;
    providerCheckoutSessionId: string | null;
  }): Promise<void> {
    // Without a session id there is nothing to expire yet; the sweep recovers it by idempotency key.
    if (!payment.providerCheckoutSessionId) return;
    try {
      const result = await this.provider.expireCheckout(payment.providerCheckoutSessionId);
      // Paid in the meantime: leave it, its own webhook flags it as a duplicate.
      if (result !== 'expired') return;
      await this.prisma.payment.updateMany({
        where: { id: payment.id, status: 'pending' },
        data: { status: 'expired', checkoutClosedAt: this.now() },
      });
      this.logger.log(`competing.closed paymentId=${payment.id}`);
    } catch (error) {
      if (!(error instanceof PaymentProviderError)) throw error;
      this.logger.warn(
        `competing.expire_failed paymentId=${payment.id} status=${error.statusCode}`,
      );
    }
  }
}
