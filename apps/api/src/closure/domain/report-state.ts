import { REPORT_WINDOW_HOURS, type ReportState } from '@rallvo/shared';

export interface ReportStateInput {
  status: string;
  closedAt: Date | null;
  purgedAt: Date | null;
  /** The organizer deleted the report early; unreachable at once, even while the purge retries. */
  reportDeletedEarly?: boolean;
  /** An Entitlement row exists (it outlives a refund), so the outing was paid for and opened. */
  hasEntitlement: boolean;
}

const WINDOW_MS = REPORT_WINDOW_HOURS * 3_600_000;

/** End of the report window, or null while the outing is open. */
export function reportAvailableUntil(closedAt: Date | null): Date | null {
  return closedAt ? new Date(closedAt.getTime() + WINDOW_MS) : null;
}

/** The report's state: separate from the outing's. The window is [closedAt, closedAt + 24 h). */
export function reportState(outing: ReportStateInput, now: Date): ReportState {
  if (outing.purgedAt || outing.reportDeletedEarly) return 'deleted';
  if (
    outing.status === 'draft' ||
    outing.status === 'payment_pending' ||
    outing.status === 'canceled'
  ) {
    return 'none';
  }
  if (!outing.hasEntitlement) return 'none';
  if (!outing.closedAt) return 'pending';
  return now.getTime() < outing.closedAt.getTime() + WINDOW_MS ? 'available' : 'deleted';
}
