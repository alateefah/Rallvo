import type { OutingResponse } from '@rallvo/shared';
import { computeOutingStatus, type OutingStatusInput } from './compute-outing-status';
import { hasOpenCheckout, isPaid, underReview, type PaymentFlagInput } from './payment-flags';

export interface OutingRecord extends OutingStatusInput {
  id: string;
  name: string;
  timeZone: string;
  destination: string | null;
  venueContact: string | null;
  /** The Entitlement row, if one exists. It outlives a refund. */
  entitlement?: { id: string } | null;
  payments: Array<PaymentFlagInput & { id: string; createdAt: Date }>;
}

export function toOutingResponse(outing: OutingRecord, now: Date): OutingResponse {
  return {
    id: outing.id,
    name: outing.name,
    timeZone: outing.timeZone,
    startsAt: outing.startsAt.toISOString(),
    endsAt: outing.endsAt.toISOString(),
    destination: outing.destination,
    venueContact: outing.venueContact,
    status: computeOutingStatus(outing, now),
    isPaid: isPaid(outing.payments),
    hasEntitlement: !!outing.entitlement,
    hasOpenCheckout: hasOpenCheckout(outing.payments, now),
    underReview: underReview(outing.payments),
    payments: outing.payments.map((p) => ({
      id: p.id,
      status: p.status,
      createdAt: p.createdAt.toISOString(),
      reviewReason: p.reviewReason,
    })),
  };
}
