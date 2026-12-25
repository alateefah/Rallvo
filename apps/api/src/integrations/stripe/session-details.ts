import type Stripe from 'stripe';
import type { CheckoutSessionDetails } from './dto/checkout-session.dto';
import { PaymentProviderError } from './payment-provider.errors';

export const idOf = (ref: string | { id: string } | null | undefined): string | null =>
  ref == null ? null : typeof ref === 'string' ? ref : ref.id;

/**
 * Maps a Checkout Session to the one shape shared by the completed/async events and
 * `retrieveCheckout`. Without `eventStatus`, a null or unknown status throws, so reconcile surfaces
 * it rather than waits. Webhook events pass the status implied by their type and never throw, so
 * the payments service can classify (and ignore) odd events instead of Stripe retrying them.
 */
export function toSessionDetails(
  s: Stripe.Checkout.Session,
  eventStatus?: CheckoutSessionDetails['status'],
): CheckoutSessionDetails {
  const status = eventStatus ?? s.status;
  if (status !== 'open' && status !== 'complete' && status !== 'expired') {
    throw new PaymentProviderError('sessionStatus', 'unknown_status', null, null);
  }
  const knownStatus: CheckoutSessionDetails['status'] =
    status === 'open' ? 'open' : status === 'complete' ? 'complete' : 'expired';
  return {
    sessionId: s.id,
    status: knownStatus,
    paymentStatus:
      s.payment_status === 'paid'
        ? 'paid'
        : s.payment_status === 'no_payment_required'
          ? 'no_payment_required'
          : 'unpaid',
    clientReferenceId: s.client_reference_id ?? null,
    appEnv: s.metadata?.appEnv ?? null,
    paymentId: s.metadata?.paymentId ?? null,
    paymentIntentId: idOf(s.payment_intent),
    amountSubtotal: s.amount_subtotal ?? null,
    amountTotal: s.amount_total ?? null,
    currency: s.currency ?? null,
    livemode: s.livemode,
    url: s.url ?? null,
  };
}
