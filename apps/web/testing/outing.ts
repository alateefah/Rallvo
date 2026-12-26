import type { OutingResponse } from '@rallvo/shared';

/** A fictional outing for tests. Starts/ends are in America/Toronto (UTC-5 in January). */
export function makeOuting(overrides: Partial<OutingResponse> = {}): OutingResponse {
  return {
    id: 'out-1',
    name: 'Palm Cove weekend',
    timeZone: 'America/Toronto',
    startsAt: '2027-01-09T15:00:00.000Z',
    endsAt: '2027-01-10T23:00:00.000Z',
    destination: 'Palm Cove Resort',
    venueContact: 'Front desk, ext. 0',
    status: 'draft',
    isPaid: false,
    hasEntitlement: false,
    hasOpenCheckout: false,
    underReview: false,
    payments: [],
    endedAt: null,
    closedAt: null,
    reportState: 'none',
    reportAvailableUntil: null,
    reportDeletedAt: null,
    ...overrides,
  };
}
