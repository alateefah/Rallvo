import type {
  AgeRangeValue,
  GroupAdult,
  GroupChild,
  GroupClosedReason,
  GroupRequest,
  GroupResponse,
  MemberRoleValue,
} from '@rallvo/shared';
import type { GroupActor } from '../dto/group-actor.dto';
import { nameKey } from './same-name';

export interface GroupMemberRow {
  id: string;
  displayName: string;
  status: 'pending' | 'approved' | 'declined' | 'removed' | 'left';
  role: MemberRoleValue;
  requestedAt: Date;
  decidedAt: Date | null;
}

export interface GroupChildRow {
  id: string;
  name: string;
  ageRange: AgeRangeValue | null;
  guardianMemberId: string | null;
  guardianConfirmedAt: Date | null;
  createdAt: Date;
}

export interface GroupResponseInput {
  organizerName: string;
  state: { open: boolean; closedReason: GroupClosedReason | null };
  actor: GroupActor | null;
  invitation: { token: string; expiresAt: Date } | null;
  members: GroupMemberRow[];
  children: GroupChildRow[];
}

const byTime = (a: Date | null, b: Date | null) => (a?.getTime() ?? 0) - (b?.getTime() ?? 0);

export function toGroupResponse(input: GroupResponseInput): GroupResponse {
  const { state, actor } = input;
  const pending = input.members
    .filter((m) => m.status === 'pending')
    .sort((a, b) => byTime(a.requestedAt, b.requestedAt));
  const approved = input.members
    .filter((m) => m.status === 'approved')
    .sort((a, b) => byTime(a.decidedAt, b.decidedAt));

  const keyCounts = new Map<string, number>();
  for (const m of [...pending, ...approved]) {
    const key = nameKey(m.displayName);
    keyCounts.set(key, (keyCounts.get(key) ?? 0) + 1);
  }

  const requests: GroupRequest[] = pending.map((m) => ({
    id: m.id,
    displayName: m.displayName,
    requestedAt: m.requestedAt.toISOString(),
    sameNameAsOther: (keyCounts.get(nameKey(m.displayName)) ?? 0) > 1,
  }));
  const adults: GroupAdult[] = approved.map((m) => ({
    id: m.id,
    displayName: m.displayName,
    role: m.role,
    approvedAt: (m.decidedAt ?? m.requestedAt).toISOString(),
  }));
  const approvedById = new Map(approved.map((m) => [m.id, m]));
  const children: GroupChild[] = [...input.children]
    .sort((a, b) => byTime(a.createdAt, b.createdAt))
    .map((c) => {
      const guardian = ((): GroupChild['guardian'] => {
        if (c.guardianMemberId === null) {
          return c.guardianConfirmedAt ? { kind: 'organizer' } : null;
        }
        const member = approvedById.get(c.guardianMemberId);
        return member && c.guardianConfirmedAt
          ? { kind: 'member', memberId: member.id, displayName: member.displayName }
          : null;
      })();
      return { id: c.id, name: c.name, ageRange: c.ageRange, guardian };
    });

  return {
    organizerName: input.organizerName,
    open: state.open,
    canManage: state.open && actor !== null,
    canEditChildren: state.open && actor?.kind === 'organizer',
    canSetCoOrganizer: state.open && actor?.kind === 'organizer',
    closedReason: state.closedReason,
    invitation:
      state.open && input.invitation
        ? { token: input.invitation.token, expiresAt: input.invitation.expiresAt.toISOString() }
        : null,
    requests,
    adults,
    children,
  };
}
