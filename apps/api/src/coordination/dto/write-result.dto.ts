import type { CoordinationResponse } from '@rallvo/shared';

export interface WriteResult {
  status: 200 | 201;
  body: CoordinationResponse;
  /** Participant ids to push to; set only when `ask` created a question. */
  pushRecipients?: string[];
}

/** The one log line for a committed write: never names, places, text or child ids. */
export interface WriteLog {
  event:
    | 'coordination.report'
    | 'coordination.question'
    | 'coordination.reply'
    | 'coordination.reminder'
    | 'coordination.closed';
  kind?: string;
}

/** What a write's callback reports back to `writeTx`. `log` is set only when it wrote a row. */
export interface WriteOutcome {
  status: 200 | 201;
  pushRecipients?: string[];
  log?: WriteLog;
}
