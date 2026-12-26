import type { CoordinationResponse } from '@rallvo/shared';
import type { ApiCall } from '@/lib/coordination-api';
import type { OutboxItem } from '@/lib/outbox';

/** What every card needs from the dashboard: who is looking, when it is, and how to write. */
export interface CoordinationCtx {
  call: ApiCall;
  outingId: string;
  viewerId: string;
  /** Server time in ms. */
  now: number;
  /** False when the outing is closed: the dashboard is read-only. */
  canAct: boolean;
  /** True while the board is open, or closed only because the outing ended: alerts can still be closed. */
  canCloseAlerts: boolean;
  /** Counts successful reads (polls); a "Sent" line clears when it changes. */
  reads: number;
  /** Applies a write's response and announces `message` to screen readers. */
  apply(response: CoordinationResponse, message: string): void;
  /** Scrolls to and expands a question. */
  openQuestion(questionId: string): void;
  /** The server's switch for urgent alerts: false hides every alert button. */
  alertsEnabled: boolean;
  /** The browser says it is offline. */
  offline: boolean;
  /** The id of the open alert about this child, or null. */
  openAlertId(childId: string): string | null;
  /**
   * Whether the newest accepted response says this child has an open alert. Unlike `openAlertId`
   * it is read at call time, so a write that is already in flight sees an alert that opened since.
   */
  hasOpenAlertNow(childId: string): boolean;
  /** Scrolls to an alert card. */
  goToAlert(alertId: string): void;
  /** Puts a report or reply that failed without an answer on the waiting list. */
  enqueue(item: OutboxItem): void;
}
