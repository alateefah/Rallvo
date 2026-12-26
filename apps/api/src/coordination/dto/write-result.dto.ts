import type { CoordinationResponse } from '@rallvo/shared';
import type { Prisma } from '@rallvo/database';
import type { AlertPush } from './alert-push-kind.dto';
import type { Participant } from './participant.dto';

export interface WriteResult {
  status: 200 | 201;
  body: CoordinationResponse;
  /** Participant ids to push to; set only when a write created something to announce. */
  pushRecipients?: string[];
  /** Set only when an alert was actually created (with deliveries) or actually closed. */
  push?: AlertPush;
}

/** The one log line for a committed write: never names, places, text or child ids. */
export interface WriteLog {
  event:
    | 'coordination.report'
    | 'coordination.question'
    | 'coordination.reply'
    | 'coordination.reminder'
    | 'coordination.closed'
    | 'alert.raised'
    | 'alert.response'
    | 'alert.closed';
  kind?: string;
}

/** What a write's callback reports back to `writeTx`. `log` is set only when it wrote a row. */
export interface WriteOutcome {
  status: 200 | 201;
  pushRecipients?: string[];
  push?: AlertPush;
  log?: WriteLog;
}

/** A rate limiter keyed `<outingId>:<participantId>`. */
export interface Limiter {
  tryConsume(key: string, now: Date): boolean;
}

/** Optional hooks for `CoordinationService.writeTx`. */
export interface WriteOptions {
  /**
   * Runs after the replay check and before the limiter. Returning an outcome ends the write
   * early (nothing recorded, no limiter use); returning null carries on.
   */
  preCheck?: (
    tx: Prisma.TransactionClient,
    now: Date,
    me: Participant,
  ) => Promise<WriteOutcome | null>;
  /**
   * Lets the write run after the outing has ended (only that: unpaid and suspended passes still
   * close it). Used only by closing an alert, so an open alert is never stuck.
   */
  allowEnded?: boolean;
  /** Picks the limiter for this write (default: the Phase 3 ActionLimiter). */
  pickLimiter?: (tx: Prisma.TransactionClient, me: Participant) => Promise<Limiter>;
}
