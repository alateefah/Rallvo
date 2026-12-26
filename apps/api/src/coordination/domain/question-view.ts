import type {
  ParticipantRef,
  QuestionParticipant,
  QuestionView,
  StatementView,
  TimelineEntry,
} from '@rallvo/shared';
import { newestFirst, participantRef, toStatementView } from './child-status';
import type {
  ParticipantInfo,
  QuestionInput,
  ReminderInput,
  ReplyInput,
  StatementRow,
} from './statement';

const MINUTE_MS = 60_000;
const REMINDER_SPACING_MS = 2 * MINUTE_MS;
const REMINDER_CAP = 3;

export function remindGate(
  reminders: Date[],
  now: Date,
): { ok: true } | { ok: false; retryAfterSeconds: number | null } {
  if (reminders.length >= REMINDER_CAP) return { ok: false, retryAfterSeconds: null };
  if (reminders.length === 0) return { ok: true };
  const last = Math.max(...reminders.map((r) => r.getTime()));
  const wait = last + REMINDER_SPACING_MS - now.getTime();
  return wait > 0 ? { ok: false, retryAfterSeconds: Math.ceil(wait / 1000) } : { ok: true };
}

export function questionView(input: {
  question: QuestionInput;
  replies: ReplyInput[];
  reminders: ReminderInput[];
  childName: string;
  participants: Map<string, ParticipantInfo>;
  viewerId: string;
  viewerIsManager: boolean;
  withNowNames: string[];
  now: Date;
}): QuestionView {
  const { question, participants, now } = input;
  const ref = (id: string): ParticipantRef => participantRef(participants, id);

  const replyView = (r: ReplyInput): StatementView => ({
    ...toStatementView(
      {
        id: r.id,
        seq: r.seq,
        source: 'reply',
        participantId: r.participantId,
        childId: question.childId,
        kind: r.kind,
        place: r.place,
        observedAt: r.observedAt,
        tappedAt: r.tappedAt,
        receivedAt: r.receivedAt,
        late: r.late,
        questionId: question.id,
      } satisfies StatementRow,
      participants,
    ),
    note: r.note ?? null,
  });

  const newestReply = new Map<string, ReplyInput>();
  for (const r of input.replies) {
    const prev = newestReply.get(r.participantId);
    if (!prev || newestFirst(r, prev) < 0) newestReply.set(r.participantId, r);
  }

  const asked: QuestionParticipant[] = [...participants.values()]
    .filter((p) => p.current && p.participantId !== question.askedById)
    .map((p) => {
      const r = newestReply.get(p.participantId);
      return { by: ref(p.participantId), latest: r ? replyView(r) : null };
    });
  const repliedCount = asked.filter((a) => a.latest).length;

  const gate = remindGate(
    input.reminders.map((r) => r.sentAt),
    now,
  );

  const entries: { time: number; entry: TimelineEntry }[] = [];
  entries.push({
    time: question.createdAt.getTime(),
    entry: {
      kind: 'asked',
      at: question.createdAt.toISOString(),
      by: ref(question.askedById),
      text: question.text,
    },
  });
  for (const r of input.replies) {
    entries.push({
      time: r.receivedAt.getTime(),
      entry: {
        kind: 'reply',
        at: r.receivedAt.toISOString(),
        by: ref(r.participantId),
        reply: replyView(r),
      },
    });
  }
  for (const r of input.reminders) {
    entries.push({
      time: r.sentAt.getTime(),
      entry: {
        kind: 'reminder',
        at: r.sentAt.toISOString(),
        by: ref(r.participantId),
        recipientCount: r.recipientCount,
      },
    });
  }
  if (question.status !== 'open' && question.closedAt && question.closedById) {
    entries.push({
      time: question.closedAt.getTime(),
      entry: {
        kind: 'closed',
        at: question.closedAt.toISOString(),
        by: ref(question.closedById),
        outcome: question.status,
        sortedWith: question.sortedWith,
      },
    });
  }
  const timeline = entries.sort((a, b) => a.time - b.time).map((e) => e.entry);

  return {
    id: question.id,
    childId: question.childId,
    childName: input.childName,
    askedBy: ref(question.askedById),
    text: question.text,
    status: question.status,
    createdAt: question.createdAt.toISOString(),
    closedAt: question.closedAt ? question.closedAt.toISOString() : null,
    asked,
    repliedCount,
    askedCount: asked.length,
    // The viewer is never offered a reminder that would only reach themselves.
    remindableCount: asked.filter((a) => !a.latest && a.by.participantId !== input.viewerId).length,
    remindersLeft: Math.max(0, REMINDER_CAP - input.reminders.length),
    remindRetryAfterSeconds: gate.ok ? null : gate.retryAfterSeconds,
    canMarkSorted: question.status === 'open' && input.withNowNames.length > 0,
    viewerCanCancel: input.viewerIsManager || input.viewerId === question.askedById,
    timeline,
  };
}
