import type { DisputeStatus as ProviderDisputeStatus } from '../../integrations/stripe/dto/provider-event.dto';

/**
 * Stripe's dispute status as our `none | open | won | lost`. `warning_closed` and `prevented` end
 * without a chargeback loss. Everything else, including a status this SDK does not know, stays open.
 */
export function toDisputeStatus(status: ProviderDisputeStatus): 'open' | 'won' | 'lost' {
  if (status === 'lost') return 'lost';
  if (status === 'won' || status === 'warning_closed' || status === 'prevented') return 'won';
  return 'open';
}
