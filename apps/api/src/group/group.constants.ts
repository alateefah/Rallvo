import { THROTTLER_EMAIL, THROTTLER_IP } from '../common/rate-limit/rate-limit.constants';

/** A guest cookie still resolves (status read only) for this long after the outing ends. */
export const GUEST_GRACE_MS = 24 * 60 * 60 * 1000;

/** Per-route overrides of both global throttlers (the `email` one falls back to the IP here). */
export const JOIN_THROTTLE = {
  [THROTTLER_IP]: { limit: 30, ttl: 15 * 60 * 1000 },
  [THROTTLER_EMAIL]: { limit: 30, ttl: 15 * 60 * 1000 },
};
export const PREVIEW_THROTTLE = {
  [THROTTLER_IP]: { limit: 60, ttl: 15 * 60 * 1000 },
  [THROTTLER_EMAIL]: { limit: 60, ttl: 15 * 60 * 1000 },
};
