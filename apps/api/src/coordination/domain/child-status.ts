import type { ChildStatus, ParticipantRef, StatementView } from '@rallvo/shared';
import type { AgeRangeValue } from '@rallvo/shared';
import type { ParticipantInfo, StatementRow } from './statement';
import { isFresh } from './timing';

const OTHERS_MAX = 2;
const RECENT_MAX = 10;
const SIGHTINGS = new Set(['with_me', 'can_see', 'saw_earlier']);

export function participantRef(
  participants: Map<string, ParticipantInfo>,
  participantId: string,
): ParticipantRef {
  const p = participants.get(participantId);
  return {
    participantId,
    displayName: p?.displayName ?? 'Someone',
    left: p ? !p.current : true,
  };
}

export function toStatementView(
  row: StatementRow,
  participants: Map<string, ParticipantInfo>,
): StatementView {
  return {
    id: row.id,
    source: row.source,
    by: participantRef(participants, row.participantId),
    kind: row.kind,
    place: row.place,
    observedAt: row.observedAt ? row.observedAt.toISOString() : null,
    at: row.tappedAt.toISOString(),
    receivedAt: row.receivedAt.toISOString(),
    late: row.late,
    questionId: row.questionId,
    note: null, // permanent: notes never appear in child views
  };
}

/** Newest first by receivedAt, ties broken by insert order (seq). */
export function newestFirst(
  a: { receivedAt: Date; seq: bigint },
  b: { receivedAt: Date; seq: bigint },
): number {
  const diff = b.receivedAt.getTime() - a.receivedAt.getTime();
  if (diff !== 0) return diff;
  return a.seq < b.seq ? 1 : a.seq > b.seq ? -1 : 0;
}

/** Each current participant's newest statement; adults who left have none. */
function currentStatements(
  statements: StatementRow[],
  participants: Map<string, ParticipantInfo>,
): StatementRow[] {
  const byPerson = new Map<string, StatementRow>();
  for (const s of [...statements].sort(newestFirst)) {
    if (!participants.get(s.participantId)?.current) continue;
    if (!byPerson.has(s.participantId)) byPerson.set(s.participantId, s);
  }
  return [...byPerson.values()].sort(newestFirst);
}

/** Participant ids whose current statement is a fresh with_me. */
export function currentWithNow(
  statements: StatementRow[],
  participants: Map<string, ParticipantInfo>,
  now: Date,
): string[] {
  return currentStatements(statements, participants)
    .filter((s) => s.kind === 'with_me' && isFresh(s.tappedAt, now))
    .map((s) => s.participantId);
}

export function childStatus(input: {
  child: { id: string; name: string; ageRange: AgeRangeValue | null };
  statements: StatementRow[];
  participants: Map<string, ParticipantInfo>;
  viewerId: string;
  openQuestionId: string | null;
  openAlertId: string | null;
  now: Date;
}): ChildStatus {
  const { child, statements, participants, viewerId, now } = input;
  const view = (s: StatementRow) => toStatementView(s, participants);
  const current = currentStatements(statements, participants);

  const withNow = current.filter((s) => s.kind === 'with_me' && isFresh(s.tappedAt, now));
  // Rule 2: the newest fresh sighting decides; only if none is fresh does the newest one (stale).
  const sightings = current.filter((s) => s.kind === 'can_see' || s.kind === 'saw_earlier');
  const sighting = sightings.find((s) => isFresh(s.tappedAt, now)) ?? sightings[0];
  const staleWith = current.find((s) => s.kind === 'with_me');

  let state: ChildStatus['state'];
  let latest: StatementRow | null;
  let used: Set<string>;
  if (withNow.length > 0) {
    state = 'with';
    latest = withNow[0] ?? null;
    used = new Set(withNow.map((s) => s.id));
  } else if (sighting) {
    state = !isFresh(sighting.tappedAt, now)
      ? 'stale'
      : sighting.kind === 'can_see'
        ? 'seen'
        : 'earlier';
    latest = sighting;
    used = new Set([sighting.id]);
  } else if (staleWith) {
    state = 'stale';
    latest = staleWith;
    used = new Set([staleWith.id]);
  } else if (statements.length > 0) {
    state = 'unclaimed';
    latest = current[0] ?? null;
    used = new Set();
  } else {
    state = 'none';
    latest = null;
    used = new Set();
  }

  const otherRows = current.filter(
    (s) => !used.has(s.id) && SIGHTINGS.has(s.kind) && isFresh(s.tappedAt, now),
  );
  const recent = statements
    .filter((s) => s.source === 'report')
    .sort(newestFirst)
    .slice(0, RECENT_MAX)
    .map(view);
  const viewerCurrent = current.find((s) => s.participantId === viewerId);

  return {
    id: child.id,
    name: child.name,
    ageRange: child.ageRange,
    state,
    withNow: withNow.map((s) => ({
      participantId: s.participantId,
      displayName: participantRef(participants, s.participantId).displayName,
      since: s.tappedAt.toISOString(),
    })),
    latest: latest ? view(latest) : null,
    others: otherRows.slice(0, OTHERS_MAX).map(view),
    othersMore: Math.max(0, otherRows.length - OTHERS_MAX),
    recent,
    openQuestionId: input.openQuestionId,
    openAlertId: input.openAlertId,
    viewerCanEndClaim: viewerCurrent?.kind === 'with_me',
  };
}
