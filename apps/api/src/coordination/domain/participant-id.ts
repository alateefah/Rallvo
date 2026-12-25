import { ORGANIZER_PARTICIPANT_ID } from '@rallvo/shared';
import type { Participant } from '../dto/participant.dto';

export function participantId(p: Participant): string {
  return p.kind === 'organizer' ? ORGANIZER_PARTICIPANT_ID : p.memberId;
}

/** The organizer and a co-organizer manage the dashboard. */
export function isManager(p: Participant): boolean {
  return p.kind === 'organizer' || p.role === 'co_organizer';
}
