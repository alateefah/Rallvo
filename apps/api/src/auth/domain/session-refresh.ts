export const SESSION_LIFETIME_MS = 14 * 24 * 60 * 60 * 1000;
export const SESSION_REFRESH_INTERVAL_MS = 60 * 60 * 1000;
export const SIGN_IN_TOKEN_LIFETIME_MS = 15 * 60 * 1000;

/** The session's expiry slides forward at most once an hour. */
export function shouldRefreshSession(lastSeenAt: Date, now: Date): boolean {
  return now.getTime() - lastSeenAt.getTime() >= SESSION_REFRESH_INTERVAL_MS;
}
