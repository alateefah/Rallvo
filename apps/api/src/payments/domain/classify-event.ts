export type EventClass = 'ours' | 'ignored_foreign' | 'unmatched';

export interface ResolvedEvent {
  /** The Payment the event belongs to, or null when none was found. */
  payment: unknown;
  /** `metadata.appEnv` from the session or PaymentIntent; null when there is no Rallvo metadata. */
  appEnv: string | null;
}

/**
 * Decides whether an event is ours, runs after the Payment is resolved and before any fulfillment.
 * Only an event that is positively not ours is ignored; one that should be ours but cannot be
 * matched yet is `unmatched`, so the webhook answers 500 and Stripe retries it.
 */
export function classifyEvent(
  event: { livemode: boolean },
  resolved: ResolvedEvent,
  appEnv: string,
): EventClass {
  if (event.livemode !== (appEnv === 'production')) return 'ignored_foreign';
  if (resolved.appEnv !== appEnv) return 'ignored_foreign';
  return resolved.payment === null ? 'unmatched' : 'ours';
}
