import type { ReplyBody, ReportBody, UpdateReplyBody } from '@rallvo/shared';
import { URGENT_HELP } from './coordination';
import { tapAgeMs, type Tap } from './coordination-api';

/** A tap older than this is not sent: the server clamps `elapsedMs` at 30 minutes. */
export const OUTBOX_MAX_AGE_MS = 30 * 60_000;

/** A report or a reply that failed without an answer and is waiting to be sent again. */
export interface OutboxItem {
  id: string;
  kind: 'report' | 'reply' | 'update_reply';
  /** Null for an update reply: it is about no child, so it is never urgent. */
  childId: string | null;
  questionId: string | null;
  /** Set for `update_reply` only. */
  updateId?: string;
  body:
    | Omit<ReportBody, 'elapsedMs' | 'clientRef'>
    | Omit<ReplyBody, 'elapsedMs' | 'clientRef'>
    | Omit<UpdateReplyBody, 'elapsedMs' | 'clientRef'>;
  tap: Tap;
  /** e.g. "With me now · Mia · tapped 10:02". */
  label: string;
}

export type OutboxNoticeReason = 'too_old' | 'answered' | 'urgent';

/** Why an item left the waiting list without being sent. */
export interface OutboxNotice {
  id: string;
  label: string;
  reason: OutboxNoticeReason;
  message: string;
}

export const outboxKey = (outingId: string) => `rallvo:outbox:${outingId}`;

export const TOO_OLD_MESSAGE =
  "Couldn't confirm this was sent, and it's now more than 30 minutes old. Tap again if it's still true.";

export const URGENT_MESSAGE = `Couldn't confirm this was sent. There's an urgent alert for this child: tap again. ${URGENT_HELP}`;

/** "Not sent: " and the plain reason for an answered (4xx) failure. */
export function answeredMessage(code: string | undefined): string {
  switch (code) {
    case 'question_closed':
      return 'Not sent: the question was closed.';
    case 'group_closed':
      return 'Not sent: the group is closed.';
    case 'update_closed':
      return 'Not sent: that update was replaced or closed.';
    case 'not_with_child':
      return "Not sent: you weren't with them.";
    default:
      return "Not sent: Rallvo couldn't accept it.";
  }
}

export type OutboxAction = 'send' | 'drop_urgent' | 'drop_too_old';

/**
 * What to do with the oldest item. An urgent child wins over age: the person needs the alert
 * guidance more than the "too old" wording. Age is the larger of the monotonic and wall gaps.
 */
export function nextAction(
  item: OutboxItem,
  urgent: boolean,
  nowPerf = performance.now(),
  nowWall = Date.now(),
): OutboxAction {
  if (urgent) return 'drop_urgent';
  return tapAgeMs(item.tap, nowPerf, nowWall) > OUTBOX_MAX_AGE_MS ? 'drop_too_old' : 'send';
}

/** `tap.at` is not stored: the monotonic clock does not survive a reload. */
export function encodeOutbox(items: OutboxItem[]): string {
  return JSON.stringify(
    items.map(({ tap, ...rest }) => ({
      ...rest,
      tap: { clientRef: tap.clientRef, wall: tap.wall },
    })),
  );
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** One stored item, or null when it can't be read (an unknown kind, a missing field). */
function decodeItem(v: unknown): OutboxItem | null {
  if (!isObj(v) || !isObj(v.body) || !isObj(v.tap)) return null;
  const { id, kind, childId, questionId, updateId, label, body, tap } = v;
  if (typeof id !== 'string' || typeof label !== 'string') return null;
  if (kind !== 'report' && kind !== 'reply' && kind !== 'update_reply') return null;
  if (kind === 'update_reply') {
    if (childId !== null || typeof updateId !== 'string') return null;
  } else if (typeof childId !== 'string') {
    return null;
  }
  if (questionId !== null && typeof questionId !== 'string') return null;
  if (typeof tap.clientRef !== 'string' || typeof tap.wall !== 'number') return null;
  if (!Number.isFinite(tap.wall)) return null;
  return {
    id,
    kind,
    childId: childId as string | null,
    questionId: questionId ?? null,
    ...(kind === 'update_reply' ? { updateId: updateId as string } : {}),
    label,
    body: body as OutboxItem['body'],
    tap: { clientRef: tap.clientRef, at: NaN, wall: tap.wall },
  };
}

/**
 * Restores the list with `tap.at` = NaN. Storage that isn't a JSON list returns null (the caller
 * clears it); a single unreadable item is skipped so the others keep their place.
 */
export function decodeOutbox(raw: string | null): OutboxItem[] | null {
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed.map(decodeItem).filter((i): i is OutboxItem => i !== null);
  } catch {
    return null;
  }
}
