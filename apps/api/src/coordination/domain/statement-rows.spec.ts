import {
  participantMap,
  sortedMembers,
  statementRows,
  type ReplyRow,
  type ReportRow,
} from './statement-rows';

const T = new Date('2030-01-01T00:00:00Z');
const report = (over: Partial<ReportRow> = {}): ReportRow => ({
  id: 'r1',
  seq: BigInt(1),
  childId: 'c1',
  memberId: null,
  kind: 'with_me',
  place: 'Pool',
  observedAt: null,
  tappedAt: T,
  receivedAt: T,
  late: false,
  questionId: null,
  ...over,
});
const reply = (over: Partial<ReplyRow> = {}): ReplyRow => ({
  id: 'p1',
  seq: BigInt(2),
  questionId: 'q1',
  memberId: 'm1',
  kind: 'checking',
  reportId: null,
  tappedAt: T,
  receivedAt: T,
  late: false,
  question: { childId: 'c1' },
  ...over,
});

describe('participantMap', () => {
  it('has the organizer plus members, current only when approved', () => {
    const m = participantMap('Org', [
      { id: 'a', displayName: 'A', status: 'approved' },
      { id: 'b', displayName: 'B', status: 'removed' },
    ]);
    expect(m.get('organizer')).toMatchObject({ displayName: 'Org', current: true });
    expect(m.get('a')?.current).toBe(true);
    expect(m.get('b')?.current).toBe(false);
  });
});

describe('statementRows', () => {
  it('maps a null member to the organizer', () => {
    expect(statementRows([report()], [])[0]).toMatchObject({
      source: 'report',
      participantId: 'organizer',
      place: 'Pool',
    });
  });

  it('counts only replies with no linked report, as reply statements', () => {
    const rows = statementRows([], [reply(), reply({ id: 'p2', reportId: 'r1', kind: 'with_me' })]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: 'p1', source: 'reply', childId: 'c1', place: null });
  });
});

describe('sortedMembers', () => {
  it('orders by approval time, undecided first, then by id, without changing the input', () => {
    const rows = [
      { id: 'c', decidedAt: new Date('2030-01-02T00:00:00Z') },
      { id: 'b', decidedAt: new Date('2030-01-01T00:00:00Z') },
      { id: 'a', decidedAt: new Date('2030-01-01T00:00:00Z') },
      { id: 'z', decidedAt: null },
    ];
    const before = rows.map((r) => r.id);
    expect(sortedMembers(rows).map((r) => r.id)).toEqual(['z', 'a', 'b', 'c']);
    expect(rows.map((r) => r.id)).toEqual(before);
  });
});
