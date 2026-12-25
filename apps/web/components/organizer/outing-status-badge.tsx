import type { OutingResponse } from '@rallvo/shared';
import { Badge } from '@/components/ui/badge';
import { startsInLabel } from '@/lib/outing-format';
import { isEntitled, isHeldForReview } from '@/lib/outing-state';

type BadgeInput = Pick<
  OutingResponse,
  'status' | 'hasEntitlement' | 'hasOpenCheckout' | 'underReview' | 'startsAt' | 'endsAt'
>;

/** One label and one colour per state, from docs/DESIGN.md §5. */
export function OutingStatusBadge({
  outing,
  now = new Date(),
  className,
}: {
  outing: BadgeInput;
  now?: Date;
  className?: string;
}) {
  if (isEntitled(outing)) {
    const label =
      outing.status === 'active'
        ? 'Paid · under way'
        : outing.status === 'expired' || outing.status === 'completed'
          ? 'Paid · ended'
          : `Paid · ${startsInLabel(outing.startsAt, now)}`;
    return (
      <Badge variant="success" className={className}>
        {label}
      </Badge>
    );
  }
  if (isHeldForReview(outing)) {
    return (
      <Badge variant="attention" className={className}>
        Payment under review
      </Badge>
    );
  }
  if (outing.hasOpenCheckout || outing.status === 'payment_pending') {
    return (
      <Badge variant="attention" className={className}>
        Checkout open
      </Badge>
    );
  }
  // An unpaid outing can be paid until it ends, so only the end changes its label.
  if (new Date(outing.endsAt).getTime() <= now.getTime()) {
    // Amber like the "out of date" state, but a plain pill: it is not a stale report.
    return <Badge className={`bg-stale-tint text-stale ${className ?? ''}`}>Ended</Badge>;
  }
  return <Badge className={className}>Not paid</Badge>;
}
