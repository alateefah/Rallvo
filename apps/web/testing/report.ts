import type { OutingReport } from '@rallvo/shared';

/** A fictional report for tests. */
export function makeReport(over: Partial<OutingReport> = {}): OutingReport {
  return {
    header: {
      name: 'Palm Cove weekend',
      timeZone: 'America/Toronto',
      startsAt: '2027-01-09T15:00:00.000Z',
      endsAt: '2027-01-10T23:00:00.000Z',
      endedAt: '2027-01-10T20:00:00.000Z',
      endedEarly: true,
    },
    participants: [
      { displayName: 'Amara', role: 'organizer', left: false },
      { displayName: 'Sam (left)', role: 'guest', left: true },
    ],
    children: [
      { name: 'Mia', ageRange: 'age_6_8', guardian: 'Amara' },
      { name: 'Ola', ageRange: null, guardian: null },
    ],
    totals: {
      reports: 4,
      replies: 2,
      questions: { sorted: 1, unresolved: 1, canceled: 0 },
      alerts: { reunited: 1, mistaken: 0, unresolved: 1 },
      alertResponses: 3,
      updates: 2,
      updateReplies: 5,
    },
    timeline: [
      {
        at: '2027-01-10T16:05:00.000Z',
        late: true,
        by: 'Sam (left)',
        child: 'Mia',
        action: 'Reported that they can see Mia',
        detail: 'Pool',
        outcome: null,
      },
      {
        at: '2027-01-10T20:00:00.000Z',
        late: false,
        by: 'Rallvo',
        child: 'Ola',
        action: 'Closed the question',
        detail: null,
        outcome: 'Recorded as unresolved when the outing closed',
      },
    ],
    availableUntil: '2027-01-11T20:00:00.000Z',
    footer:
      "Everything here was reported by participants in Rallvo. It is not independently verified. Rallvo can't revoke copies you download.",
    scopeNote: 'This report holds the records still in Rallvo when the outing closed.',
    ...over,
  };
}
