import type { GroupClosedReason } from '@rallvo/shared';

export interface PassState {
  suspendedAt: Date | null;
  revokedAt: Date | null;
}

export interface SetupStateInput {
  outingStatus: string;
  /** Set once the outing has closed (an early end or its end time). */
  closedAt: Date | null;
  endsAt: Date;
  entitlement: PassState | null;
}

export function hasValidPass(entitlement: PassState | null): boolean {
  return entitlement !== null && !entitlement.suspendedAt && !entitlement.revokedAt;
}

export function setupState(
  input: SetupStateInput,
  now: Date,
): { open: boolean; closedReason: GroupClosedReason | null } {
  // Closure first: an outing the organizer ended, or that has closed, is over for everyone.
  if (input.outingStatus === 'completed' || input.closedAt) {
    return { open: false, closedReason: 'ended' };
  }
  if (!input.entitlement) return { open: false, closedReason: 'unpaid' };
  if (!hasValidPass(input.entitlement)) return { open: false, closedReason: 'pass_inactive' };
  if (now.getTime() >= input.endsAt.getTime()) return { open: false, closedReason: 'ended' };
  return { open: true, closedReason: null };
}
