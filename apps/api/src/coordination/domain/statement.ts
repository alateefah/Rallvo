import type {
  AlertResponseKindValue,
  AlertStatusValue,
  MemberRoleValue,
  QuestionStatusValue,
  ReplyKindValue,
  ReportKindValue,
  UpdateReplyKindValue,
  UpdateStatusValue,
} from '@rallvo/shared';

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
  /** Defaults to guest; the organizer id is always the organizer. */
  role?: MemberRoleValue;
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
  /** Shown only in question views, never in child views. */
  note?: string | null;
}

export interface ReminderInput {
  participantId: string;
  sentAt: Date;
  recipientCount: number;
}

/** A group update. `postedById` / `closedById` use ORGANIZER_PARTICIPANT_ID for the organizer. */
export interface UpdateRow {
  id: string;
  seq: bigint;
  postedById: string;
  text: string;
  tappedAt: Date;
  receivedAt: Date;
  late: boolean;
  status: UpdateStatusValue;
  closedAt: Date | null;
  closedById: string | null;
}

export interface UpdateReplyRow {
  id: string;
  seq: bigint;
  updateId: string;
  participantId: string;
  kind: UpdateReplyKindValue;
  note: string | null;
  tappedAt: Date;
  receivedAt: Date;
  late: boolean;
}

/** Activity-feed input rows: plain shapes the service maps Prisma rows onto. */
export interface ActivityReportRow {
  id: string;
  seq: bigint;
  participantId: string;
  childId: string;
  kind: ReportKindValue;
  place: string | null;
  observedAt: Date | null;
  tappedAt: Date;
  receivedAt: Date;
  late: boolean;
}

export interface ActivityQuestionReplyRow {
  id: string;
  seq: bigint;
  questionId: string;
  participantId: string;
  kind: ReplyKindValue;
  note: string | null;
  /** Set when the reply also wrote a report: the feed shows that report once. */
  reportId: string | null;
  tappedAt: Date;
  receivedAt: Date;
  late: boolean;
}

export interface ActivityReminderRow {
  id: string;
  questionId: string;
  participantId: string;
  sentAt: Date;
  recipientCount: number;
}

export interface ActivityAlertRow {
  id: string;
  childId: string;
  raisedById: string;
  note: string | null;
  status: AlertStatusValue;
  tappedAt: Date;
  receivedAt: Date;
  late: boolean;
  closedAt: Date | null;
  closedById: string | null;
}

export interface ActivityAlertResponseRow {
  id: string;
  seq: bigint;
  alertId: string;
  participantId: string;
  kind: AlertResponseKindValue;
  note: string | null;
  /** Set when the response also wrote a report: the feed shows that report once. */
  reportId: string | null;
  tappedAt: Date;
  receivedAt: Date;
  late: boolean;
}
