import type { OutingResponse } from '@rallvo/shared';
import { reportAvailableUntil, reportState } from '../../closure/domain/report-state';
import { computeOutingStatus, type OutingStatusInput } from './compute-outing-status';
import { hasOpenCheckout, isPaid, underReview, type PaymentFlagInput } from './payment-flags';

export interface OutingRecord extends OutingStatusInput {
  id: string;
  name: string;
  timeZone: string;
  destination: string | null;
  venueContact: string | null;
  endedAt: Date | null;
  closedAt: Date | null;
  purgedAt: Date | null;
  /** The Entitlement row, if one exists. It outlives a refund. */
  entitlement?: { id: string } | null;
  payments: Array<PaymentFlagInput & { id: string; createdAt: Date }>;
}

export function toOutingResponse(outing: OutingRecord, now: Date): OutingResponse {
  const hasEntitlement = !!outing.entitlement;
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
    hasEntitlement,
    hasOpenCheckout: hasOpenCheckout(outing.payments, now),
    underReview: underReview(outing.payments),
    payments: outing.payments.map((p) => ({
      id: p.id,
      status: p.status,
      createdAt: p.createdAt.toISOString(),
      reviewReason: p.reviewReason,
    })),
    endedAt: outing.endedAt?.toISOString() ?? null,
    closedAt: outing.closedAt?.toISOString() ?? null,
    reportState: reportState({ ...outing, hasEntitlement }, now),
    reportAvailableUntil: reportAvailableUntil(outing.closedAt)?.toISOString() ?? null,
    reportDeletedAt: outing.purgedAt?.toISOString() ?? null,
  };
}
