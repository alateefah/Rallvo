import {
  ORGANIZER_PARTICIPANT_ID,
  type MemberRoleValue,
  type ReplyKindValue,
  type ReportKindValue,
} from '@rallvo/shared';
import type { ParticipantInfo, StatementRow } from './statement';

export interface MemberRow {
  id: string;
  displayName: string;
  status: string;
  role?: MemberRoleValue;
}

export interface ReportRow {
  id: string;
  seq: bigint;
  childId: string;
  memberId: string | null;
  kind: ReportKindValue;
  place: string | null;
  observedAt: Date | null;
  tappedAt: Date;
  receivedAt: Date;
  late: boolean;
  questionId: string | null;
}

export interface ReplyRow {
  id: string;
  seq: bigint;
  questionId: string;
  memberId: string | null;
  kind: ReplyKindValue;
  reportId: string | null;
  tappedAt: Date;
  receivedAt: Date;
  late: boolean;
  question: { childId: string };
}

export function participantMap(
  organizerName: string,
  members: MemberRow[],
): Map<string, ParticipantInfo> {
  const participants = new Map<string, ParticipantInfo>();
  participants.set(ORGANIZER_PARTICIPANT_ID, {
    participantId: ORGANIZER_PARTICIPANT_ID,
    displayName: organizerName,
    current: true,
  });
  for (const m of members) {
    participants.set(m.id, {
      participantId: m.id,
      displayName: m.displayName,
      current: m.status === 'approved',
      role: m.role ?? 'guest',
    });
  }
  return participants;
}

/** A whereabouts reply also wrote a report; only reply rows with no report count on their own. */
export function statementRows(reports: ReportRow[], replies: ReplyRow[]): StatementRow[] {
  return [
    ...reports.map((r): StatementRow => ({
      id: r.id,
      seq: r.seq,
      source: 'report',
      participantId: r.memberId ?? ORGANIZER_PARTICIPANT_ID,
      childId: r.childId,
      kind: r.kind,
      place: r.place,
      observedAt: r.observedAt,
      tappedAt: r.tappedAt,
      receivedAt: r.receivedAt,
      late: r.late,
      questionId: r.questionId,
    })),
    ...replies
      .filter((r) => r.reportId === null)
      .map((r): StatementRow => ({
        id: r.id,
        seq: r.seq,
        source: 'reply',
        participantId: r.memberId ?? ORGANIZER_PARTICIPANT_ID,
        childId: r.question.childId,
        kind: r.kind,
        place: null,
        observedAt: null,
        tappedAt: r.tappedAt,
        receivedAt: r.receivedAt,
        late: r.late,
        questionId: r.questionId,
      })),
  ];
}

/** Members by approval time, then id: the order of `people` and `asked`. */
export function sortedMembers<T extends { id: string; decidedAt: Date | null }>(rows: T[]): T[] {
  return [...rows].sort(
    (a, b) =>
      (a.decidedAt?.getTime() ?? 0) - (b.decidedAt?.getTime() ?? 0) || (a.id < b.id ? -1 : 1),
  );
}
