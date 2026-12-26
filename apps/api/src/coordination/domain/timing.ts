import { FRESH_MINUTES } from '@rallvo/shared';

const MINUTE_MS = 60_000;
const MAX_ELAPSED_MS = 30 * MINUTE_MS;
const LATE_AFTER_MS = 2 * MINUTE_MS;

/** The tap time is the server receive time minus the (clamped) time the phone held the tap. */
export function tapTiming(receivedAt: Date, elapsedMs: number): { tappedAt: Date; late: boolean } {
  const elapsed = Math.min(Math.max(elapsedMs, 0), MAX_ELAPSED_MS);
  return { tappedAt: new Date(receivedAt.getTime() - elapsed), late: elapsed >= LATE_AFTER_MS };
}

export function observedAt(tappedAt: Date, minutesAgo: number | undefined): Date | null {
  if (minutesAgo === undefined) return null;
  return new Date(tappedAt.getTime() - minutesAgo * MINUTE_MS);
}

export function isFresh(at: Date, now: Date): boolean {
  return now.getTime() - at.getTime() < FRESH_MINUTES * MINUTE_MS;
}
