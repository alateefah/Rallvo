import type { JoinResponse } from '@rallvo/shared';

export interface JoinResult {
  response: JoinResponse;
  /** The new session's raw token and cookie lifetime; null when the device already had a session. */
  session: { raw: string; maxAgeMs: number } | null;
}
