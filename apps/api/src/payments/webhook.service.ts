import { Inject, Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Payment } from '@rallvo/database';
import { CLOCK } from '../common/clock';
import { EntitlementsService } from '../entitlements/entitlements.service';
import type { CheckoutSessionDetails } from '../integrations/stripe/dto/checkout-session.dto';
import type {
  ChargeRefunded,
  DisputeClosed,
  DisputeCreated,
  ProviderEvent,
  RefundUpdated,
} from '../integrations/stripe/dto/provider-event.dto';
import { PAYMENT_PROVIDER, type PaymentProvider } from '../integrations/stripe/payment-provider';
import { PrismaService } from '../prisma/prisma.service';
import { CompetingSessionsService } from './competing-sessions.service';
import { classifyEvent } from './domain/classify-event';
import { isClosedDispute, shouldFlagDispute, toDisputeStatus } from './domain/dispute-status';
import { fulfillmentProblem } from './domain/fulfillment-checks';
import { canSettleAsRefunded, canTransition } from './domain/payment-state-machine';
import { nextRefundStatus, refundStatusFor, succeededRefundTotal } from './domain/refund-totals';
import type { ApplyResult } from './dto/apply-result.dto';
import type { EventRef, PaidInput, Settled, Tx, Work } from './dto/webhook-work.dto';
import type { ResolvedPayment } from './dto/resolved-event.dto';
import { lockOrganizer } from './organizer-lock';
import { isSerializationFailure, isUniqueViolation } from './prisma-errors';
import { releaseOutingIfIdle } from './release-outing';

const MAX_ATTEMPTS = 3;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

@Injectable()
export class WebhookService {
  private readonly logger = new Logger(WebhookService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly entitlements: EntitlementsService,
    private readonly competing: CompetingSessionsService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    @Inject(CLOCK) private readonly now: () => Date,
  ) {}

  /**
   * Handles one verified event. Network calls (resolving the Payment, the capture time) happen
   * first; the database work is one Serializable transaction. A thrown error becomes a 500, so
   * Stripe retries.
   */
  async handle(event: ProviderEvent): Promise<void> {
    const ref = { id: event.id, type: event.type };
    if (event.data.kind === 'other') {
      await this.record(ref, 'ignored_unhandled');
      return this.logOutcome(ref, 'ignored_unhandled');
    }
    if (await this.alreadyProcessed(event.id)) return this.logOutcome(ref, 'duplicate');

    const resolved = await this.resolve(event.data);
    const verdict = classifyEvent(event, resolved, this.appEnv());
    if (verdict === 'ignored_foreign') {
      await this.record(ref, 'ignored_foreign');
      return this.logOutcome(ref, 'ignored_foreign');
    }
    if (verdict === 'unmatched') {
      // Should be ours but cannot be matched yet: unrecorded, so Stripe retries it.
      this.logger.error(`webhook.unmatched eventId=${event.id} type=${event.type}`);
      throw new InternalServerErrorException();
    }

    const payment = resolved.payment as Payment;
    const paid = await this.paidInput(event.data);
    const settled = await this.settle(
      ref,
      await this.organizerOf(payment),
      (tx) => this.apply(tx, ref, event, payment.id, paid),
      paid ? (tx) => this.recordDuplicate(tx, ref, payment.id, paid) : null,
    );
    await this.afterCommit(ref, settled);
  }

  /**
   * Settles a session the sweep found complete, as if `checkout.session.completed` had arrived.
   * There is no event id, so nothing is recorded in ProcessedWebhookEvent.
   */
  async settleSession(details: CheckoutSessionDetails): Promise<void> {
    const resolved = await this.resolve({ kind: 'checkout_completed', ...details });
    if (classifyEvent(details, resolved, this.appEnv()) !== 'ours') {
      this.logger.warn('reconcile.session_not_ours');
      return;
    }
    const payment = resolved.payment as Payment;
    const paid = await this.paidInput({ kind: 'checkout_completed', ...details });
    if (!paid) return;
    const settled = await this.settle(
      null,
      await this.organizerOf(payment),
      (tx) => this.settlePaid(tx, payment.id, paid),
      (tx) => this.recordDuplicate(tx, null, payment.id, paid),
    );
    await this.afterCommit(null, settled);
  }

  /** The outing's organizer never changes, so it can be read outside the transaction that locks it. */
  private async organizerOf(payment: Payment): Promise<string> {
    const { organizerId } = await this.prisma.outing.findUniqueOrThrow({
      where: { id: payment.outingId },
      select: { organizerId: true },
    });
    return organizerId;
  }

  // --- before the transaction (network allowed) ---------------------------------------------

  private appEnv(): string {
    return this.config.getOrThrow<string>('appEnv');
  }

  private async alreadyProcessed(eventId: string): Promise<boolean> {
    const row = await this.prisma.processedWebhookEvent.findUnique({
      where: { providerEventId: eventId },
    });
    return row !== null;
  }

  private byId(id: string | null): Promise<Payment | null> {
    return id === null ? Promise.resolve(null) : this.prisma.payment.findUnique({ where: { id } });
  }

  private async resolve(data: ProviderEvent['data']): Promise<ResolvedPayment> {
    switch (data.kind) {
      case 'checkout_completed':
      case 'async_payment_succeeded':
      case 'async_payment_failed':
        return {
          payment: await this.byId(data.clientReferenceId ?? data.paymentId),
          appEnv: data.appEnv,
        };
      case 'checkout_expired':
        return { payment: await this.byId(data.clientReferenceId), appEnv: data.appEnv };
      case 'refund_updated':
      case 'charge_refunded':
      case 'dispute_created':
      case 'dispute_closed':
        return this.resolveByIntent(data);
      default:
        return { payment: null, appEnv: null };
    }
  }

  /** Refunds, charges and disputes are attributed through the PaymentIntent. */
  private async resolveByIntent(
    data: RefundUpdated | ChargeRefunded | DisputeCreated | DisputeClosed,
  ): Promise<ResolvedPayment> {
    let appEnv = data.appEnv;
    let payment: Payment | null = data.paymentIntentId
      ? await this.prisma.payment.findUnique({
          where: { providerPaymentIntentId: data.paymentIntentId },
        })
      : null;
    if (!payment && data.paymentIntentId) {
      // The event beat `checkout.session.completed`: ask Stripe which session this intent belongs to.
      const found = await this.provider.findSessionByPaymentIntent(data.paymentIntentId);
      if (found) {
        payment = await this.byId(found.clientReferenceId);
        appEnv ??= found.appEnv;
      }
    }
    if (!payment) payment = await this.byId(data.paymentId);
    return { payment, appEnv };
  }

  private async paidInput(data: ProviderEvent['data']): Promise<PaidInput | null> {
    const isPaidKind =
      (data.kind === 'checkout_completed' || data.kind === 'async_payment_succeeded') &&
      data.paymentStatus === 'paid';
    if (!isPaidKind) return null;
    const capturedAt = data.paymentIntentId
      ? await this.provider.getChargeCapturedAt(data.paymentIntentId)
      : null;
    return { details: data, capturedAt };
  }

  // --- the transaction ----------------------------------------------------------------------

  /**
   * Runs `work` as one Serializable transaction. Constraint errors are caught here, outside it,
   * because PostgreSQL has already rolled the transaction back by then.
   */
  private async settle(
    ref: EventRef | null,
    organizerId: string,
    work: Work,
    onRace: Work | null,
  ): Promise<Settled> {
    // Every payment write that can touch the outing takes the organizer lock first, the same one
    // outing PATCH and checkout start take. Under Serializable the snapshot is taken at the first
    // statement, so correctness does not rest on "a read after the lock": a write that raced it
    // fails with a serialization failure and the whole transaction is retried (see `attempt`).
    const locked =
      (inner: Work): Work =>
      async (tx) => {
        await lockOrganizer(tx, organizerId);
        return inner(tx);
      };
    try {
      return await this.attempt(locked(work));
    } catch (error) {
      if (ref && isUniqueViolation(error, 'providerEventId')) return 'duplicate';
      if (onRace && isUniqueViolation(error, 'outingId')) {
        // Another payment won the outing. Audit this event and flag this payment, in a new transaction.
        try {
          return await this.attempt(locked(onRace));
        } catch (again) {
          if (ref && isUniqueViolation(again, 'providerEventId')) return 'duplicate';
          throw again;
        }
      }
      throw error;
    }
  }

  private async attempt(work: Work): Promise<ApplyResult> {
    for (let n = 1; ; n++) {
      try {
        return await this.prisma.$transaction(work, { isolationLevel: 'Serializable' });
      } catch (error) {
        const retryable =
          isSerializationFailure(error) || isUniqueViolation(error, 'providerRefundId');
        if (!retryable || n >= MAX_ATTEMPTS) throw error;
        await sleep(10 + Math.floor(Math.random() * 40) * n);
      }
    }
  }

  private async apply(
    tx: Tx,
    ref: EventRef,
    event: ProviderEvent,
    paymentId: string,
    paid: PaidInput | null,
  ): Promise<ApplyResult> {
    await tx.processedWebhookEvent.create({
      data: { providerEventId: ref.id, type: ref.type, outcome: 'applied' },
    });
    const result = await this.applyData(tx, event.data, paymentId, paid);
    if (result.outcome !== 'applied') {
      await tx.processedWebhookEvent.update({
        where: { providerEventId: ref.id },
        data: { outcome: result.outcome },
      });
    }
    return result;
  }

  private async applyData(
    tx: Tx,
    data: ProviderEvent['data'],
    paymentId: string,
    paid: PaidInput | null,
  ): Promise<ApplyResult> {
    const now = this.now();
    switch (data.kind) {
      case 'checkout_completed':
      case 'async_payment_succeeded':
        return paid ? this.settlePaid(tx, paymentId, paid) : this.linkSession(tx, paymentId, data);
      case 'async_payment_failed':
        return this.end(tx, paymentId, 'failed', now);
      case 'checkout_expired':
        return this.end(tx, paymentId, 'expired', now);
      case 'refund_updated':
        return this.applyRefunds(tx, paymentId, [
          { id: data.refundId, status: data.status, amount: data.amount },
        ]);
      case 'charge_refunded':
        // Without the embedded list this is a trigger only; the `refund.*` events carry the refunds.
        return data.refunds
          ? this.applyRefunds(
              tx,
              paymentId,
              data.refunds.map((r) => ({ id: r.refundId, status: r.status, amount: r.amount })),
            )
          : { outcome: 'applied' };
      case 'dispute_created':
      case 'dispute_closed':
        return this.applyDispute(tx, paymentId, data);
      default:
        return { outcome: 'ignored_unhandled' };
    }
  }

  /** A delayed-payment session that has not paid yet: remember the PaymentIntent and wait. */
  private async linkSession(
    tx: Tx,
    paymentId: string,
    details: CheckoutSessionDetails,
  ): Promise<ApplyResult> {
    await tx.payment.updateMany({
      where: { id: paymentId, status: 'pending', providerPaymentIntentId: null },
      data: { providerPaymentIntentId: details.paymentIntentId },
    });
    return { outcome: 'applied' };
  }

  private async settlePaid(tx: Tx, paymentId: string, paid: PaidInput): Promise<ApplyResult> {
    const now = this.now();
    const payment = await tx.payment.findUniqueOrThrow({
      where: { id: paymentId },
      include: { outing: { include: { entitlement: true } }, refunds: true },
    });
    if (!canTransition(payment.status, 'paid')) return { outcome: 'ignored_out_of_order' };

    const { details, capturedAt } = paid;
    const base = {
      providerPaymentIntentId: details.paymentIntentId,
      amountChargedMinor: details.amountTotal,
      capturedAt,
      checkoutClosedAt: payment.checkoutClosedAt ?? now,
    };

    // Refunded before this event arrived. In full: it is paid and refunded in one step, never
    // granted. In part: it is granted and recorded as partially refunded.
    const refundTarget = refundStatusFor(
      details.amountTotal,
      succeededRefundTotal(payment.refunds),
    );
    if (refundTarget === 'refunded' && canSettleAsRefunded(payment.status)) {
      await tx.payment.update({ where: { id: paymentId }, data: { ...base, status: 'refunded' } });
      await releaseOutingIfIdle(tx, payment.outingId);
      return { outcome: 'applied' };
    }

    const outing = payment.outing;
    const problem = fulfillmentProblem({
      payment,
      outing: {
        id: outing.id,
        organizerId: outing.organizerId,
        status: outing.status,
        startsAt: outing.startsAt,
        endsAt: outing.endsAt,
        hasEntitlement: outing.entitlement !== null,
      },
      session: {
        amountSubtotal: details.amountSubtotal,
        currency: details.currency,
        sessionId: details.sessionId,
        paymentId: details.paymentId,
        clientReferenceId: details.clientReferenceId,
      },
      capturedAt,
      now,
    });
    await tx.payment.update({
      where: { id: paymentId },
      data: {
        ...base,
        status: refundTarget === 'partially_refunded' ? 'partially_refunded' : 'paid',
        ...(problem ? { reviewReason: problem, reviewResolvedAt: null } : {}),
      },
    });

    if (problem === null) {
      await this.entitlements.grant(tx, {
        outingId: outing.id,
        paymentId,
        startsAt: outing.startsAt,
        endsAt: outing.endsAt,
      });
      await tx.outing.updateMany({
        where: { id: outing.id, status: { in: ['draft', 'payment_pending'] } },
        data: { status: 'scheduled' },
      });
      return { outcome: 'applied', granted: { outingId: outing.id, paymentId } };
    }
    // The review hold: a live outing without a pass is held, so nothing is editable and checkout is refused.
    if (outing.status !== 'canceled' && outing.entitlement === null) {
      await tx.outing.updateMany({
        where: { id: outing.id, status: 'draft' },
        data: { status: 'payment_pending' },
      });
    }
    this.logger.warn(`fulfillment.flagged paymentId=${paymentId} reason=${problem}`);
    return { outcome: 'applied' };
  }

  /** Another payment already holds the outing's entitlement: record this event and flag this payment. */
  private async recordDuplicate(
    tx: Tx,
    ref: EventRef | null,
    paymentId: string,
    paid: PaidInput,
  ): Promise<ApplyResult> {
    if (ref) {
      await tx.processedWebhookEvent.create({
        data: { providerEventId: ref.id, type: ref.type, outcome: 'applied' },
      });
    }
    const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
    if (!canTransition(payment.status, 'paid')) {
      // The same payment already settled (a racing webhook and sweep): audit it as it is.
      if (ref) {
        await tx.processedWebhookEvent.update({
          where: { providerEventId: ref.id },
          data: { outcome: 'ignored_out_of_order' },
        });
      }
      return { outcome: 'ignored_out_of_order' };
    }
    await tx.payment.update({
      where: { id: paymentId },
      data: {
        status: 'paid',
        reviewReason: 'duplicate_payment',
        reviewResolvedAt: null,
        providerPaymentIntentId: paid.details.paymentIntentId,
        amountChargedMinor: paid.details.amountTotal,
        capturedAt: paid.capturedAt,
        checkoutClosedAt: payment.checkoutClosedAt ?? this.now(),
      },
    });
    this.logger.warn(`fulfillment.flagged paymentId=${paymentId} reason=duplicate_payment`);
    return { outcome: 'applied' };
  }

  /** `expired` or `failed`: only a pending attempt moves, and a late duplicate event is a no-op. */
  private async end(
    tx: Tx,
    paymentId: string,
    to: 'expired' | 'failed',
    now: Date,
  ): Promise<ApplyResult> {
    const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
    if (!canTransition(payment.status, to)) return { outcome: 'ignored_out_of_order' };
    await tx.payment.update({
      where: { id: paymentId },
      data: { status: to, checkoutClosedAt: payment.checkoutClosedAt ?? now },
    });
    await releaseOutingIfIdle(tx, payment.outingId);
    return { outcome: 'applied' };
  }

  /**
   * Refunds are always recorded, whatever the status. The status follows the sum of succeeded
   * refunds against the amount charged, through the state machine. A full refund of a flagged
   * payment ends its review hold; the outing returns to draft only if it has no entitlement.
   */
  private async applyRefunds(
    tx: Tx,
    paymentId: string,
    entries: Array<{ id: string; status: string | null; amount: number }>,
  ): Promise<ApplyResult> {
    for (const e of entries) {
      const incoming = e.status ?? 'unknown';
      const stored = await tx.refund.findUnique({ where: { providerRefundId: e.id } });
      if (stored) {
        await tx.refund.update({
          where: { providerRefundId: e.id },
          data: { amountMinor: e.amount, status: nextRefundStatus(stored.status, incoming) },
        });
      } else {
        await tx.refund.create({
          data: {
            providerRefundId: e.id,
            paymentId,
            amountMinor: e.amount,
            status: incoming,
          },
        });
      }
    }
    const payment = await tx.payment.findUniqueOrThrow({
      where: { id: paymentId },
      include: { refunds: true },
    });
    const target = refundStatusFor(
      payment.amountChargedMinor,
      succeededRefundTotal(payment.refunds),
    );
    if (target === null || (payment.status !== 'paid' && payment.status !== 'partially_refunded')) {
      return { outcome: 'applied' };
    }
    if (target !== payment.status && canTransition(payment.status, target)) {
      await tx.payment.update({ where: { id: paymentId }, data: { status: target } });
    }
    if (
      target === 'refunded' &&
      payment.reviewReason !== null &&
      payment.reviewResolvedAt === null
    ) {
      await tx.payment.update({
        where: { id: paymentId },
        data: { reviewResolvedAt: this.now() },
      });
      await releaseOutingIfIdle(tx, payment.outingId);
    }
    return { outcome: 'applied' };
  }

  private async applyDispute(
    tx: Tx,
    paymentId: string,
    data: DisputeCreated | DisputeClosed,
  ): Promise<ApplyResult> {
    if (data.status === 'unknown')
      this.logger.warn(`dispute.unknown_status paymentId=${paymentId}`);
    const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
    if (data.kind === 'dispute_created' && isClosedDispute(payment.disputeStatus)) {
      // A late `created` after the dispute closed must not reopen it or its review hold.
      this.logger.warn(`dispute.stale_created paymentId=${paymentId}`);
      return { outcome: 'ignored_out_of_order' };
    }
    const flag = data.kind === 'dispute_created' && shouldFlagDispute(payment);
    // A dispute never touches the entitlement; removing access is a later decision.
    await tx.payment.update({
      where: { id: paymentId },
      data: {
        disputeStatus: toDisputeStatus(data.status),
        ...(flag ? { reviewReason: 'dispute', reviewResolvedAt: null } : {}),
      },
    });
    return { outcome: 'applied' };
  }

  // --- after the transaction ----------------------------------------------------------------

  private async afterCommit(ref: EventRef | null, settled: Settled): Promise<void> {
    if (settled === 'duplicate') return this.logOutcome(ref, 'duplicate');
    if (settled.granted) {
      this.logger.log(
        `entitlement.granted outingId=${settled.granted.outingId} paymentId=${settled.granted.paymentId}`,
      );
      await this.competing.expireOthers(settled.granted.outingId, settled.granted.paymentId);
    }
    this.logOutcome(ref, settled.outcome);
  }

  private async record(ref: EventRef, outcome: string): Promise<void> {
    try {
      await this.prisma.processedWebhookEvent.create({
        data: { providerEventId: ref.id, type: ref.type, outcome },
      });
    } catch (error) {
      if (!isUniqueViolation(error, 'providerEventId')) throw error;
    }
  }

  private logOutcome(ref: EventRef | null, outcome: string): void {
    this.logger.log(
      ref
        ? `webhook eventId=${ref.id} type=${ref.type} outcome=${outcome}`
        : `reconcile outcome=${outcome}`,
    );
  }
}
