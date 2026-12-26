import {
  PENDING_DELIVERY_MINUTES,
  type AlertLastSeen,
  type NotificationState,
} from '@rallvo/shared';
import { newestFirst, participantRef } from './child-status';
import type { ParticipantInfo, StatementRow } from './statement';
import { isFresh } from './timing';

const MINUTE_MS = 60_000;

export interface DeliveryStateRow {
  state: 'pending' | 'sent' | 'failed';
  sentAt: Date | null;
  deviceAt: Date | null;
  createdAt: Date;
}

/** The best of a person's delivery rows: device > sent > pending (under 2 min) > failed. */
export function notificationSummary(
  rows: DeliveryStateRow[],
  now: Date,
): { state: NotificationState; at: string | null } {
  if (rows.length === 0) return { state: 'not_set_up', at: null };
  const device = rows.filter((r) => r.deviceAt);
  if (device.length > 0) {
    const first = device.reduce((a, b) => (a.deviceAt! <= b.deviceAt! ? a : b));
    return { state: 'device', at: first.deviceAt!.toISOString() };
  }
  const sent = rows.filter((r) => r.state === 'sent');
  if (sent.length > 0) {
    const times = sent.map((r) => (r.sentAt ?? r.createdAt).getTime());
    return { state: 'sent', at: new Date(Math.min(...times)).toISOString() };
  }
  const waiting = rows.some(
    (r) =>
      r.state === 'pending' &&
      now.getTime() - r.createdAt.getTime() < PENDING_DELIVERY_MINUTES * MINUTE_MS,
  );
  if (waiting) return { state: 'pending', at: null };
  return { state: 'failed', at: null };
}

/**
 * The viewer's own current statement is a fresh with_me received after the alert and tapped no
 * earlier than the alert (a tap made before the alert, delivered late, does not count).
 */
export function canConfirmReunion(
  rows: StatementRow[],
  viewerId: string,
  alertReceivedAt: Date,
  alertTappedAt: Date,
  now: Date,
  participants: Map<string, ParticipantInfo>,
): boolean {
  if (!participants.get(viewerId)?.current) return false;
  const mine = rows.filter((r) => r.participantId === viewerId).sort(newestFirst)[0];
  if (!mine) return false;
  return (
    mine.kind === 'with_me' &&
    isFresh(mine.tappedAt, now) &&
    mine.receivedAt.getTime() > alertReceivedAt.getTime() &&
    mine.tappedAt.getTime() >= alertTappedAt.getTime()
  );
}

/** The time a sighting shows: when it was seen for saw_earlier, else when it was tapped. */
function displayedAt(row: StatementRow): Date {
  return row.kind === 'saw_earlier' && row.observedAt ? row.observedAt : row.tappedAt;
}

/** The child's newest sighting by anyone (left included), by the time shown; ties go to the later receipt. */
export function lastSeen(
  rows: StatementRow[],
  participants: Map<string, ParticipantInfo>,
): AlertLastSeen | null {
  const row = rows
    .filter((r) => r.kind === 'with_me' || r.kind === 'can_see' || r.kind === 'saw_earlier')
    .sort((a, b) => displayedAt(b).getTime() - displayedAt(a).getTime() || newestFirst(a, b))[0];
  if (!row) return null;
  return {
    kind: row.kind as AlertLastSeen['kind'],
    place: row.place,
    at: displayedAt(row).toISOString(),
    by: participantRef(participants, row.participantId),
  };
}
