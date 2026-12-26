/**
 * What cleanup deletes for one outing, in foreign-key-safe order (children before parents).
 * `Member.invitationId` has no cascade, so members go before invitations. `Outing`, `Payment`,
 * `Refund`, `Entitlement` and `ProcessedWebhookEvent` are never in this list.
 */
export const PURGE_TABLES = [
  'alertDelivery',
  'alertRecipient',
  'alertResponse',
  'urgentAlert',
  'questionReminder',
  'questionReply',
  'whereaboutsQuestion',
  'childReport',
  'updateReply',
  'groupUpdate',
  'clientTap',
  'pushSubscription',
  'guestSession',
  'child',
  'member',
  'invitation',
] as const;

export type PurgeTable = (typeof PURGE_TABLES)[number];
export type PurgeCounts = Record<PurgeTable, number>;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * The neutral replacement for the outing's free-text name: "Outing on 27 Dec", the start date in
 * the outing's own time zone. Month names come from a fixed table, because ICU's short month
 * differs by version and locale ("Sept", "Sep.").
 */
export function neutralOutingName(startsAt: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    day: 'numeric',
    month: 'numeric',
  }).formatToParts(startsAt);
  const day = parts.find((p) => p.type === 'day')?.value ?? '';
  const month = Number(parts.find((p) => p.type === 'month')?.value ?? '1');
  return `Outing on ${Number(day)} ${MONTHS[month - 1]}`;
}

export const emptyCounts = (): PurgeCounts =>
  Object.fromEntries(PURGE_TABLES.map((t) => [t, 0])) as PurgeCounts;
