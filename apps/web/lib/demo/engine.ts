/**
 * Plays a scripted demo outing forward. Pure functions, no React, so the
 * honesty rules are unit-tested on their own:
 * - a sighting ("I can see them") never counts as being with the child;
 * - an earlier sighting never makes an out-of-date card current;
 * - "No longer with me" never assigns the child to someone else;
 * - an adult's latest reply replaces their own earlier "With me now";
 * - typed notes never change a card: only the tapped reply and its structured place do;
 * - an adult who hasn't replied is "No reply yet", never a no.
 */
import { STALE_AFTER_MINUTES, formatAgo } from '../whereabouts';
import type { ChildReport, DemoOuting, DemoStep, QuestionReply, UpdateReply } from './types';

const MINUTE_MS = 60_000;

export const QUESTION_REPLY_LABELS: Record<QuestionReply, string> = {
  with_me: 'With me now',
  can_see: 'I can see them',
  saw_earlier: 'Saw them earlier',
  not_with_me: 'Not with me',
  checking: 'Checking',
  unable: 'Unable to check',
};

export const UPDATE_REPLY_LABELS: Record<UpdateReply, string> = {
  in: "I'm in",
  not_me: 'Not me',
  on_my_way: 'On my way',
  at_meeting_point: 'At the meeting point',
};

/** Drives the colour of a badge or timeline dot (see docs/DESIGN.md §5). */
export type Tone = 'with' | 'seen' | 'stale' | 'none';

export interface ChildCard {
  id: string;
  name: string;
  age: number;
  badge: string;
  tone: Tone;
  /** Who reported what and where, e.g. "Aunt Maya can see her, by the steps". */
  report: string;
  /** "just now", "25 min ago"; null when there is no report. */
  reportAge: string | null;
  /** True when the report is out of date, so the screen adds "Ask for an update.". */
  askForUpdate: boolean;
}

export interface ReplyRow {
  adult: string;
  /** e.g. "I can see them", or "No reply yet". */
  label: string;
  note: string | null;
  replied: boolean;
}

export interface QuestionPanel {
  askedBy: string;
  childName: string;
  text: string;
  rows: ReplyRow[];
  repliedCount: number;
  sorted: boolean;
}

export interface PersonCard {
  name: string;
  badge: string;
  tone: Tone;
  note: string | null;
}

export interface UpdatePanel {
  postedBy: string;
  text: string;
}

export interface TimelineEntry {
  id: string;
  clock: string;
  text: string;
  /** A typed note, shown on its own line under the text. */
  quote: string | null;
  tone: Tone;
}

export interface MomentInfo {
  /** 1-based. */
  index: number;
  total: number;
  title: string;
  setting: string;
  intro: string;
}

export interface DemoView {
  /** Story minutes since the start. */
  now: number;
  clock: string;
  moment: MomentInfo;
  children: ChildCard[];
  people: PersonCard[];
  question: QuestionPanel | null;
  update: UpdatePanel | null;
  /** Newest first. */
  timeline: TimelineEntry[];
}

/** "2:10 pm" for a story time. Deterministic, so server and browser agree. */
export function storyClock(start: DemoOuting['start'], minutes: number): string {
  const total = (((start.hour * 60 + start.minute + minutes) % 1440) + 1440) % 1440;
  const hour24 = Math.floor(total / 60);
  const minute = total % 60;
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${String(minute).padStart(2, '0')} ${hour24 < 12 ? 'am' : 'pm'}`;
}

/**
 * Every place and setting the scenarios use, in the scenarios' spelling. A new
 * place must be added here on purpose (a test pins this list).
 */
export const KNOWN_PLACES: readonly string[] = [
  'By the fountain',
  'By the steps',
  'Courtyard',
  'Outdoor pool',
  'Outdoor pool, by the steps',
  'Room 214',
  'Wave pool',
  'Water park',
  'Back at the hotel',
  'Main gate',
  'Main stage',
];

/** A place that follows a comma or a colon starts in lower case: "by the steps". */
export function placeAfterComma(place: string): string {
  return place.charAt(0).toLowerCase() + place.slice(1);
}

const isYou = (name: string) => name === 'You';

/** Timeline wording: "You're with Mia", "Aunt Maya is with Mia", and so on. */
function sentence(by: string, kind: QuestionReply | 'no_longer', child: string): string {
  const you = isYou(by);
  switch (kind) {
    case 'with_me':
      return you ? `You're with ${child}` : `${by} is with ${child}`;
    case 'can_see':
      return `${by} can see ${child}`;
    case 'saw_earlier':
      return `${by} saw ${child} earlier`;
    case 'not_with_me':
      return you ? `You aren't with ${child}` : `${by} isn't with ${child}`;
    case 'checking':
      return you ? "You're checking" : `${by} is checking`;
    case 'unable':
      return you ? "You can't check right now" : `${by} can't check right now`;
    case 'no_longer':
      return you ? `You're no longer with ${child}` : `${by} is no longer with ${child}`;
  }
}

/** Card wording for a report: "Aunt Maya can see her", "Uncle Daniel was with her". */
function reportPhrase(report: ChildReport, pronoun: string, current: boolean): string {
  const you = isYou(report.by);
  if (report.kind === 'can_see') {
    return `${report.by} ${current ? 'can' : 'could'} see ${pronoun}`;
  }
  if (current) return you ? `You're with ${pronoun}` : `${report.by} is with ${pronoun}`;
  return `${report.by} ${you ? 'were' : 'was'} with ${pronoun}`;
}

function joinNames(names: string[]): string {
  const shown = names.map((n) => (isYou(n) ? 'you' : n));
  if (shown.length <= 1) return shown.join('');
  return `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
}

interface ChildState {
  id: string;
  name: string;
  age: number;
  pronoun: 'her' | 'him';
  withAdults: { by: string; at: number }[];
  report: ChildReport | null;
}

const isFresh = (at: number, now: number) => now - at < STALE_AFTER_MINUTES;
const ago = (at: number, now: number) => formatAgo(at * MINUTE_MS, now * MINUTE_MS);

function childCard(child: ChildState, now: number): ChildCard {
  const { id, name, age, pronoun, report } = child;
  // Only recent "with me" claims count. An old claim is shown as out of date instead.
  const current = child.withAdults.filter((w) => isFresh(w.at, now));

  let badge: string;
  let tone: Tone;
  if (current.length > 0) {
    badge = `With ${joinNames(current.map((w) => w.by))}`;
    tone = 'with';
  } else if (!report) {
    badge = 'No update yet';
    tone = 'none';
  } else if (!isFresh(report.at, now)) {
    badge = `Out of date · ${ago(report.at, now)}`;
    tone = 'stale';
  } else if (report.kind === 'can_see') {
    badge = reportPhrase(report, pronoun, true);
    tone = 'seen';
  } else {
    // The adult who was with the child said "No longer with me", and nobody has said they are with them now.
    badge = `No one has said they're with ${pronoun}`;
    tone = 'none';
  }

  if (!report) {
    return {
      id,
      name,
      age,
      badge,
      tone,
      report: 'No update yet in this outing',
      reportAge: null,
      askForUpdate: false,
    };
  }
  const place = report.place ? `, ${placeAfterComma(report.place)}` : '';
  // A "with" report whose adult has since said "No longer with me" is past, however recent.
  const ended = report.kind === 'with' && !child.withAdults.some((w) => w.by === report.by);
  const fresh = isFresh(report.at, now);
  return {
    id,
    name,
    age,
    badge,
    tone,
    report: `${reportPhrase(report, pronoun, fresh && !ended)}${place}`,
    reportAge: ago(report.at, now),
    askForUpdate: !fresh,
  };
}

function replyTone(step: DemoStep): Tone {
  if (step.kind === 'reply') {
    if (step.reply === 'with_me') return 'with';
    if (step.reply === 'can_see') return 'seen';
    if (step.reply === 'saw_earlier') return 'stale';
    return 'none';
  }
  if (step.kind === 'update_reply') return step.reply === 'not_me' ? 'none' : 'with';
  return 'none';
}

/** The demo after the first `count` steps have played (0 = the starting state). */
export function viewAt(outing: DemoOuting, count: number): DemoView {
  const steps = outing.steps.slice(0, Math.max(0, Math.min(count, outing.steps.length)));
  const now = steps.length > 0 ? steps[steps.length - 1]!.at : 0;
  const clock = (at: number) => storyClock(outing.start, at);

  const children: ChildState[] = outing.children.map((c) => ({
    ...c,
    withAdults: [...c.withAdults],
    report: c.report ? { ...c.report } : null,
  }));
  const byId = new Map(children.map((c) => [c.id, c]));

  const timeline: TimelineEntry[] = [];
  /** Adds a moment's starting reports to the timeline, oldest first. */
  const addStartingReports = (prefix: string) => {
    children
      .filter((c) => c.report)
      .map((c) => ({ child: c.name, report: c.report! }))
      .sort((a, b) => a.report.at - b.report.at)
      .forEach(({ child, report }, i) =>
        timeline.push({
          id: `${prefix}-${i}`,
          clock: clock(report.at),
          text: `${sentence(report.by, report.kind === 'with' ? 'with_me' : 'can_see', child)}${
            report.place ? `, ${placeAfterComma(report.place)}` : ''
          }`,
          quote: null,
          tone: report.kind === 'with' ? 'with' : 'seen',
        }),
      );
  };
  addStartingReports('before');

  const moments = outing.steps.filter((s) => s.kind === 'scene').length + 1;
  let moment: MomentInfo = { index: 1, total: moments, ...outing.firstMoment };

  let question: { askedBy: string; childId: string; text: string; sorted: boolean } | null = null;
  const replies = new Map<string, { label: string; note: string | null }>();
  let update: UpdatePanel | null = null;
  const statuses = new Map<string, { label: string; tone: Tone; note: string | null }>();

  for (const [index, step] of steps.entries()) {
    const entry = (text: string, tone: Tone, quote: string | null = null) =>
      timeline.push({ id: `step-${index}`, clock: clock(step.at), text, quote, tone });

    switch (step.kind) {
      case 'ask': {
        question = { askedBy: step.by, childId: step.childId, text: step.text, sorted: false };
        replies.clear();
        entry(`${step.by} asked about ${byId.get(step.childId)!.name}: “${step.text}”`, 'none');
        break;
      }
      case 'reply': {
        if (!question) break;
        const child = byId.get(question.childId)!;
        replies.set(step.by, { label: QUESTION_REPLY_LABELS[step.reply], note: step.note ?? null });
        // An adult's latest reply replaces their own earlier "With me now".
        child.withAdults = child.withAdults.filter((w) => w.by !== step.by);
        const place = step.place ?? null;
        if (step.reply === 'with_me') {
          child.withAdults.push({ by: step.by, at: step.at });
          child.report = { by: step.by, kind: 'with', place, at: step.at };
        } else if (step.reply === 'can_see') {
          child.report = { by: step.by, kind: 'can_see', place, at: step.at };
        }
        // Saw them earlier, Not with me, Checking, Unable to check: no new report on the card.
        // Typed notes go to the timeline only, never onto the card.
        entry(
          `${sentence(step.by, step.reply, child.name)}${place ? `, ${placeAfterComma(place)}` : ''}`,
          replyTone(step),
          step.note ?? null,
        );
        break;
      }
      case 'no_longer_with_me': {
        const child = byId.get(step.childId)!;
        child.withAdults = child.withAdults.filter((w) => w.by !== step.by);
        entry(sentence(step.by, 'no_longer', child.name), 'none');
        break;
      }
      case 'mark_sorted': {
        if (!question) break;
        question.sorted = true;
        entry(`${step.by}: Thanks, all sorted`, 'none');
        break;
      }
      case 'post_update': {
        update = { postedBy: step.by, text: step.text };
        statuses.set(step.by, { label: 'Posted the update', tone: 'with', note: null });
        entry(`${step.by} posted: “${step.text}”`, 'none');
        break;
      }
      case 'update_reply': {
        const label = UPDATE_REPLY_LABELS[step.reply];
        statuses.set(step.by, { label, tone: replyTone(step), note: step.note ?? null });
        entry(`${step.by}: ${label}`, replyTone(step), step.note ?? null);
        break;
      }
      case 'note':
        break;
      case 'scene': {
        // The timeline is newest first, so the divider labels the moment below it.
        timeline.push({
          id: `step-${index}`,
          clock: '',
          text: `Earlier: ${placeAfterComma(moment.setting)}`,
          quote: null,
          tone: 'none',
        });
        // Later the same day: a new moment with its own starting reports.
        moment = { index: moment.index + 1, total: moments, ...step.moment };
        question = null;
        replies.clear();
        update = null;
        statuses.clear();
        for (const start of step.children) {
          const child = byId.get(start.id);
          if (!child) continue;
          child.withAdults = [...start.withAdults];
          child.report = start.report ? { ...start.report } : null;
        }
        addStartingReports(`scene-${index}`);
        break;
      }
    }
  }

  let questionPanel: QuestionPanel | null = null;
  if (question) {
    const { askedBy, childId, text, sorted } = question;
    const rows: ReplyRow[] = outing.adults
      .filter((adult) => adult !== askedBy)
      .map((adult) => {
        const reply = replies.get(adult);
        return reply
          ? { adult, label: reply.label, note: reply.note, replied: true }
          : { adult, label: 'No reply yet', note: null, replied: false };
      });
    questionPanel = {
      askedBy,
      childName: byId.get(childId)!.name,
      text,
      rows,
      repliedCount: rows.filter((r) => r.replied).length,
      sorted,
    };
  }

  const people: PersonCard[] =
    outing.children.length > 0
      ? []
      : outing.adults.map((name) => {
          const status = statuses.get(name);
          if (status) return { name, badge: status.label, tone: status.tone, note: status.note };
          const badge = update ? 'No reply yet' : (outing.idleStatus ?? 'In the group');
          return { name, badge, tone: 'none', note: null };
        });

  return {
    now,
    clock: clock(now),
    moment,
    children: children.map((c) => childCard(c, now)),
    people,
    question: questionPanel,
    update,
    timeline: timeline.reverse(),
  };
}
