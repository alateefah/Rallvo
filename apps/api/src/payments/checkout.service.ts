import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Payment } from '@rallvo/database';
import { GROUP_PASS } from '@rallvo/shared';
import { CLOCK } from '../common/clock';
import type { CreateCheckoutInput } from '../integrations/stripe/dto/create-checkout.dto';
import {
  PAYMENT_PROVIDER,
  PaymentProviderError,
  type PaymentProvider,
} from '../integrations/stripe/payment-provider';
import { isPaid, underReview } from '../outings/domain/payment-flags';
import { OutingsService } from '../outings/outings.service';
import { PrismaService } from '../prisma/prisma.service';
import { CompetingSessionsService } from './competing-sessions.service';
import { checkoutReturnUrls } from './domain/checkout-return-urls';
import { isDefiniteFailure } from './domain/provider-failure';
import { CHECKOUT_MIN_TTL_MS, CHECKOUT_TTL_MS, checkoutExpiry } from './domain/checkout-expiry';
import { isExpectedPrice } from './domain/price-check';
import type { BegunCheckout } from './dto/begun-checkout.dto';
import type { CheckoutResponse } from './dto/checkout-response.dto';
import {
  alreadyPaid,
  checkoutInProgress,
  outingEnded,
  paymentsUnavailable,
  underReviewConflict,
} from './payment-exceptions';
import { lockOrganizer } from './organizer-lock';
import { isUniqueViolation } from './prisma-errors';
import { releaseOutingIfIdle } from './release-outing';
import { WebhookService } from './webhook.service';

const MINUTE_MS = 60_000;
/** A session is reused only while it has more than this left. */
const REUSE_MARGIN_MS = MINUTE_MS;
/** A pending Payment with no session id is recovered by the sweep only after this long. */
const SESSIONLESS_GRACE_MS = 5 * MINUTE_MS;

@Injectable()
export class CheckoutService {
  private readonly logger = new Logger(CheckoutService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly outings: OutingsService,
    private readonly webhook: WebhookService,
    private readonly competing: CompetingSessionsService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    @Inject(CLOCK) private readonly now: () => Date,
  ) {}

  /** `retried` is set on the one re-entry after reuse() settled a closed session. */
  async start(organizerId: string, outingId: string, retried = false): Promise<CheckoutResponse> {
    const now = this.now();
    await this.outings.getOwned(organizerId, outingId);
    await this.reconcileOuting(outingId, now);
    await this.assertPriceIsExpected();

    let begun: BegunCheckout;
    try {
      begun = await this.begin(organizerId, outingId, this.now());
    } catch (error) {
      // The pending-per-outing index is only a backstop behind the organizer lock. If it fires,
      // another request won: re-read, and answer from what it created.
      if (!isUniqueViolation(error)) throw error;
      begun = await this.begin(organizerId, outingId, this.now());
    }

    // The network calls run outside any transaction. An open session is reused by reading it back,
    // never by replaying createCheckout: a replay under the same idempotency key is refused if any
    // config read by inputFor changed since the first call, which would lock the outing for the
    // session's whole life.
    if (begun.reused) return this.reuse(begun.payment, organizerId, outingId, retried);

    let session;
    try {
      session = await this.provider.createCheckout(this.inputFor(begun.payment));
    } catch (error) {
      throw await this.createFailure(begun, error);
    }
    await this.prisma.payment.update({
      where: { id: begun.payment.id },
      data: {
        providerCheckoutSessionId: session.sessionId,
        checkoutExpiresAt: begun.payment.checkoutExpiresAt,
      },
    });
    this.logger.log(`checkout.created paymentId=${begun.payment.id} outingId=${outingId}`);
    return { url: session.url };
  }

  /**
   * The url of an open session. A session Stripe already closed is settled here, as the sweep would,
   * and checkout starts once more: an expired one gives way to a fresh session, a completed one ends
   * in "already paid" (or the review hold). Waiting for the sweep could take up to 24 hours.
   */
  private async reuse(
    payment: Payment,
    organizerId: string,
    outingId: string,
    retried: boolean,
  ): Promise<CheckoutResponse> {
    let details;
    try {
      // reusable() guarantees the session id is set.
      details = await this.provider.retrieveCheckout(payment.providerCheckoutSessionId as string);
    } catch (error) {
      if (error instanceof PaymentProviderError) {
        this.logger.warn(
          `checkout.retrieve_failed paymentId=${payment.id} status=${error.statusCode}`,
        );
        throw paymentsUnavailable();
      }
      throw error;
    }
    if (details.status === 'open' && details.url) return { url: details.url };
    if (retried || details.status === 'open') throw checkoutInProgress();
    try {
      if (details.status === 'expired') await this.close(payment, 'expired', this.now());
      else await this.webhook.settleSession(details);
    } catch (error) {
      if (error instanceof PaymentProviderError) {
        this.logger.warn(
          `checkout.settle_failed paymentId=${payment.id} status=${error.statusCode}`,
        );
        throw paymentsUnavailable();
      }
      throw error;
    }
    return this.start(organizerId, outingId, true);
  }

  async cancel(organizerId: string, outingId: string): Promise<void> {
    await this.outings.getOwned(organizerId, outingId);
    const open = await this.prisma.payment.findFirst({ where: { outingId, status: 'pending' } });
    if (!open) return;
    if (!open.providerCheckoutSessionId) {
      // A create may still be in flight for a fresh attempt: leave it, as the sweep does.
      const now = this.now();
      if (open.createdAt.getTime() > now.getTime() - SESSIONLESS_GRACE_MS) return;
      // An ambiguous first create left no session id, so the organizer never received a URL and
      // there is nothing to expire at Stripe. Close it like an expired attempt so the outing is
      // free again. If a session was in fact created and is later paid, its completed event still
      // settles by reference (an expired attempt accepts a late paid event; see WebhookService).
      await this.close(open, 'expired', now);
      this.logger.log(`checkout.canceled_sessionless paymentId=${open.id} outingId=${outingId}`);
      return;
    }

    let result;
    try {
      result = await this.provider.expireCheckout(open.providerCheckoutSessionId);
    } catch (error) {
      if (error instanceof PaymentProviderError) throw paymentsUnavailable();
      throw error;
    }
    // The payer may have just paid. Settle it now, as reuse does, so a missed webhook can't leave the
    // outing held for the link's whole life; an unpaid (delayed) completion stays for the webhook.
    if (result !== 'expired') return this.settleIfComplete(open);
    await this.close(open, 'expired', this.now());
    this.logger.log(`checkout.canceled paymentId=${open.id} outingId=${outingId}`);
  }

  /**
   * The sweep. Confirms every overdue session with Stripe (never assumes), recovers pending
   * Payments that never got a session id, and retries expiries of competing sessions.
   */
  async reconcile(now: Date, deadline?: Date): Promise<void> {
    if (!(await this.reconcilePayments({}, now, deadline))) return;
    if (this.pastDeadline(deadline)) return this.logDeadline();
    await this.competing.retryPendingExpiries();
  }

  /** The sweep's lock lasts until `deadline`; work past it would run unprotected. */
  private pastDeadline(deadline?: Date): boolean {
    return deadline !== undefined && this.now().getTime() >= deadline.getTime();
  }

  private logDeadline(): void {
    this.logger.warn('reconcile.deadline_reached');
  }

  private async reconcileOuting(outingId: string, now: Date): Promise<void> {
    try {
      await this.reconcilePayments({ outingId }, now);
    } catch (error) {
      // A Stripe outage must not fail the checkout request: the checks below still apply. Anything
      // else (a database error) is a real failure and propagates.
      if (!(error instanceof PaymentProviderError)) throw error;
      this.logger.warn(`reconcile.failed outingId=${outingId} ${error.name}`);
    }
  }

  /** Returns false when it stopped at the deadline; the next sweep continues from there. */
  private async reconcilePayments(
    scope: { outingId?: string },
    now: Date,
    deadline?: Date,
  ): Promise<boolean> {
    const due = await this.prisma.payment.findMany({
      where: {
        ...scope,
        status: 'pending',
        OR: [
          {
            providerCheckoutSessionId: null,
            createdAt: { lt: new Date(now.getTime() - SESSIONLESS_GRACE_MS) },
          },
          { providerCheckoutSessionId: { not: null }, checkoutExpiresAt: { lte: now } },
        ],
      },
    });
    for (const payment of due) {
      if (this.pastDeadline(deadline)) {
        this.logDeadline();
        return false;
      }
      try {
        if (payment.providerCheckoutSessionId) await this.confirmOverdue(payment, now);
        else await this.recoverSessionless(payment, now);
      } catch (error) {
        if (!(error instanceof PaymentProviderError)) throw error;
        this.logger.warn(
          `reconcile.provider_error paymentId=${payment.id} status=${error.statusCode}`,
        );
      }
    }
    return true;
  }

  private async confirmOverdue(payment: Payment, now: Date): Promise<void> {
    const details = await this.provider.retrieveCheckout(
      payment.providerCheckoutSessionId as string,
    );
    if (details.status === 'expired') await this.close(payment, 'expired', now);
    else if (details.status === 'complete') await this.webhook.settleSession(details);
    // open: Stripe has not closed it yet, so wait.
  }

  /** Same idempotency key: Stripe returns the session if it was created, and creates it otherwise. */
  private async recoverSessionless(payment: Payment, now: Date): Promise<void> {
    // Stripe replays even a stored 5xx for a repeated key for ~24h, so a replay cannot recover a
    // failed create. But any session made under this key expires at `checkoutExpiresAt`: once that
    // has passed none can still be paid, so close the attempt without asking Stripe. A late paid
    // event is still accepted (expired -> paid).
    if (
      payment.checkoutExpiresAt !== null &&
      payment.checkoutExpiresAt.getTime() <= now.getTime()
    ) {
      return this.close(payment, 'expired', now);
    }
    let session;
    try {
      session = await this.provider.createCheckout(this.inputFor(payment));
    } catch (error) {
      if (error instanceof PaymentProviderError) return this.failIfDefinite(payment, error, now);
      throw error;
    }
    await this.prisma.payment.update({
      where: { id: payment.id },
      data: { providerCheckoutSessionId: session.sessionId },
    });
    // No session may be left payable without a Payment row that tracks it.
    const result = await this.provider.expireCheckout(session.sessionId);
    if (result === 'expired') await this.close({ ...payment }, 'expired', now);
  }

  private async failIfDefinite(
    payment: Payment,
    error: PaymentProviderError,
    now: Date,
  ): Promise<void> {
    if (isDefiniteFailure(error)) return this.close(payment, 'failed', now);
    // Ambiguous (including an idempotency_error): stay pending for a while, then give up. Stripe
    // replays a stored error for the same key, so retrying for the link's full life (up to 24 hours)
    // would only hold the outing. The organizer never got a URL for this attempt, and a late payment
    // on a session made under it still settles by reference (expired -> paid).
    if (now.getTime() - payment.createdAt.getTime() >= CHECKOUT_MIN_TTL_MS) {
      this.logger.warn(`reconcile.sessionless_closed paymentId=${payment.id}`);
      return this.close(payment, 'expired', now);
    }
    this.logger.warn(
      `reconcile.create_ambiguous paymentId=${payment.id} type=${error.stripeType ?? 'none'}`,
    );
  }

  /** Ends a pending attempt and, in the same transaction, releases the outing if nothing else holds it. */
  private async close(
    payment: Pick<Payment, 'id' | 'outingId'>,
    status: 'expired' | 'failed',
    now: Date,
  ): Promise<void> {
    const { organizerId } = await this.prisma.outing.findUniqueOrThrow({
      where: { id: payment.outingId },
      select: { organizerId: true },
    });
    await this.prisma.$transaction(async (tx) => {
      await lockOrganizer(tx, organizerId);
      const { count } = await tx.payment.updateMany({
        where: { id: payment.id, status: 'pending' },
        data: { status, checkoutClosedAt: now },
      });
      if (count > 0) await releaseOutingIfIdle(tx, payment.outingId);
    });
  }

  private async assertPriceIsExpected(): Promise<void> {
    const priceId = this.config.get<string>('stripe.priceGroupPass');
    if (!priceId) throw paymentsUnavailable();
    try {
      const price = await this.provider.getPrice(priceId);
      if (!isExpectedPrice(price, this.livemode())) {
        this.logger.error('checkout.price_unexpected');
        throw paymentsUnavailable();
      }
    } catch (error) {
      if (error instanceof PaymentProviderError) throw paymentsUnavailable();
      throw error;
    }
  }

  private livemode(): boolean {
    return this.config.getOrThrow<string>('appEnv') === 'production';
  }

  /**
   * Transaction 1. The organizer lock is the one the outing PATCH takes, so edits and checkout
   * start cannot interleave. Everything is decided from a read taken under it.
   */
  private begin(organizerId: string, outingId: string, now: Date): Promise<BegunCheckout> {
    return this.prisma.$transaction(async (tx) => {
      await lockOrganizer(tx, organizerId);
      const outing = await tx.outing.findFirst({
        where: { id: outingId, organizerId, status: { not: 'canceled' } },
        include: { payments: true, entitlement: true },
      });
      if (!outing) throw new NotFoundException();

      // An entitled outing is paid, even if one of its payments is flagged. A paid payment with no
      // entitlement is "under review" while flagged; only a clean one means already paid.
      if (outing.entitlement) throw alreadyPaid();
      if (underReview(outing.payments)) throw underReviewConflict();
      if (isPaid(outing.payments)) throw alreadyPaid();
      // An outing can be paid until it ends, even after its start. Checked before an open session
      // is reused, so an ended outing never hands out its old link.
      if (outing.endsAt.getTime() <= now.getTime()) throw outingEnded();
      const pending = outing.payments.find((p) => p.status === 'pending');
      if (pending) return this.reusable(pending, now);
      if (outing.status !== 'draft') throw checkoutInProgress();

      const payment = await tx.payment.create({
        data: {
          outingId,
          purchaserId: organizerId,
          productCode: GROUP_PASS.code,
          livemode: this.livemode(),
          sandbox: !this.livemode(),
          amountMinor: GROUP_PASS.amountMinor,
          currency: GROUP_PASS.currency,
          checkoutExpiresAt: checkoutExpiry(now, outing.endsAt),
          scheduleStartsAt: outing.startsAt,
          scheduleEndsAt: outing.endsAt,
          createdAt: now,
        },
      });
      const { count } = await tx.outing.updateMany({
        where: { id: outingId, status: 'draft' },
        data: { status: 'payment_pending' },
      });
      if (count === 0) throw checkoutInProgress();
      return { payment, reused: false };
    });
  }

  private async settleIfComplete(payment: Payment): Promise<void> {
    try {
      const details = await this.provider.retrieveCheckout(
        payment.providerCheckoutSessionId as string,
      );
      if (details.status === 'complete') await this.webhook.settleSession(details);
    } catch (error) {
      // Cancel still answers 204; the webhook or the sweep settles it later.
      if (!(error instanceof PaymentProviderError)) throw error;
      this.logger.warn(`checkout.settle_failed paymentId=${payment.id} status=${error.statusCode}`);
    }
  }

  /** An open attempt: reuse it while it is live, otherwise tell the caller to wait. */
  private reusable(pending: Payment, now: Date): BegunCheckout {
    const live =
      pending.providerCheckoutSessionId !== null &&
      pending.checkoutClosedAt === null &&
      pending.checkoutExpiresAt !== null &&
      pending.checkoutExpiresAt.getTime() > now.getTime() + REUSE_MARGIN_MS;
    if (!live) throw checkoutInProgress();
    return { payment: pending, reused: true };
  }

  /** What to throw when createCheckout fails. Closes the attempt only when Stripe definitely refused it. */
  private async createFailure(begun: BegunCheckout, error: unknown): Promise<unknown> {
    if (!(error instanceof PaymentProviderError)) return error;
    // A definite 4xx means no session exists, so the attempt is over. An ambiguous error (timeout,
    // 5xx) may have created one: the Payment stays pending and the sweep settles it by key.
    if (!begun.reused && isDefiniteFailure(error)) {
      await this.close(begun.payment, 'failed', this.now());
    }
    this.logger.warn(
      `checkout.create_failed paymentId=${begun.payment.id} status=${error.statusCode}`,
    );
    return paymentsUnavailable();
  }

  private inputFor(payment: Payment): CreateCheckoutInput {
    const web = this.config.getOrThrow<string>('webUrl');
    return {
      priceId: this.config.getOrThrow<string>('stripe.priceGroupPass'),
      paymentId: payment.id,
      outingId: payment.outingId,
      appEnv: this.config.getOrThrow<string>('appEnv'),
      ...checkoutReturnUrls(web, payment.outingId),
      expiresAt:
        payment.checkoutExpiresAt ?? new Date(payment.createdAt.getTime() + CHECKOUT_TTL_MS),
      idempotencyKey: `checkout:${payment.id}`,
      // Read here for both the first call and the sweep's replay of a sessionless attempt.
      automaticTax: this.config.get<boolean>('stripe.automaticTax') === true,
    };
  }
}
