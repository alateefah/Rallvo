/**
 * Words for Activity entries and people badges. Pure functions (no React), so the copy rules
 * are unit-tested on their own, like lib/coordination.ts.
 */
import type {
  ActivityEntry,
  AlertOutcomeValue,
  AlertResponseKindValue,
  PersonStatus,
  QuestionOutcomeValue,
  ReportKindValue,
  UpdateReplyKindValue,
} from '@rallvo/shared';
import { REPLY_LABELS } from './coordination';
import { formatClock } from './whereabouts';

export const UPDATE_REPLY_LABELS: Record<UpdateReplyKindValue, string> = {
  in: "I'm in",
  not_me: 'Not me',
  on_my_way: 'On my way',
  at_meeting_point: 'At the meeting point',
};

export interface ActivityWords {
  text: string;
  quote: string | null;
}

const ALERT_OUTCOME_WORDS: Record<AlertOutcomeValue, string> = {
  reunited: 'reunited',
  mistaken: 'raised by mistake',
  unresolved: 'closed without resolving',
};

function questionOutcome(outcome: QuestionOutcomeValue, sortedWith: string | null): string {
  switch (outcome) {
    case 'resolved':
      return sortedWith ? `sorted: with ${sortedWith}` : 'sorted';
    case 'unresolved':
      return 'closed without an answer';
    case 'canceled':
      return 'cancelled';
  }
}

function reportPhrase(kind: ReportKindValue, you: boolean, name: string, child: string): string {
  switch (kind) {
    case 'with_me':
      return you ? `You're with ${child}` : `${name} is with ${child}`;
    case 'can_see':
      return `${name} can see ${child}`;
    case 'saw_earlier':
      return `${name} saw ${child} earlier`;
    case 'no_longer':
      return you ? `You're no longer with ${child}` : `${name} is no longer with ${child}`;
  }
}

/** Alert replies as statements, not button labels. "Told venue staff" keeps its hedge, as on the alert card. */
function alertResponsePhrase(
  response: AlertResponseKindValue,
  you: boolean,
  name: string,
  child: string,
): string {
  switch (response) {
    case 'acknowledge':
      return `${name} saw the urgent alert for ${child}`;
    case 'checking':
      return you
        ? `You're checking on ${child} (urgent alert)`
        : `${name} is checking on ${child} (urgent alert)`;
    case 'can_see':
      return `${name} can see ${child} now (urgent alert)`;
    case 'saw_earlier':
      return `${name} saw ${child} earlier (urgent alert)`;
    case 'with_child':
      return you
        ? `You're with ${child} (urgent alert)`
        : `${name} is with ${child} (urgent alert)`;
    case 'staff_contacted':
      return you
        ? `You say you told venue staff (urgent alert for ${child})`
        : `${name} says they told venue staff (urgent alert for ${child})`;
  }
}

/** "You posted an update", "Priya: I'm in", "Priya is with Mia", ... plus the quoted note or text. */
export function activityText(e: ActivityEntry, viewerId: string): ActivityWords {
  const you = e.by !== null && e.by.participantId === viewerId;
  const name = you
    ? 'You'
    : e.by
      ? `${e.by.displayName}${e.by.left ? ' (left the group)' : ''}`
      : 'Rallvo';
  switch (e.kind) {
    case 'update_posted':
      return { text: `${name} posted an update`, quote: e.text };
    case 'update_reply':
      return { text: `${name}: ${UPDATE_REPLY_LABELS[e.reply]}`, quote: e.note };
    case 'update_closed':
      return { text: `${name} closed the update`, quote: null };
    case 'report': {
      const place = e.place ? `, ${e.place}` : '';
      return { text: reportPhrase(e.report, you, name, e.childName) + place, quote: e.note };
    }
    case 'question_asked':
      return { text: `${name} asked: Where is ${e.childName}?`, quote: e.text };
    case 'question_reply':
      return {
        text: `${name}: ${REPLY_LABELS[e.reply]} (about ${e.childName})`,
        quote: e.note,
      };
    case 'reminder':
      return {
        text: `${name} reminded ${e.recipientCount} ${e.recipientCount === 1 ? 'person' : 'people'} about ${e.childName}`,
        quote: null,
      };
    case 'question_closed':
      return {
        text: `Question about ${e.childName} ${questionOutcome(e.outcome, e.sortedWith)}`,
        quote: null,
      };
    case 'alert_raised':
      return { text: `${name} raised an urgent alert for ${e.childName}`, quote: e.note };
    case 'alert_response':
      return { text: alertResponsePhrase(e.response, you, name, e.childName), quote: e.note };
    case 'alert_closed':
      return {
        text:
          e.outcome === 'unresolved'
            ? `Alert for ${e.childName} closed without resolving`
            : `Alert for ${e.childName} closed: ${ALERT_OUTCOME_WORDS[e.outcome]}`,
        quote: null,
      };
  }
}

/** "Sent late · tapped 10:02" for a late entry, otherwise an empty string. */
export function lateSuffix(e: Pick<ActivityEntry, 'late' | 'tappedAt'>): string {
  if (!e.late) return '';
  return e.tappedAt ? `Sent late · tapped ${formatClock(Date.parse(e.tappedAt))}` : 'Sent late';
}

export interface PersonBadge {
  text: string;
  tone: 'with' | 'none' | 'mist';
}

export function personBadge(s: PersonStatus): PersonBadge {
  switch (s.state) {
    case 'posted':
      return { text: 'Posted the update', tone: 'with' };
    case 'replied':
      return s.reply
        ? {
            text: UPDATE_REPLY_LABELS[s.reply.kind],
            tone: s.reply.kind === 'not_me' ? 'none' : 'with',
          }
        : { text: 'No reply yet', tone: 'mist' };
    case 'waiting':
      return { text: 'No reply yet', tone: 'mist' };
    case 'idle':
      return { text: 'In the group', tone: 'none' };
  }
}
