import type { CoordinationResponse } from '@rallvo/shared';
import type { ApiCall } from '@/lib/coordination-api';

/** What every card needs from the dashboard: who is looking, when it is, and how to write. */
export interface CoordinationCtx {
  call: ApiCall;
  outingId: string;
  viewerId: string;
  /** Server time in ms. */
  now: number;
  /** False when the outing is closed: the dashboard is read-only. */
  canAct: boolean;
  /** Applies a write's response and announces `message` to screen readers. */
  apply(response: CoordinationResponse, message: string): void;
  /** Scrolls to and expands a question. */
  openQuestion(questionId: string): void;
}
