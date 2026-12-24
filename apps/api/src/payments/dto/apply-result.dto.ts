export type EventOutcome =
  'applied' | 'ignored_out_of_order' | 'ignored_foreign' | 'ignored_unhandled';

/** What one webhook transaction did. `granted` is set when it created an entitlement. */
export interface ApplyResult {
  outcome: EventOutcome;
  granted?: { outingId: string; paymentId: string };
}
