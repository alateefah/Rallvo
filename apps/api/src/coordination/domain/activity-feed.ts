import type { ActivityEntry } from '@rallvo/shared';
import { participantRef } from './child-status';
import { compareKeys, type KeyedEntry, type SortKey } from './activity-cursor';
import type {
  ActivityAlertResponseRow,
  ActivityAlertRow,
  ActivityQuestionReplyRow,
  ActivityReminderRow,
  ActivityReportRow,
  ParticipantInfo,
  QuestionInput,
  UpdateReplyRow,
  UpdateRow,
} from './statement';

/**
 * Tie-break rank when two entries share a server time (newest first, so a higher rank shows
 * higher up): causes before effects, closes last. Fixed, total and stable.
 */
export const TYPE_RANK = {
  update_posted: 0,
  question_asked: 1,
  alert_raised: 2,
  report: 3,
  question_reply: 4,
  alert_response: 5,
  update_reply: 6,
  reminder: 7,
  update_closed: 8,
  question_closed: 9,
  alert_closed: 10,
} as const;

type Kind = keyof typeof TYPE_RANK;

export function activityFeed(input: {
  reports: ActivityReportRow[];
  questionReplies: ActivityQuestionReplyRow[];
  questions: QuestionInput[];
  reminders: ActivityReminderRow[];
  /** Pass only when alerts are on; alert entries are left out otherwise. */
  alerts?: ActivityAlertRow[];
  alertResponses?: ActivityAlertResponseRow[];
  updates: UpdateRow[];
  updateReplies: UpdateReplyRow[];
  participants: Map<string, ParticipantInfo>;
  childNames: Map<string, string>;
}): KeyedEntry[] {
  const { participants } = input;
  const out: KeyedEntry[] = [];
  const by = (id: string | null) => (id === null ? null : participantRef(participants, id));
  const childName = (childId: string | undefined) =>
    (childId && input.childNames.get(childId)) || 'A child';

  const push = (
    kind: Kind,
    id: string,
    at: Date,
    seq: bigint | null,
    base: {
      tappedAt: Date | null;
      late: boolean;
      by: string | null;
    },
    rest: Record<string, unknown>,
  ) => {
    const key: SortKey = { at: at.getTime(), typeRank: TYPE_RANK[kind], seq, id };
    out.push({
      key,
      entry: {
        id,
        at: at.toISOString(),
        tappedAt: base.tappedAt ? base.tappedAt.toISOString() : null,
        late: base.late,
        by: by(base.by),
        kind,
        ...rest,
      } as ActivityEntry,
    });
  };

  // A reply or alert response that wrote a report is shown once, as the report, with its note.
  const noteForReport = new Map<string, string | null>();
  for (const r of input.questionReplies) if (r.reportId) noteForReport.set(r.reportId, r.note);
  // With alerts off, an alert-written report is a plain report: no alert-response note.
  if (input.alerts) {
    for (const r of input.alertResponses ?? [])
      if (r.reportId) noteForReport.set(r.reportId, r.note);
  }

  for (const r of input.reports) {
    push(
      'report',
      `report:${r.id}`,
      r.receivedAt,
      r.seq,
      { tappedAt: r.tappedAt, late: r.late, by: r.participantId },
      {
        childName: childName(r.childId),
        report: r.kind,
        place: r.place,
        observedAt: r.observedAt ? r.observedAt.toISOString() : null,
        note: noteForReport.get(r.id) ?? null,
      },
    );
  }

  const questionById = new Map(input.questions.map((q) => [q.id, q]));
  for (const q of input.questions) {
    push(
      'question_asked',
      `question:${q.id}`,
      q.createdAt,
      null,
      { tappedAt: null, late: false, by: q.askedById },
      { childName: childName(q.childId), text: q.text },
    );
    if (q.status !== 'open' && q.closedAt) {
      push(
        'question_closed',
        `question_closed:${q.id}`,
        q.closedAt,
        null,
        { tappedAt: null, late: false, by: q.closedById },
        { childName: childName(q.childId), outcome: q.status, sortedWith: q.sortedWith },
      );
    }
  }
  for (const r of input.questionReplies) {
    if (r.reportId) continue;
    push(
      'question_reply',
      `question_reply:${r.id}`,
      r.receivedAt,
      r.seq,
      { tappedAt: r.tappedAt, late: r.late, by: r.participantId },
      {
        childName: childName(questionById.get(r.questionId)?.childId),
        reply: r.kind,
        note: r.note,
      },
    );
  }
  for (const r of input.reminders) {
    push(
      'reminder',
      `reminder:${r.id}`,
      r.sentAt,
      null,
      { tappedAt: null, late: false, by: r.participantId },
      {
        childName: childName(questionById.get(r.questionId)?.childId),
        recipientCount: r.recipientCount,
      },
    );
  }

  if (input.alerts) {
    const alertById = new Map(input.alerts.map((a) => [a.id, a]));
    for (const a of input.alerts) {
      push(
        'alert_raised',
        `alert:${a.id}`,
        a.receivedAt,
        null,
        { tappedAt: a.tappedAt, late: a.late, by: a.raisedById },
        { childName: childName(a.childId), note: a.note },
      );
      if (a.status !== 'open' && a.closedAt) {
        push(
          'alert_closed',
          `alert_closed:${a.id}`,
          a.closedAt,
          null,
          { tappedAt: null, late: false, by: a.closedById },
          { childName: childName(a.childId), outcome: a.status },
        );
      }
    }
    for (const r of input.alertResponses ?? []) {
      if (r.reportId) continue;
      push(
        'alert_response',
        `alert_response:${r.id}`,
        r.receivedAt,
        r.seq,
        { tappedAt: r.tappedAt, late: r.late, by: r.participantId },
        {
          childName: childName(alertById.get(r.alertId)?.childId),
          response: r.kind,
          note: r.note,
        },
      );
    }
  }

  for (const u of input.updates) {
    push(
      'update_posted',
      `update:${u.id}`,
      u.receivedAt,
      u.seq,
      { tappedAt: u.tappedAt, late: u.late, by: u.postedById },
      { text: u.text },
    );
    // A replaced update has no close entry: the next "posted" entry says it.
    if (u.status === 'closed' && u.closedAt) {
      push(
        'update_closed',
        `update_closed:${u.id}`,
        u.closedAt,
        null,
        { tappedAt: null, late: false, by: u.closedById },
        {},
      );
    }
  }
  for (const r of input.updateReplies) {
    push(
      'update_reply',
      `update_reply:${r.id}`,
      r.receivedAt,
      r.seq,
      { tappedAt: r.tappedAt, late: r.late, by: r.participantId },
      { reply: r.kind, note: r.note },
    );
  }

  return out.sort((a, b) => compareKeys(b.key, a.key));
}
