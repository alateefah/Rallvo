import { childStatus } from './child-status';
import type { ParticipantInfo, StatementRow } from './statement';

const MIN = 60_000;
const now = new Date('2026-12-25T12:00:00.000Z');
const ago = (m: number) => new Date(now.getTime() - m * MIN);
const child = { id: 'c1', name: 'Mia', ageRange: null };

const people = (
  extra: Record<string, Partial<ParticipantInfo>> = {},
): Map<string, ParticipantInfo> => {
  const m = new Map<string, ParticipantInfo>([
    ['sam', { participantId: 'sam', displayName: 'Sam', current: true }],
    ['alex', { participantId: 'alex', displayName: 'Alex', current: true }],
    ['organizer', { participantId: 'organizer', displayName: 'Ada', current: true }],
  ]);
  for (const [k, v] of Object.entries(extra)) {
    m.set(k, { participantId: k, displayName: k, current: true, ...v });
  }
  return m;
};

let n = 0;
const st = (p: Partial<StatementRow> & { participantId: string; kind: StatementRow['kind'] }) => {
  n += 1;
  const minutes = (p as { m?: number }).m ?? 1;
  return {
    id: `s${n}`,
    seq: BigInt(n),
    source: 'report',
    childId: 'c1',
    place: null,
    observedAt: null,
    tappedAt: ago(minutes),
    receivedAt: ago(minutes),
    late: false,
    questionId: null,
    ...p,
  } as StatementRow;
};
const at = (m: number) => ({ tappedAt: ago(m), receivedAt: ago(m) });

const run = (
  statements: StatementRow[],
  opts: { participants?: Map<string, ParticipantInfo>; viewerId?: string } = {},
) =>
  childStatus({
    child,
    statements,
    participants: opts.participants ?? people(),
    viewerId: opts.viewerId ?? 'sam',
    openQuestionId: null,
    openAlertId: null,
    now,
  });

describe('childStatus', () => {
  it('passes the open alert id through', () => {
    const s = childStatus({
      child,
      statements: [],
      participants: people(),
      viewerId: 'sam',
      openQuestionId: null,
      openAlertId: 'alert-1',
      now,
    });
    expect(s.openAlertId).toBe('alert-1');
  });

  it('no statements → none', () => {
    const s = run([]);
    expect(s.state).toBe('none');
    expect(s.latest).toBeNull();
    expect(s.recent).toEqual([]);
  });

  it('fresh with_me → with, names both adults', () => {
    const s = run([
      st({ participantId: 'sam', kind: 'with_me', ...at(3) }),
      st({ participantId: 'alex', kind: 'with_me', ...at(1) }),
    ]);
    expect(s.state).toBe('with');
    expect(s.withNow.map((w) => w.displayName).sort()).toEqual(['Alex', 'Sam']);
    expect(s.latest?.by.displayName).toBe('Alex');
  });

  it('with_me lapses after 15 min → stale', () => {
    const s = run([st({ participantId: 'sam', kind: 'with_me', ...at(40) })]);
    expect(s.state).toBe('stale');
    expect(s.withNow).toEqual([]);
    expect(s.latest?.by.displayName).toBe('Sam');
  });

  it('newer checking reply replaces own with_me → unclaimed', () => {
    const s = run([
      st({ participantId: 'sam', kind: 'with_me', ...at(5) }),
      st({ participantId: 'sam', kind: 'checking', source: 'reply', ...at(1) }),
    ]);
    expect(s.state).toBe('unclaimed');
    expect(s.latest?.kind).toBe('checking');
  });

  it('no_longer → unclaimed with that line', () => {
    const s = run([
      st({ participantId: 'sam', kind: 'with_me', ...at(5) }),
      st({ participantId: 'sam', kind: 'no_longer', ...at(2) }),
    ]);
    expect(s.state).toBe('unclaimed');
    expect(s.latest?.kind).toBe('no_longer');
  });

  it('same receivedAt: the higher seq is newer, whatever the ids or input order', () => {
    const withMe = st({
      participantId: 'sam',
      kind: 'with_me',
      id: 'zzz',
      seq: BigInt(1),
      ...at(2),
    });
    const ended = st({
      participantId: 'sam',
      kind: 'no_longer',
      id: 'aaa',
      seq: BigInt(2),
      ...at(2),
    });
    for (const rows of [
      [withMe, ended],
      [ended, withMe],
    ]) {
      const s = run(rows);
      expect(s.state).toBe('unclaimed');
      expect(s.latest?.kind).toBe('no_longer');
      expect(s.recent.map((r) => r.id)).toEqual(['aaa', 'zzz']);
    }
  });

  it('rule 2: the newest FRESH sighting decides; a later-arriving stale one does not hide it', () => {
    // Ana can_see at 11:59; Sam saw_earlier tapped 11:39, received 12:00 (late).
    const s = run(
      [
        st({ participantId: 'ana', kind: 'can_see', ...at(1) }),
        st({
          participantId: 'sam',
          kind: 'saw_earlier',
          tappedAt: ago(21),
          receivedAt: ago(0),
          late: true,
        }),
      ],
      { participants: people({ ana: { displayName: 'Ana' } }) },
    );
    expect(s.state).toBe('seen');
    expect(s.latest?.by.participantId).toBe('ana');
  });

  it('rule 2: with no fresh sighting, the newest one decides (stale)', () => {
    const s = run([
      st({ participantId: 'alex', kind: 'can_see', ...at(30) }),
      st({ participantId: 'sam', kind: 'saw_earlier', tappedAt: ago(25), receivedAt: ago(20) }),
    ]);
    expect(s.state).toBe('stale');
    expect(s.latest?.by.participantId).toBe('sam');
  });

  it('can_see fresh → seen', () => {
    const s = run([st({ participantId: 'sam', kind: 'can_see', place: 'steps', ...at(4) })]);
    expect(s.state).toBe('seen');
    expect(s.latest?.place).toBe('steps');
  });

  it('saw_earlier fresh → earlier, never with', () => {
    const s = run([st({ participantId: 'sam', kind: 'saw_earlier', ...at(2) })]);
    expect(s.state).toBe('earlier');
    expect(s.withNow).toEqual([]);
  });

  it('stale sighting beats nothing → stale', () => {
    const s = run([st({ participantId: 'sam', kind: 'can_see', ...at(30) })]);
    expect(s.state).toBe('stale');
  });

  it('keeps other fresh sightings visible', () => {
    const s = run([
      st({ participantId: 'sam', kind: 'with_me', ...at(5) }),
      st({ participantId: 'alex', kind: 'can_see', ...at(1) }),
    ]);
    expect(s.state).toBe('with');
    expect(s.others.map((o) => o.by.displayName)).toEqual(['Alex']);
  });

  it('others caps at 2 with othersMore', () => {
    const s = run(
      [
        st({ participantId: 'sam', kind: 'with_me', ...at(9) }),
        st({ participantId: 'a', kind: 'can_see', ...at(1) }),
        st({ participantId: 'b', kind: 'can_see', ...at(2) }),
        st({ participantId: 'c', kind: 'saw_earlier', ...at(3) }),
        st({ participantId: 'd', kind: 'can_see', ...at(4) }),
      ],
      { participants: people({ a: {}, b: {}, c: {}, d: {} }) },
    );
    expect(s.others).toHaveLength(2);
    expect(s.others.map((o) => o.by.participantId)).toEqual(['a', 'b']);
    expect(s.othersMore).toBe(2);
  });

  it("left adult's fresh with_me does not count but is in recent marked left", () => {
    const s = run([st({ participantId: 'gone', kind: 'with_me', ...at(1) })], {
      participants: people({ gone: { displayName: 'Gone', current: false } }),
    });
    expect(s.state).toBe('unclaimed');
    expect(s.withNow).toEqual([]);
    expect(s.latest).toBeNull();
    expect(s.recent).toHaveLength(1);
    expect(s.recent[0]?.by.left).toBe(true);
  });

  it('viewerCanEndClaim only on own with_me', () => {
    const rows = [st({ participantId: 'sam', kind: 'with_me', ...at(40) })];
    expect(run(rows, { viewerId: 'sam' }).viewerCanEndClaim).toBe(true);
    expect(run(rows, { viewerId: 'alex' }).viewerCanEndClaim).toBe(false);
    const sighting = [st({ participantId: 'sam', kind: 'can_see', ...at(1) })];
    expect(run(sighting, { viewerId: 'sam' }).viewerCanEndClaim).toBe(false);
  });

  it('late report ages from tappedAt', () => {
    const s = run([
      st({
        participantId: 'sam',
        kind: 'with_me',
        late: true,
        tappedAt: ago(16),
        receivedAt: ago(1),
      }),
    ]);
    expect(s.state).toBe('stale');
    expect(s.latest?.late).toBe(true);
  });

  it('recent is reports only, newest first, capped at 10', () => {
    const rows = Array.from({ length: 12 }, (_, i) =>
      st({ participantId: 'sam', kind: 'can_see', ...at(i + 1) }),
    );
    rows.push(st({ participantId: 'alex', kind: 'checking', source: 'reply', ...at(0.5) }));
    const s = run(rows);
    expect(s.recent).toHaveLength(10);
    expect(s.recent.every((r) => r.source === 'report')).toBe(true);
    expect((s.recent[0]?.receivedAt ?? '') >= (s.recent[1]?.receivedAt ?? '')).toBe(true);
  });

  it('note never in child views', () => {
    const rows = [
      { ...st({ participantId: 'sam', kind: 'with_me' }), note: 'secret' },
      { ...st({ participantId: 'alex', kind: 'can_see', source: 'reply' }), note: 'also secret' },
    ] as unknown as StatementRow[];
    const s = childStatus({
      child,
      statements: rows,
      participants: people(),
      viewerId: 'organizer',
      openQuestionId: null,
      openAlertId: null,
      now,
    });
    expect(JSON.stringify(s)).not.toContain('secret');
  });
});
