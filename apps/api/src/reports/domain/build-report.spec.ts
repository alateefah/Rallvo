import type {
  ReportSnapshot,
  SnapshotAlert,
  SnapshotQuestion,
  SnapshotUpdate,
} from '../dto/report-snapshot.dto';
import { buildReport } from './build-report';
import { ALERT_RESPONSE_ACTIONS, REPORT_FOOTER } from './report-copy';

const min = (n: number) => new Date(Date.UTC(2026, 11, 27, 12, n));

function snapshot(over: Partial<ReportSnapshot> = {}): ReportSnapshot {
  return {
    outing: {
      name: 'Park day',
      timeZone: 'Europe/London',
      startsAt: min(0),
      endsAt: min(120),
      endedAt: null,
      closedAt: min(120),
    },
    organizerName: 'Olu',
    members: [
      { id: 'm1', displayName: 'Sam', role: 'guest', status: 'approved' },
      { id: 'm2', displayName: 'Kim', role: 'co_organizer', status: 'approved' },
      { id: 'm3', displayName: 'Lee', role: 'guest', status: 'left' },
      { id: 'm4', displayName: 'Nope', role: 'guest', status: 'declined' },
    ],
    children: [
      { id: 'c1', name: 'Ada', ageRange: 'age_3_5', guardianMemberId: 'm1' },
      { id: 'c2', name: 'Bo', ageRange: null, guardianMemberId: 'm3' },
    ],
    reports: [],
    questions: [],
    alerts: [],
    updates: [],
    ...over,
  };
}

const question = (over: Partial<SnapshotQuestion> = {}): SnapshotQuestion => ({
  id: 'q1',
  childId: 'c1',
  askedByMemberId: null,
  text: null,
  status: 'resolved',
  createdAt: min(10),
  closedAt: min(20),
  closedByMemberId: 'm1',
  closedByOrganizer: false,
  sortedWith: 'Kim',
  replies: [],
  reminders: [],
  ...over,
});

const update = (over: Partial<SnapshotUpdate> = {}): SnapshotUpdate => ({
  id: 'u1',
  postedByMemberId: 'm2',
  text: 'Meet at the gate at 3',
  status: 'closed',
  tappedAt: min(50),
  receivedAt: min(50),
  late: false,
  closedAt: min(70),
  closedByMemberId: null,
  closedByOrganizer: true,
  replies: [],
  ...over,
});

const alert = (over: Partial<SnapshotAlert> = {}): SnapshotAlert => ({
  id: 'a1',
  childId: 'c1',
  raisedByMemberId: 'm1',
  note: 'blue coat',
  status: 'reunited',
  tappedAt: min(30),
  receivedAt: min(30),
  late: false,
  closedAt: min(40),
  closedByMemberId: null,
  closedByOrganizer: true,
  reunitedWith: 'Sam',
  responses: [],
  ...over,
});

describe('buildReport updates and notes', () => {
  it('shows the posted update with its text, replies with their notes, and a closed update', () => {
    const r = buildReport(
      snapshot({
        updates: [
          update({
            replies: [
              {
                id: 'ur1',
                memberId: 'm1',
                kind: 'on_my_way',
                note: 'Five minutes',
                tappedAt: min(55),
                receivedAt: min(55),
                late: true,
              },
              {
                id: 'ur2',
                memberId: null,
                kind: 'in',
                note: null,
                tappedAt: min(56),
                receivedAt: min(56),
                late: false,
              },
            ],
          }),
        ],
      }),
      'Europe/London',
    );
    const rows = r.timeline.map((e) => [e.by, e.action, e.detail, e.late, e.child]);
    expect(rows).toEqual([
      ['Kim', 'Posted an update', 'Meet at the gate at 3', false, null],
      ['Sam', 'On my way', 'Five minutes', true, null],
      ['Olu', "I'm in", null, false, null],
      ['Olu', 'Closed the update', null, false, null],
    ]);
    expect(r.totals.updates).toBe(1);
    expect(r.totals.updateReplies).toBe(2);
  });

  it('labels all four update reply kinds', () => {
    const kinds = ['in', 'not_me', 'on_my_way', 'at_meeting_point'] as const;
    const r = buildReport(
      snapshot({
        updates: [
          update({
            status: 'open',
            closedAt: null,
            replies: kinds.map((kind, i) => ({
              id: `ur${i}`,
              memberId: 'm1',
              kind,
              note: null,
              tappedAt: min(51 + i),
              receivedAt: min(51 + i),
              late: false,
            })),
          }),
        ],
      }),
      'Europe/London',
    );
    expect(r.timeline.slice(1).map((e) => e.action)).toEqual([
      "I'm in",
      'Not me',
      'On my way',
      'At the meeting point',
    ]);
  });

  it('adds a close row only for closed updates, not open or replaced ones', () => {
    const r = buildReport(
      snapshot({
        updates: [
          update({ id: 'u1', status: 'replaced', closedAt: min(60) }),
          update({
            id: 'u2',
            status: 'open',
            closedAt: null,
            receivedAt: min(61),
            tappedAt: min(61),
          }),
        ],
      }),
      'Europe/London',
    );
    expect(r.timeline.map((e) => e.action)).toEqual(['Posted an update', 'Posted an update']);
    expect(r.totals.updates).toBe(2);
  });

  it('closed by a member names them', () => {
    const r = buildReport(
      snapshot({ updates: [update({ closedByMemberId: 'm1', closedByOrganizer: false })] }),
      'Europe/London',
    );
    expect(r.timeline.find((e) => e.action === 'Closed the update')?.by).toBe('Sam');
  });

  it('shows a question reply note as the row detail', () => {
    const r = buildReport(
      snapshot({
        questions: [
          question({
            replies: [
              {
                id: 'p1',
                memberId: 'm1',
                kind: 'checking',
                reportId: null,
                note: 'Looking by the pool',
                tappedAt: min(12),
                receivedAt: min(12),
                late: false,
              },
            ],
          }),
        ],
      }),
      'Europe/London',
    );
    expect(r.timeline.find((e) => e.action === 'Replied: checking')?.detail).toBe(
      'Looking by the pool',
    );
  });

  it('a reply-written report reads place · “note”, or just one of them', () => {
    const rep = (id: string, place: string | null) => ({
      id,
      childId: 'c1',
      memberId: 'm1',
      kind: 'with_me' as const,
      place,
      tappedAt: min(12),
      receivedAt: min(12),
      late: false,
      questionId: 'q1',
      alertId: null,
    });
    const reply = (id: string, reportId: string, note: string | null) => ({
      id,
      memberId: 'm1',
      kind: 'with_me' as const,
      reportId,
      note,
      tappedAt: min(12),
      receivedAt: min(12),
      late: false,
    });
    const r = buildReport(
      snapshot({
        reports: [rep('r1', 'Cafe'), rep('r2', null), rep('r3', 'Pool'), rep('r4', null)],
        questions: [
          question({
            replies: [
              reply('p1', 'r1', 'back soon'),
              reply('p2', 'r2', 'by the door'),
              reply('p3', 'r3', null),
              reply('p4', 'r4', null),
            ],
          }),
        ],
      }),
      'Europe/London',
    );
    expect(r.timeline.filter((e) => e.action.startsWith('Replied')).map((e) => e.detail)).toEqual([
      'Cafe · “back soon”',
      '“by the door”',
      'Pool',
      null,
    ]);
  });
});

describe('buildReport', () => {
  it('header, footer and window', () => {
    const r = buildReport(snapshot(), 'Europe/London');
    expect(r.header).toEqual({
      name: 'Park day',
      timeZone: 'Europe/London',
      startsAt: min(0).toISOString(),
      endsAt: min(120).toISOString(),
      endedAt: min(120).toISOString(),
      endedEarly: false,
    });
    expect(r.footer).toBe(REPORT_FOOTER);
    expect(r.footer).toBe(
      "Everything here was reported by participants in Rallvo. It is not independently verified. Rallvo can't revoke copies you download.",
    );
    expect(r.availableUntil).toBe(new Date(min(120).getTime() + 24 * 3_600_000).toISOString());
  });

  it('marks an early end with the actual end time', () => {
    const r = buildReport(
      snapshot({ outing: { ...snapshot().outing, endedAt: min(60), closedAt: min(60) } }),
      'Europe/London',
    );
    expect(r.header.endedEarly).toBe(true);
    expect(r.header.endedAt).toBe(min(60).toISOString());
    expect(r.availableUntil).toBe(new Date(min(60).getTime() + 24 * 3_600_000).toISOString());
  });

  it('lists the organizer and adults who joined, marking those who left', () => {
    const r = buildReport(snapshot(), 'Europe/London');
    expect(r.participants).toEqual([
      { displayName: 'Olu', role: 'organizer', left: false },
      { displayName: 'Kim', role: 'co_organizer', left: false },
      { displayName: 'Sam', role: 'guest', left: false },
      { displayName: 'Lee (left)', role: 'guest', left: true },
    ]);
  });

  it('lists children with their guardian, marking a guardian who left', () => {
    const r = buildReport(snapshot(), 'Europe/London');
    expect(r.children).toEqual([
      { name: 'Ada', ageRange: 'age_3_5', guardian: 'Sam' },
      { name: 'Bo', ageRange: null, guardian: 'Lee (left)' },
    ]);
  });

  it('a child with no guardian has a null guardian', () => {
    const r = buildReport(
      snapshot({ children: [{ id: 'c1', name: 'Ada', ageRange: null, guardianMemberId: null }] }),
      'Europe/London',
    );
    expect(r.children[0]?.guardian).toBeNull();
  });

  it('orders the timeline oldest first by tapped time, falling back to received time', () => {
    const r = buildReport(
      snapshot({
        reports: [
          {
            id: 'r1',
            childId: 'c1',
            memberId: 'm1',
            kind: 'with_me',
            place: 'Pool',
            tappedAt: min(50),
            receivedAt: min(51),
            late: false,
            questionId: null,
            alertId: null,
          },
          {
            id: 'r2',
            childId: 'c1',
            memberId: null,
            kind: 'can_see',
            place: null,
            tappedAt: null,
            receivedAt: min(5),
            late: false,
            questionId: null,
            alertId: null,
          },
          {
            id: 'r3',
            childId: 'c2',
            memberId: 'm3',
            kind: 'no_longer',
            place: null,
            tappedAt: min(15),
            receivedAt: min(90),
            late: true,
            questionId: null,
            alertId: null,
          },
        ],
      }),
      'Europe/London',
    );
    expect(r.timeline.map((e) => e.at)).toEqual([
      min(5).toISOString(),
      min(15).toISOString(),
      min(50).toISOString(),
    ]);
    expect(r.timeline[0]).toMatchObject({ by: 'Olu', child: 'Ada', late: false, detail: null });
    expect(r.timeline[1]).toMatchObject({ by: 'Lee (left)', child: 'Bo', late: true });
    expect(r.timeline[2]).toMatchObject({ by: 'Sam', detail: 'Pool' });
    expect(r.totals.reports).toBe(3);
  });

  it('covers a question, its reminder, reply and close', () => {
    const r = buildReport(
      snapshot({
        questions: [
          question({
            askedByMemberId: null,
            text: 'Blue hat?',
            replies: [
              {
                id: 'p1',
                memberId: 'm2',
                kind: 'checking',
                reportId: null,
                note: null,
                tappedAt: min(12),
                receivedAt: min(13),
                late: true,
              },
            ],
            reminders: [{ id: 'rm1', sentByMemberId: null, sentAt: min(11), recipientCount: 2 }],
          }),
        ],
      }),
      'Europe/London',
    );
    expect(r.timeline.map((e) => e.action)).toEqual([
      'Asked where the child is',
      'Sent a reminder to 2 people',
      'Replied: checking',
      'Closed the question',
    ]);
    expect(r.timeline[0]).toMatchObject({ by: 'Olu', child: 'Ada', detail: 'Blue hat?' });
    expect(r.timeline[2]).toMatchObject({ by: 'Kim', late: true });
    expect(r.timeline[3]).toMatchObject({
      by: 'Sam',
      outcome: 'Sorted',
      detail: 'Sorted with Kim',
    });
    expect(r.totals.questions).toEqual({ sorted: 1, unresolved: 0, canceled: 0 });
    expect(r.totals.replies).toBe(1);
  });

  it('a reply that wrote a report appears once, as the report row', () => {
    const r = buildReport(
      snapshot({
        reports: [
          {
            id: 'r1',
            childId: 'c1',
            memberId: 'm1',
            kind: 'with_me',
            place: 'Cafe',
            tappedAt: min(12),
            receivedAt: min(12),
            late: false,
            questionId: 'q1',
            alertId: null,
          },
        ],
        questions: [
          question({
            replies: [
              {
                id: 'p1',
                memberId: 'm1',
                kind: 'with_me',
                reportId: 'r1',
                note: null,
                tappedAt: min(12),
                receivedAt: min(12),
                late: false,
              },
            ],
          }),
        ],
      }),
      'Europe/London',
    );
    const replies = r.timeline.filter((e) => e.action.startsWith('Replied'));
    expect(replies).toHaveLength(1);
    expect(replies[0]?.detail).toBe('Cafe');
    expect(r.totals.replies).toBe(1);
    expect(r.totals.reports).toBe(0);
  });

  it('records a question closed by the outing end as unresolved', () => {
    const r = buildReport(
      snapshot({
        questions: [
          question({
            status: 'unresolved',
            closedAt: min(120),
            closedByMemberId: null,
            closedByOrganizer: false,
            sortedWith: null,
          }),
        ],
      }),
      'Europe/London',
    );
    const close = r.timeline[r.timeline.length - 1];
    expect(close).toMatchObject({
      by: 'Rallvo',
      outcome: 'Recorded as unresolved when the outing closed',
    });
    expect(r.totals.questions.unresolved).toBe(1);
  });

  it('covers alerts, responses and closes, with outcomes', () => {
    const r = buildReport(
      snapshot({
        alerts: [
          alert({
            responses: [
              {
                id: 'ar1',
                memberId: 'm2',
                kind: 'staff_contacted',
                place: 'Gate',
                note: 'asked the guard',
                tappedAt: min(32),
                receivedAt: min(33),
                late: false,
              },
            ],
          }),
          alert({
            id: 'a2',
            childId: 'c2',
            status: 'unresolved',
            closedAt: min(120),
            closedByOrganizer: false,
            reunitedWith: null,
            tappedAt: null,
            receivedAt: min(60),
            note: null,
          }),
        ],
      }),
      'Europe/London',
    );
    const actions = r.timeline.map((e) => `${e.action}|${e.outcome ?? ''}`);
    expect(actions).toEqual([
      'Raised an urgent alert|',
      'Said they told venue staff|',
      'Closed the alert|Reunited',
      'Raised an urgent alert|',
      'Closed the alert|Recorded as unresolved when the outing closed',
    ]);
    expect(r.timeline[0]).toMatchObject({ by: 'Sam', detail: 'blue coat' });
    expect(r.timeline[1]?.detail).toBe('Gate. asked the guard');
    expect(r.timeline[2]).toMatchObject({ by: 'Olu', detail: 'Reunited with Sam' });
    expect(r.totals.alerts).toEqual({ reunited: 1, mistaken: 0, unresolved: 1 });
    expect(r.totals.alertResponses).toBe(1);
  });

  it('shows a report written by an alert response once, as the response row', () => {
    const r = buildReport(
      snapshot({
        reports: [
          {
            id: 'r9',
            childId: 'c1',
            memberId: 'm2',
            kind: 'can_see',
            place: 'Gate',
            tappedAt: min(32),
            receivedAt: min(32),
            late: false,
            questionId: null,
            alertId: 'a1',
          },
        ],
        alerts: [
          alert({
            responses: [
              {
                id: 'ar1',
                memberId: 'm2',
                kind: 'can_see',
                place: 'Gate',
                note: null,
                tappedAt: min(32),
                receivedAt: min(32),
                late: false,
              },
            ],
          }),
        ],
      }),
      'Europe/London',
    );
    expect(r.timeline.filter((e) => e.detail === 'Gate')).toHaveLength(1);
    expect(r.timeline.find((e) => e.detail === 'Gate')?.action).toBe('Said they can see the child');
    expect(r.totals.reports).toBe(0);
    expect(r.totals.alertResponses).toBe(1);
  });

  it('words every alert response as a claim, not a fact', () => {
    const { acknowledge, ...responses } = ALERT_RESPONSE_ACTIONS;
    expect(acknowledge).toBe('Acknowledged the alert');
    for (const text of Object.values(responses)) expect(text).toMatch(/^Said they /);
  });

  it('keeps ties in a stable order', () => {
    const r = buildReport(
      snapshot({
        questions: [question({ closedAt: min(10) })],
      }),
      'Europe/London',
    );
    expect(r.timeline.map((e) => e.action)).toEqual([
      'Asked where the child is',
      'Closed the question',
    ]);
  });
});
