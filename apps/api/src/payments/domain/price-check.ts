import { GROUP_PASS } from '@rallvo/shared';
import type { PriceInfo } from '../../integrations/stripe/dto/checkout-session.dto';

/** The Stripe Price must be exactly the Group Pass, and belong to the mode this environment runs in. */
export function isExpectedPrice(price: PriceInfo, livemode: boolean): boolean {
  return (
    price.unitAmount === GROUP_PASS.amountMinor &&
    price.currency.toLowerCase() === GROUP_PASS.currency.toLowerCase() &&
    price.type === 'one_time' &&
    price.active &&
    price.livemode === livemode
  );
}
