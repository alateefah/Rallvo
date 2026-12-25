import type { NotificationsSelf, NotifyStatusValue } from '@rallvo/shared';

export interface NotificationsSelfRow {
  status: NotifyStatusValue;
  confirmedAt: Date | null;
  subscription: { endpoint: string; testSentAt: Date | null } | null;
}

/** One person's own readiness. The endpoint is returned only to that person. */
export function toNotificationsSelf(
  row: NotificationsSelfRow,
  publicKey: string,
): NotificationsSelf {
  return {
    status: row.status,
    confirmedAt: row.confirmedAt ? row.confirmedAt.toISOString() : null,
    endpoint: row.subscription?.endpoint ?? null,
    testSent: row.subscription?.testSentAt != null,
    publicKey,
  };
}
