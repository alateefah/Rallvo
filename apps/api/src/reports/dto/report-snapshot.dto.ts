import type { AgeRangeValue } from '@rallvo/shared';

/** Plain data read inside the report transaction; `buildReport` turns it into an `OutingReport`. */
export interface SnapshotMember {
  id: string;
  displayName: string;
  role: 'guest' | 'co_organizer';
  status: 'pending' | 'approved' | 'declined' | 'removed' | 'left';
}

export interface SnapshotChild {
  id: string;
  name: string;
  ageRange: AgeRangeValue | null;
  guardianMemberId: string | null;
}

export interface SnapshotReport {
  id: string;
  childId: string;
  /** Null = the organizer. */
  memberId: string | null;
  kind: 'with_me' | 'can_see' | 'saw_earlier' | 'no_longer';
  place: string | null;
  tappedAt: Date | null;
  receivedAt: Date;
  late: boolean;
  /** Set when a question reply wrote this report. */
  questionId: string | null;
  /** Set when an alert response wrote this report. */
  alertId: string | null;
}

export interface SnapshotReply {
  id: string;
  memberId: string | null;
  kind: 'with_me' | 'can_see' | 'saw_earlier' | 'not_with_me' | 'checking' | 'unable';
  /** Set when the reply also wrote a report (which then carries the place). */
  reportId: string | null;
  note: string | null;
  tappedAt: Date | null;
  receivedAt: Date;
  late: boolean;
}

export interface SnapshotReminder {
  id: string;
  sentByMemberId: string | null;
  sentAt: Date;
  recipientCount: number;
}

export interface SnapshotQuestion {
  id: string;
  childId: string;
  askedByMemberId: string | null;
  text: string | null;
  status: 'open' | 'resolved' | 'unresolved' | 'canceled';
  createdAt: Date;
  closedAt: Date | null;
  closedByMemberId: string | null;
  closedByOrganizer: boolean;
  sortedWith: string | null;
  replies: SnapshotReply[];
  reminders: SnapshotReminder[];
}

export interface SnapshotAlertResponse {
  id: string;
  memberId: string | null;
  kind: 'acknowledge' | 'checking' | 'can_see' | 'saw_earlier' | 'with_child' | 'staff_contacted';
  place: string | null;
  note: string | null;
  tappedAt: Date | null;
  receivedAt: Date;
  late: boolean;
}

export interface SnapshotAlert {
  id: string;
  childId: string;
  raisedByMemberId: string | null;
  note: string | null;
  status: 'open' | 'reunited' | 'mistaken' | 'unresolved';
  tappedAt: Date | null;
  receivedAt: Date;
  late: boolean;
  closedAt: Date | null;
  closedByMemberId: string | null;
  closedByOrganizer: boolean;
  reunitedWith: string | null;
  responses: SnapshotAlertResponse[];
}

export interface SnapshotUpdateReply {
  id: string;
  memberId: string | null;
  kind: 'in' | 'not_me' | 'on_my_way' | 'at_meeting_point';
  note: string | null;
  tappedAt: Date;
  receivedAt: Date;
  late: boolean;
}

export interface SnapshotUpdate {
  id: string;
  /** Null = the organizer. */
  postedByMemberId: string | null;
  text: string;
  status: 'open' | 'replaced' | 'closed';
  tappedAt: Date;
  receivedAt: Date;
  late: boolean;
  closedAt: Date | null;
  closedByMemberId: string | null;
  closedByOrganizer: boolean;
  replies: SnapshotUpdateReply[];
}

export interface ReportSnapshot {
  outing: {
    name: string;
    timeZone: string;
    startsAt: Date;
    endsAt: Date;
    endedAt: Date | null;
    closedAt: Date;
  };
  organizerName: string;
  members: SnapshotMember[];
  children: SnapshotChild[];
  reports: SnapshotReport[];
  questions: SnapshotQuestion[];
  alerts: SnapshotAlert[];
  updates: SnapshotUpdate[];
}
