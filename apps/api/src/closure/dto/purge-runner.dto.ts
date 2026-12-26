/** `incomplete`: deletes committed but the verification found rows left; `purgedAt` stays null. */
export type PurgeOutcome = 'purged' | 'not_due' | 'already' | 'incomplete';

/** Deletes one outing's group data in its own transaction. Idempotent. */
export interface PurgeRunner {
  purgeOuting(outingId: string, now: Date, options: { early: boolean }): Promise<PurgeOutcome>;
}
