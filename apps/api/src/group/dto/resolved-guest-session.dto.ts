import type { Member } from '@rallvo/database';

export interface ResolvedGuestSession {
  sessionId: string;
  member: Member;
  /** True once the session's expiresAt has passed (still resolvable for the 24 h grace). */
  expired: boolean;
}
