import {
  ORGANIZER_PARTICIPANT_ID,
  type AlertOutcomeValue,
  type AlertPerson,
  type AlertResponseKindValue,
  type AlertResponseView,
  type AlertStatusValue,
  type AlertTimelineEntry,
  type AlertView,
  type ParticipantRef,
} from '@rallvo/shared';
import { canConfirmReunion, lastSeen, notificationSummary } from './alert-delivery';
import { newestFirst, participantRef } from './child-status';
import type { ParticipantInfo, StatementRow } from './statement';

export interface AlertRow {
  id: string;
  childId: string;
  /** null = the organizer. */
  raisedByMemberId: string | null;
  note: string | null;
  questionId: string | null;
  status: AlertStatusValue;
  tappedAt: Date;
  receivedAt: Date;
  late: boolean;
  closedAt: Date | null;
  closedByMemberId: string | null;
  closedByOrganizer: boolean;
  reunitedWith: string | null;
}

export interface AlertResponseRow {
  id: string;
  seq: bigint;
  /** null = the organizer. */
  memberId: string | null;
  kind: AlertResponseKindValue;
  place: string | null;
  observedAt: Date | null;
  note: string | null;
  tappedAt: Date;
  receivedAt: Date;
  late: boolean;
}

export interface AlertRecipientRow {
  memberId: string | null;
}

export interface AlertDeliveryRow {
  memberId: string | null;
  state: 'pending' | 'sent' | 'failed';
  sentAt: Date | null;
  deviceAt: Date | null;
  createdAt: Date;
}

export interface AlertViewInput {
  alert: AlertRow;
  childName: string;
  responses: AlertResponseRow[];
  recipients: AlertRecipientRow[];
  deliveries: AlertDeliveryRow[];
  /** Statement rows for the alert's child. */
  statements: StatementRow[];
  participants: Map<string, ParticipantInfo>;
  viewerId: string;
  viewerIsManager: boolean;
}

const pid = (memberId: string | null): string => memberId ?? ORGANIZER_PARTICIPANT_ID;

export function alertView(input: AlertViewInput, now: Date): AlertView {
  const { alert, participants, viewerId } = input;
  const ref = (id: string): ParticipantRef => participantRef(participants, id);
  const raiserId = pid(alert.raisedByMemberId);

  const responseView = (r: AlertResponseRow): AlertResponseView => ({
    id: r.id,
    by: ref(pid(r.memberId)),
    kind: r.kind,
    place: r.place,
    observedAt: r.observedAt ? r.observedAt.toISOString() : null,
    note: r.note,
    at: r.tappedAt.toISOString(),
    receivedAt: r.receivedAt.toISOString(),
    late: r.late,
  });

  const newest = new Map<string, AlertResponseRow>();
  for (const r of input.responses) {
    const id = pid(r.memberId);
    const prev = newest.get(id);
    if (!prev || newestFirst(r, prev) < 0) newest.set(id, r);
  }

  const askedIds = [...participants.values()]
    .filter((p) => p.current && p.participantId !== raiserId)
    .map((p) => p.participantId);
  const leftResponders = [...newest.keys()].filter(
    (id) => !askedIds.includes(id) && id !== raiserId && !participants.get(id)?.current,
  );

  const recipientIds = new Set(input.recipients.map((r) => pid(r.memberId)));
  const person = (id: string): AlertPerson => {
    const r = newest.get(id);
    let notification: AlertPerson['notification'] = null;
    if (input.viewerIsManager && recipientIds.has(id)) {
      notification = notificationSummary(
        input.deliveries.filter((d) => pid(d.memberId) === id),
        now,
      );
    }
    return { by: ref(id), latest: r ? responseView(r) : null, notification };
  };
  const people = [...askedIds, ...leftResponders].map(person);
  const askedPeople = askedIds.map(person);

  const entries: { time: number; entry: AlertTimelineEntry }[] = [
    {
      time: alert.receivedAt.getTime(),
      entry: {
        kind: 'raised',
        at: alert.receivedAt.toISOString(),
        by: ref(raiserId),
        note: alert.note,
      },
    },
    ...input.responses.map((r) => ({
      time: r.receivedAt.getTime(),
      entry: {
        kind: 'response' as const,
        at: r.receivedAt.toISOString(),
        by: ref(pid(r.memberId)),
        response: responseView(r),
      },
    })),
  ];
  const closer = alert.closedByOrganizer ? ORGANIZER_PARTICIPANT_ID : alert.closedByMemberId;
  if (alert.status !== 'open' && alert.closedAt && closer) {
    entries.push({
      time: alert.closedAt.getTime(),
      entry: {
        kind: 'closed',
        at: alert.closedAt.toISOString(),
        by: ref(closer),
        outcome: alert.status as AlertOutcomeValue,
        reunitedWith: alert.reunitedWith,
      },
    });
  }
  const timeline = entries.sort((a, b) => a.time - b.time).map((e) => e.entry);

  const open = alert.status === 'open';
  return {
    id: alert.id,
    childId: alert.childId,
    childName: input.childName,
    raisedBy: ref(raiserId),
    note: alert.note,
    questionId: alert.questionId,
    status: alert.status,
    at: alert.tappedAt.toISOString(),
    receivedAt: alert.receivedAt.toISOString(),
    late: alert.late,
    closedAt: alert.closedAt ? alert.closedAt.toISOString() : null,
    closedBy: alert.status !== 'open' && closer ? ref(closer) : null,
    reunitedWith: alert.reunitedWith,
    lastSeen: lastSeen(input.statements, participants),
    people,
    respondedCount: askedPeople.filter((p) => p.latest).length,
    askedCount: askedPeople.length,
    viewerCanClose: open && (viewerId === raiserId || input.viewerIsManager),
    canConfirmReunion:
      open &&
      canConfirmReunion(
        input.statements,
        viewerId,
        alert.receivedAt,
        alert.tappedAt,
        now,
        participants,
      ),
    timeline,
  };
}

/** Open first (newest first by receivedAt), then closed by closedAt newest first. */
export function alertOrder(
  a: { status: AlertStatusValue; receivedAt: Date; closedAt: Date | null },
  b: { status: AlertStatusValue; receivedAt: Date; closedAt: Date | null },
): number {
  const aOpen = a.status === 'open';
  const bOpen = b.status === 'open';
  if (aOpen !== bOpen) return aOpen ? -1 : 1;
  if (aOpen) return b.receivedAt.getTime() - a.receivedAt.getTime();
  return (b.closedAt?.getTime() ?? 0) - (a.closedAt?.getTime() ?? 0);
}
