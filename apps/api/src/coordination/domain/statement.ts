import type { QuestionStatusValue, ReplyKindValue, ReportKindValue } from '@rallvo/shared';

/** A report, or a reply that wrote no report (a whereabouts reply counts once, as its report). */
export interface StatementRow {
  id: string;
  /** Insert order (shared sequence); breaks receivedAt ties. */
  seq: bigint;
  source: 'report' | 'reply';
  participantId: string;
  childId: string;
  kind: ReportKindValue | ReplyKindValue;
  place: string | null;
  observedAt: Date | null;
  tappedAt: Date;
  receivedAt: Date;
  late: boolean;
  questionId: string | null;
}

/** current = approved member or organizer. */
export interface ParticipantInfo {
  participantId: string;
  displayName: string;
  current: boolean;
}

export interface QuestionInput {
  id: string;
  childId: string;
  askedById: string;
  text: string | null;
  status: QuestionStatusValue;
  createdAt: Date;
  closedAt: Date | null;
  closedById: string | null;
  sortedWith: string | null;
}

export interface ReplyInput {
  id: string;
  seq: bigint;
  participantId: string;
  kind: ReplyKindValue;
  place: string | null;
  observedAt: Date | null;
  tappedAt: Date;
  receivedAt: Date;
  late: boolean;
  reportId: string | null;
}

export interface ReminderInput {
  participantId: string;
  sentAt: Date;
  recipientCount: number;
}
