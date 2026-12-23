import type { Prisma } from '@rallvo/database';
import { shouldReleaseOuting } from './domain/outing-hold';

/**
 * Returns a `payment_pending` outing to `draft` once nothing holds it: no entitlement, no other
 * open attempt, no unresolved review. Run inside the transaction that ended the attempt.
 */
export async function releaseOutingIfIdle(
  tx: Prisma.TransactionClient,
  outingId: string,
): Promise<boolean> {
  const outing = await tx.outing.findUnique({
    where: { id: outingId },
    include: { payments: true, entitlement: true },
  });
  if (!outing) return false;
  if (
    !shouldReleaseOuting(
      { status: outing.status, hasEntitlement: !!outing.entitlement },
      outing.payments,
    )
  ) {
    return false;
  }
  const { count } = await tx.outing.updateMany({
    where: { id: outingId, status: 'payment_pending' },
    data: { status: 'draft' },
  });
  return count > 0;
}
