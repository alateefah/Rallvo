import type { UpdateReplyView, UpdateView } from '@rallvo/shared';
import { newestFirst, participantRef } from './child-status';
import type { ParticipantInfo, UpdateReplyRow, UpdateRow } from './statement';

export function updateReplyView(r: UpdateReplyRow): UpdateReplyView {
  return { kind: r.kind, note: r.note, at: r.tappedAt.toISOString(), late: r.late };
}

/**
 * `open` = the group is open and this update is the current open one. `at` is the tap time (as
 * for statements); the activity feed orders by server time instead.
 */
export function updateView(input: {
  update: UpdateRow;
  replies: UpdateReplyRow[];
  participants: Map<string, ParticipantInfo>;
  viewerId: string;
  viewerIsManager: boolean;
  open: boolean;
}): UpdateView {
  const { update, participants, viewerId } = input;

  const newest = new Map<string, UpdateReplyRow>();
  for (const r of input.replies) {
    const prev = newest.get(r.participantId);
    if (!prev || newestFirst(r, prev) < 0) newest.set(r.participantId, r);
  }

  // Current participants minus the poster; people who left drop out of the counts.
  const asked = [...participants.values()]
    .filter((p) => p.current && p.participantId !== update.postedById)
    .map((p) => {
      const r = newest.get(p.participantId);
      return {
        by: participantRef(participants, p.participantId),
        latest: r ? updateReplyView(r) : null,
      };
    });

  return {
    id: update.id,
    text: update.text,
    postedBy: participantRef(participants, update.postedById),
    at: update.tappedAt.toISOString(),
    late: update.late,
    asked,
    repliedCount: asked.filter((a) => a.latest).length,
    askedCount: asked.length,
    viewerCanReply: input.open && viewerId !== update.postedById,
    viewerCanClose: input.open && (viewerId === update.postedById || input.viewerIsManager),
  };
}
