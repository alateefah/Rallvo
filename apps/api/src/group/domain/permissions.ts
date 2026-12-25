import type { MemberRoleValue } from '@rallvo/shared';
import type { GroupActor } from '../dto/group-actor.dto';

export function canRemoveMember(
  actor: GroupActor,
  target: { id: string; role: MemberRoleValue },
): boolean {
  if (actor.kind === 'organizer') return true;
  return target.role === 'guest' && target.id !== actor.memberId;
}
