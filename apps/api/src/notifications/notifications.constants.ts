import { THROTTLER_EMAIL, THROTTLER_IP } from '../common/rate-limit/rate-limit.constants';

export const TEST_LIMIT = 5;
export const TEST_WINDOW_MS = 15 * 60 * 1000;

/** All notification routes: 30 per 15 minutes per IP, overriding both global throttlers. */
export const NOTIFY_THROTTLE = {
  [THROTTLER_IP]: { limit: 30, ttl: 15 * 60 * 1000 },
  [THROTTLER_EMAIL]: { limit: 30, ttl: 15 * 60 * 1000 },
};
