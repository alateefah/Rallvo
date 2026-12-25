export type PushOutcome = 'sent' | 'gone' | 'failed';

export interface PushAttempt {
  outcome: PushOutcome;
  statusCode: number | null;
}
