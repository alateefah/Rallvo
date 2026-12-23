import type Stripe from 'stripe';
import type {
  DisputeStatus,
  PaymentIntentAttribution,
  PaymentIntentMetadataLookup,
  ProviderEvent,
  ProviderEventData,
} from './dto/provider-event.dto';
import { idOf, toSessionDetails } from './session-details';

const DISPUTE_STATUSES: readonly DisputeStatus[] = [
  'warning_needs_response',
  'warning_under_review',
  'warning_closed',
  'needs_response',
  'under_review',
  'appeal_needs_response',
  'appeal_under_review',
  'won',
  'lost',
  'prevented',
];

const disputeStatus = (status: string): DisputeStatus =>
  DISPUTE_STATUSES.find((s) => s === status) ?? 'unknown';

/**
 * Attributes a refund, charge or dispute to our Payment. Only the PaymentIntent's metadata counts.
 * A charge carries a copy of it (`chargeMetadata`); for refunds and disputes (which have their own,
 * unrelated metadata) pass `null` so the PaymentIntent is always retrieved.
 */
async function attribute(
  paymentIntent: string | Stripe.PaymentIntent | null | undefined,
  chargeMetadata: Stripe.Metadata | null,
  lookup: PaymentIntentMetadataLookup,
): Promise<PaymentIntentAttribution> {
  const paymentIntentId = idOf(paymentIntent);
  const appEnv = chargeMetadata?.appEnv ?? null;
  const paymentId = chargeMetadata?.paymentId ?? null;
  if (appEnv !== null && paymentId !== null) return { paymentIntentId, appEnv, paymentId };
  if (paymentIntentId === null) return { paymentIntentId, appEnv, paymentId };
  return { paymentIntentId, ...(await lookup(paymentIntentId)) };
}

async function normalizeData(
  event: Stripe.Event,
  lookup: PaymentIntentMetadataLookup,
): Promise<ProviderEventData> {
  const object = event.data.object as unknown;
  switch (event.type as string) {
    case 'checkout.session.completed':
      return {
        kind: 'checkout_completed',
        ...toSessionDetails(object as Stripe.Checkout.Session, 'complete'),
      };
    case 'checkout.session.expired': {
      const s = object as Stripe.Checkout.Session;
      return {
        kind: 'checkout_expired',
        sessionId: s.id,
        clientReferenceId: s.client_reference_id ?? null,
        appEnv: s.metadata?.appEnv ?? null,
      };
    }
    case 'checkout.session.async_payment_succeeded':
    case 'checkout.session.async_payment_failed':
      return {
        kind:
          event.type === ('checkout.session.async_payment_succeeded' as string)
            ? 'async_payment_succeeded'
            : 'async_payment_failed',
        ...toSessionDetails(object as Stripe.Checkout.Session, 'complete'),
      };
    case 'refund.created':
    case 'refund.updated': {
      const r = object as Stripe.Refund;
      return {
        kind: 'refund_updated',
        refundId: r.id,
        status: r.status ?? null,
        amount: r.amount,
        currency: r.currency,
        ...(await attribute(r.payment_intent, null, lookup)),
      };
    }
    case 'charge.refunded': {
      const c = object as Stripe.Charge;
      return {
        kind: 'charge_refunded',
        chargeId: c.id,
        amountRefunded: c.amount_refunded,
        amountCaptured: c.amount_captured,
        currency: c.currency,
        refunds: c.refunds?.data
          ? c.refunds.data.map((r) => ({
              refundId: r.id,
              status: r.status ?? null,
              amount: r.amount,
              createdAt: new Date(r.created * 1000),
            }))
          : null,
        // A charge carries a copy of its PaymentIntent's metadata.
        ...(await attribute(c.payment_intent, c.metadata, lookup)),
      };
    }
    case 'charge.dispute.created':
    case 'charge.dispute.closed': {
      const d = object as Stripe.Dispute;
      return {
        kind:
          event.type === ('charge.dispute.created' as string)
            ? 'dispute_created'
            : 'dispute_closed',
        disputeId: d.id,
        status: disputeStatus(d.status),
        amount: d.amount,
        currency: d.currency,
        ...(await attribute(d.payment_intent, null, lookup)),
      };
    }
    default:
      return { kind: 'other' };
  }
}

export async function normalizeEvent(
  event: Stripe.Event,
  lookup: PaymentIntentMetadataLookup,
): Promise<ProviderEvent> {
  return {
    id: event.id,
    type: event.type,
    livemode: event.livemode,
    data: await normalizeData(event, lookup),
  };
}
