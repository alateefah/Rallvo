import {
  REPORT_WINDOW_HOURS,
  type OutingReport,
  type ReportChild,
  type ReportPerson,
  type ReportTimelineEntry,
  type ReportTotals,
} from '@rallvo/shared';
import type {
  ReportSnapshot,
  SnapshotAlert,
  SnapshotMember,
  SnapshotQuestion,
  SnapshotReport,
  SnapshotUpdate,
} from '../dto/report-snapshot.dto';
import {
  ALERT_OUTCOMES,
  ALERT_RESPONSE_ACTIONS,
  ASKED_ACTION,
  CLOSED_ALERT_ACTION,
  CLOSED_QUESTION_ACTION,
  CLOSED_UPDATE_ACTION,
  CLOSED_UNRESOLVED,
  CLOSER_RALLVO,
  LEFT_SUFFIX,
  POSTED_UPDATE_ACTION,
  QUESTION_OUTCOMES,
  RAISED_ALERT_ACTION,
  REPLY_ACTIONS,
  REPORT_ACTIONS,
  REPORT_FOOTER,
  REPORT_SCOPE_NOTE,
  UPDATE_REPLY_ACTIONS,
  reminderAction,
} from './report-copy';

const WINDOW_MS = REPORT_WINDOW_HOURS * 3_600_000;

interface Row {
  entry: ReportTimelineEntry;
  time: number;
}

/**
 * Turns a closed outing's snapshot into the report. Pure: no clock, no database.
 * Timeline: oldest first by the time the action was tapped (the time it was received when there
 * is no tapped time); ties keep the order the rows are built in.
 */
export function buildReport(snapshot: ReportSnapshot, timeZone: string): OutingReport {
  const { outing } = snapshot;
  const members = new Map(snapshot.members.map((m) => [m.id, m]));
  const childName = new Map(snapshot.children.map((c) => [c.id, c.name]));
  const nameOf = (memberId: string | null): string => {
    if (memberId === null) return snapshot.organizerName;
    const m = members.get(memberId);
    return m ? displayName(m) : 'A participant';
  };
  const childOf = (id: string): string | null => childName.get(id) ?? null;

  const rows: Row[] = [];
  const add = (
    at: Date | null,
    fallback: Date,
    entry: Omit<ReportTimelineEntry, 'at' | 'late'> & { late?: boolean },
  ) => {
    const when = at ?? fallback;
    rows.push({
      time: when.getTime(),
      entry: { late: false, ...entry, at: when.toISOString() },
    });
  };

  // A reply that wrote a report keeps its note; the report row carries it next to the place.
  const noteOfReport = new Map<string, string>();
  for (const q of snapshot.questions)
    for (const rp of q.replies) if (rp.reportId && rp.note) noteOfReport.set(rp.reportId, rp.note);

  for (const r of snapshot.reports) {
    // A report written by an alert response shows as that response.
    if (r.alertId) continue;
    add(r.tappedAt, r.receivedAt, {
      late: r.late,
      by: nameOf(r.memberId),
      child: childOf(r.childId),
      action: reportAction(r.kind, r.questionId !== null),
      detail: reportDetail(r.place, noteOfReport.get(r.id) ?? null),
      outcome: null,
    });
  }

  for (const q of snapshot.questions) addQuestion(q);
  for (const a of snapshot.alerts) addAlert(a);
  for (const u of snapshot.updates) addUpdate(u);

  function addQuestion(q: SnapshotQuestion): void {
    const child = childOf(q.childId);
    add(q.createdAt, q.createdAt, {
      by: nameOf(q.askedByMemberId),
      child,
      action: ASKED_ACTION,
      detail: q.text,
      outcome: null,
    });
    for (const rm of q.reminders) {
      add(rm.sentAt, rm.sentAt, {
        by: nameOf(rm.sentByMemberId),
        child,
        action: reminderAction(rm.recipientCount),
        detail: null,
        outcome: null,
      });
    }
    for (const rp of q.replies) {
      // A reply that wrote a report shows as that report, which carries the place.
      if (rp.reportId) continue;
      add(rp.tappedAt, rp.receivedAt, {
        late: rp.late,
        by: nameOf(rp.memberId),
        child,
        action: REPLY_ACTIONS[rp.kind],
        detail: rp.note,
        outcome: null,
      });
    }
    if (q.status !== 'open' && q.closedAt) {
      const byRallvo = !q.closedByOrganizer && q.closedByMemberId === null;
      add(q.closedAt, q.closedAt, {
        by: byRallvo ? CLOSER_RALLVO : nameOf(q.closedByOrganizer ? null : q.closedByMemberId),
        child,
        action: CLOSED_QUESTION_ACTION,
        detail: q.sortedWith ? `Sorted with ${q.sortedWith}` : null,
        outcome:
          byRallvo && q.status === 'unresolved' ? CLOSED_UNRESOLVED : QUESTION_OUTCOMES[q.status],
      });
    }
  }

  function addUpdate(u: SnapshotUpdate): void {
    add(u.tappedAt, u.receivedAt, {
      late: u.late,
      by: nameOf(u.postedByMemberId),
      child: null,
      action: POSTED_UPDATE_ACTION,
      detail: u.text,
      outcome: null,
    });
    for (const rp of u.replies) {
      add(rp.tappedAt, rp.receivedAt, {
        late: rp.late,
        by: nameOf(rp.memberId),
        child: null,
        action: UPDATE_REPLY_ACTIONS[rp.kind],
        detail: rp.note,
        outcome: null,
      });
    }
    // A replaced update has no close row: the next "Posted an update" stands for it.
    if (u.status === 'closed' && u.closedAt) {
      add(u.closedAt, u.closedAt, {
        by: nameOf(u.closedByOrganizer ? null : u.closedByMemberId),
        child: null,
        action: CLOSED_UPDATE_ACTION,
        detail: null,
        outcome: null,
      });
    }
  }

  function addAlert(a: SnapshotAlert): void {
    const child = childOf(a.childId);
    add(a.tappedAt, a.receivedAt, {
      late: a.late,
      by: nameOf(a.raisedByMemberId),
      child,
      action: RAISED_ALERT_ACTION,
      detail: a.note,
      outcome: null,
    });
    for (const resp of a.responses) {
      add(resp.tappedAt, resp.receivedAt, {
        late: resp.late,
        by: nameOf(resp.memberId),
        child,
        action: ALERT_RESPONSE_ACTIONS[resp.kind],
        detail: [resp.place, resp.note].filter(Boolean).join('. ') || null,
        outcome: null,
      });
    }
    if (a.status !== 'open' && a.closedAt) {
      const byRallvo = !a.closedByOrganizer && a.closedByMemberId === null;
      add(a.closedAt, a.closedAt, {
        by: byRallvo ? CLOSER_RALLVO : nameOf(a.closedByOrganizer ? null : a.closedByMemberId),
        child,
        action: CLOSED_ALERT_ACTION,
        detail: a.reunitedWith ? `Reunited with ${a.reunitedWith}` : null,
        outcome:
          byRallvo && a.status === 'unresolved' ? CLOSED_UNRESOLVED : ALERT_OUTCOMES[a.status],
      });
    }
  }

  // Array.prototype.sort is stable, so equal times keep their build order.
  rows.sort((a, b) => a.time - b.time);

  const endedAt = outing.endedAt ?? outing.endsAt;
  return {
    header: {
      name: outing.name,
      timeZone,
      startsAt: outing.startsAt.toISOString(),
      endsAt: outing.endsAt.toISOString(),
      endedAt: endedAt.toISOString(),
      endedEarly: outing.endedAt !== null,
    },
    participants: participants(snapshot),
    children: snapshot.children.map((c): ReportChild => ({
      name: c.name,
      ageRange: c.ageRange,
      guardian: c.guardianMemberId ? nameOf(c.guardianMemberId) : null,
    })),
    totals: totals(snapshot),
    timeline: rows.map((r) => r.entry),
    availableUntil: new Date(outing.closedAt.getTime() + WINDOW_MS).toISOString(),
    footer: REPORT_FOOTER,
    scopeNote: REPORT_SCOPE_NOTE,
  };
}

const hasLeft = (m: SnapshotMember): boolean => m.status !== 'approved';
const displayName = (m: SnapshotMember): string =>
  hasLeft(m) ? `${m.displayName}${LEFT_SUFFIX}` : m.displayName;

/** The organizer, then every adult who joined (approved, or left or removed since). */
function participants(s: ReportSnapshot): ReportPerson[] {
  const joined = s.members.filter(
    (m) => m.status === 'approved' || m.status === 'left' || m.status === 'removed',
  );
  // Co-organizers before guests; the sort is stable, so each group keeps the order it joined in.
  const ranked = [...joined].sort(
    (a, b) => Number(b.role === 'co_organizer') - Number(a.role === 'co_organizer'),
  );
  return [
    { displayName: s.organizerName, role: 'organizer', left: false },
    ...ranked.map((m): ReportPerson => ({
      displayName: displayName(m),
      role: m.role,
      left: hasLeft(m),
    })),
  ];
}

function totals(s: ReportSnapshot): ReportTotals {
  const count = <T>(list: T[], pick: (t: T) => boolean) => list.filter(pick).length;
  return {
    // Reports a reply or alert response wrote count as that reply or response, not as a report.
    reports: count(s.reports, (r) => !r.questionId && !r.alertId),
    replies: s.questions.reduce((n, q) => n + q.replies.length, 0),
    questions: {
      sorted: count(s.questions, (q) => q.status === 'resolved'),
      unresolved: count(s.questions, (q) => q.status === 'unresolved'),
      canceled: count(s.questions, (q) => q.status === 'canceled'),
    },
    alerts: {
      reunited: count(s.alerts, (a) => a.status === 'reunited'),
      mistaken: count(s.alerts, (a) => a.status === 'mistaken'),
      unresolved: count(s.alerts, (a) => a.status === 'unresolved'),
    },
    alertResponses: s.alerts.reduce((n, a) => n + a.responses.length, 0),
    updates: s.updates.length,
    updateReplies: s.updates.reduce((n, u) => n + u.replies.length, 0),
  };
}

/** A report a question reply wrote reads as that reply; the others as a plain report. */
function reportAction(kind: SnapshotReport['kind'], fromReply: boolean): string {
  if (fromReply && kind !== 'no_longer') return REPLY_ACTIONS[kind];
  return REPORT_ACTIONS[kind];
}

/** The place, then the note in quotes, joined by " · "; either alone when the other is missing. */
function reportDetail(place: string | null, note: string | null): string | null {
  const parts = [place, note ? `\u201C${note}\u201D` : null].filter((p): p is string => !!p);
  return parts.length ? parts.join(' · ') : null;
}
