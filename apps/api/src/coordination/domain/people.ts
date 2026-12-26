import { ORGANIZER_PARTICIPANT_ID, type PersonStatus, type UpdateView } from '@rallvo/shared';
import { participantRef } from './child-status';
import type { ParticipantInfo } from './statement';

/**
 * One card per current participant, in `order` (organizer first, then members by approval time).
 * No open update: everyone is "idle". Otherwise the poster is "posted", people with a reply are
 * "replied" and the rest "waiting".
 */
export function peopleStatus(input: {
  update: UpdateView | null;
  participants: Map<string, ParticipantInfo>;
  order: string[];
}): PersonStatus[] {
  const { update, participants } = input;
  const replies = new Map(update?.asked.map((a) => [a.by.participantId, a.latest]));
  const out: PersonStatus[] = [];
  for (const id of input.order) {
    const info = participants.get(id);
    if (!info?.current) continue;
    const role = id === ORGANIZER_PARTICIPANT_ID ? 'organizer' : (info.role ?? 'guest');
    const participant = participantRef(participants, id);
    const reply = replies.get(id) ?? null;
    let state: PersonStatus['state'];
    if (!update) state = 'idle';
    else if (update.postedBy.participantId === id) state = 'posted';
    else state = reply ? 'replied' : 'waiting';
    out.push({ participant, role, state, reply: state === 'replied' ? reply : null });
  }
  return out;
}
