import { ApiError, apiFetch } from './api';
import type { ApiCall } from './group-api';
import type { PushSubscriptionFields } from './push-client';

export type NotifyWho = 'guest' | 'organizer';

/**
 * A guest has no organizer session, so a 401 must not read as "signed out": it becomes a
 * plain failure and the generic message shows (same rule as the co-organizer's calls).
 */
export const guestApiCall: ApiCall = async (path, init) => {
  try {
    return await apiFetch(path, init);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      throw new ApiError(500, e.message, e.code, e.field);
    }
    throw e;
  }
};

/** The four readiness calls for one person on one outing. Each resolves on 204. */
export function notificationsApi(who: NotifyWho, outingId: string, call: ApiCall) {
  const base =
    who === 'guest'
      ? `/guest/outings/${encodeURIComponent(outingId)}/notifications`
      : `/outings/${encodeURIComponent(outingId)}/notifications`;
  return {
    save: (sub: PushSubscriptionFields) =>
      call<void>(`${base}/subscription`, {
        method: 'PUT',
        body: JSON.stringify({
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        }),
      }),
    test: () => call<void>(`${base}/test`, { method: 'POST' }),
    confirm: () => call<void>(`${base}/confirm`, { method: 'POST' }),
    unavailable: () => call<void>(`${base}/unavailable`, { method: 'POST' }),
  };
}
