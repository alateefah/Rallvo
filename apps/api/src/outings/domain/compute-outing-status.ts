export type StoredOutingStatus =
  'draft' | 'payment_pending' | 'scheduled' | 'canceled' | 'completed';

export type DerivedOutingStatus = StoredOutingStatus | 'active' | 'expired';

export interface OutingStatusInput {
  status: StoredOutingStatus;
  startsAt: Date;
  endsAt: Date;
}

export function computeOutingStatus(outing: OutingStatusInput, now: Date): DerivedOutingStatus {
  if (outing.status !== 'scheduled') return outing.status;
  const t = now.getTime();
  if (t >= outing.endsAt.getTime()) return 'expired';
  if (t >= outing.startsAt.getTime()) return 'active';
  return 'scheduled';
}
