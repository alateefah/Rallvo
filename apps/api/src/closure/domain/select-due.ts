import {
  CLOSING_WARNING_MINUTES,
  FEEDBACK_COMMENT_RETENTION_DAYS,
  REPORT_WINDOW_HOURS,
} from '@rallvo/shared';
import { CLOSURE_BATCH_LIMIT, PURGE_BATCH_LIMIT } from '../closure.constants';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Plain filters: the timer passes them to Prisma, the specs check them as data. */
export interface DueQuery {
  where: Record<string, unknown>;
  orderBy: Record<string, unknown> | Record<string, unknown>[];
  take: number;
}

/**
 * Back-off for outings the sweep keeps failing on: never-failed ones first, then the one that
 * failed longest ago, each group oldest first. A permanently failing outing therefore cannot hold
 * a batch slot ahead of healthy ones on every tick.
 */
const backOffOrder = (oldestBy: 'endsAt' | 'closedAt') => [
  { sweepFailedAt: { sort: 'asc', nulls: 'first' } },
  { [oldestBy]: 'asc' },
];

export const dueForWarning = (now: Date): DueQuery => ({
  where: {
    closedAt: null,
    closingWarnedAt: null,
    status: { notIn: ['completed', 'canceled'] },
    entitlement: { is: { revokedAt: null, suspendedAt: null } },
    endsAt: {
      gt: now,
      lte: new Date(now.getTime() + CLOSING_WARNING_MINUTES * MINUTE),
    },
  },
  orderBy: { endsAt: 'asc' },
  take: CLOSURE_BATCH_LIMIT,
});

export const dueForClosure = (now: Date): DueQuery => ({
  where: {
    closedAt: null,
    status: { not: 'canceled' },
    entitlement: { isNot: null },
    endsAt: { lte: now },
  },
  orderBy: backOffOrder('endsAt'),
  take: CLOSURE_BATCH_LIMIT,
});

export const dueForPurge = (now: Date): DueQuery => ({
  where: {
    purgedAt: null,
    // Window over, or deleted early (an early purge that ended incomplete retries at once).
    OR: [
      { closedAt: { lte: new Date(now.getTime() - REPORT_WINDOW_HOURS * HOUR) } },
      { closedAt: { not: null }, reportDeletedEarly: true },
    ],
  },
  orderBy: backOffOrder('closedAt'),
  take: PURGE_BATCH_LIMIT,
});

/** Feedback comments written before this (`commentWrittenAt`) are cleared. */
export const feedbackCommentCutoff = (now: Date): Date =>
  new Date(now.getTime() - FEEDBACK_COMMENT_RETENTION_DAYS * DAY);

export interface WarnCheckInput {
  status: string;
  startsAt: Date;
  endsAt: Date;
  closedAt: Date | null;
  closingWarnedAt: Date | null;
  entitlement: { suspendedAt: Date | null; revokedAt: Date | null } | null;
}

/**
 * Whether the one-time 15-minute warning is due: paid, open, not yet warned, now in
 * `[endsAt - 15 min, endsAt)`, and the outing is at least 15 minutes long (a shorter one is never
 * warned by push). Re-checked under the outing lock before the claim.
 */
export function isWarningDue(outing: WarnCheckInput, now: Date): boolean {
  const lead = CLOSING_WARNING_MINUTES * MINUTE;
  const t = now.getTime();
  const ends = outing.endsAt.getTime();
  return (
    outing.status !== 'completed' &&
    outing.status !== 'canceled' &&
    outing.closedAt === null &&
    outing.closingWarnedAt === null &&
    outing.entitlement !== null &&
    !outing.entitlement.suspendedAt &&
    !outing.entitlement.revokedAt &&
    ends - outing.startsAt.getTime() >= lead &&
    t >= ends - lead &&
    t < ends
  );
}
