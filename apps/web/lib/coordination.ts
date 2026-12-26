/**
 * Wording and freshness rules for the coordination dashboard. Pure functions (no React),
 * so the honesty rules are unit-tested on their own, like lib/demo/engine.ts.
 * Every age is counted against `now`, which the caller keeps in server time.
 */
import {
  FRESH_MINUTES,
  type AlertLastSeen,
  type AlertPerson,
  type AlertResponseKindValue,
  type AlertView,
  type NotificationState,
  type ChildState,
  type ChildStatus,
  type QuestionView,
  type ReplyKindValue,
  type ReportKindValue,
  type StatementView,
  type TimelineEntry,
} from '@rallvo/shared';
import { formatAge, formatAgo, formatClock } from './whereabouts';

const MINUTE_MS = 60_000;

export const REPORT_LABELS: Record<ReportKindValue, string> = {
  with_me: 'With me now',
  can_see: 'I can see them',
  saw_earlier: 'I saw them earlier',
  no_longer: 'No longer with me',
};

export const REPLY_LABELS: Record<ReplyKindValue, string> = {
  with_me: 'With me now',
  can_see: 'I can see them',
  saw_earlier: 'Saw them earlier',
  not_with_me: 'Not with me',
  checking: 'Checking',
  unable: 'Unable to check',
};

type WithNow = ChildStatus['withNow'][number];

const isFreshAt = (iso: string, now: number) => now - Date.parse(iso) < FRESH_MINUTES * MINUTE_MS;

/** The "with me now" claims that are still recent at `now`. */
export function freshWithNow(child: ChildStatus, now: number): WithNow[] {
  return child.withNow.filter((w) => isFreshAt(w.since, now));
}

/** True when `b` is newer than `a`: by receivedAt, ties by id (the order the server uses). */
function isNewer(b: StatementView, a: StatementView): boolean {
  const diff = Date.parse(b.receivedAt) - Date.parse(a.receivedAt);
  return diff > 0 || (diff === 0 && b.id > a.id);
}

const newest = (list: StatementView[]): StatementView | null =>
  list.length === 0 ? null : list.reduce((a, b) => (isNewer(b, a) ? b : a));

/**
 * Rule 2 among the can_see / saw_earlier statements the card carries: the newest fresh one at
 * `now`; only if none is fresh, the newest one (which makes the badge show the past state).
 */
function newestSighting(child: ChildStatus, now: number): StatementView | null {
  const sightings = [child.latest, ...child.others].filter(
    (s): s is StatementView => s !== null && (s.kind === 'can_see' || s.kind === 'saw_earlier'),
  );
  return newest(sightings.filter((s) => isFreshAt(s.at, now))) ?? newest(sightings);
}

/**
 * The child's state at `now`, re-derived from the timestamps so a claim or sighting goes
 * past on time even between polls or while offline. Same order as the server:
 * fresh with-claims, then the newest sighting, then a lapsed with-claim.
 */
export function displayState(child: ChildStatus, now: number): ChildState {
  if (freshWithNow(child, now).length > 0) return 'with';
  if (child.state === 'unclaimed' || child.state === 'none') return child.state;
  const sighting = newestSighting(child, now);
  if (sighting) {
    if (!isFreshAt(sighting.at, now)) return 'stale';
    return sighting.kind === 'can_see' ? 'seen' : 'earlier';
  }
  return 'stale';
}

/**
 * The newest fresh with_me claim as a statement. `latest` carries it (with its place) unless a
 * late claim arrived last and has lapsed first; then it is rebuilt from the withNow entry, which
 * has who and when but no place.
 */
function freshClaim(child: ChildStatus, now: number): StatementView | null {
  const fresh = freshWithNow(child, now);
  const latest = child.latest;
  if (
    latest?.kind === 'with_me' &&
    fresh.some((w) => w.participantId === latest.by.participantId && w.since === latest.at)
  ) {
    return latest;
  }
  const w = fresh[0];
  if (!w) return null;
  return {
    id: `with-${w.participantId}-${w.since}`,
    source: 'report',
    by: { participantId: w.participantId, displayName: w.displayName, left: false },
    kind: 'with_me',
    place: null,
    observedAt: null,
    at: w.since,
    receivedAt: w.since,
    late: false,
    questionId: null,
    note: null,
  };
}

/**
 * The one statement the badge is about at `now`, for the badge and the line under it alike:
 * the newest fresh with_me claim, else the newest sighting, else the lapsed claim; for
 * unclaimed the server's latest (null when only adults who left reported).
 */
export function badgeStatement(child: ChildStatus, now: number): StatementView | null {
  const state = displayState(child, now);
  switch (state) {
    case 'with':
      return freshClaim(child, now);
    case 'unclaimed':
      return child.latest;
    case 'seen':
    case 'earlier':
      return newestSighting(child, now);
    case 'stale':
      return newestSighting(child, now) ?? child.latest;
    case 'none':
      return null;
  }
}

const ALSO_MAX = 2;

/**
 * The "Also:" lines under the badge line. The UI never drops information: when the line is not
 * about `child.latest`, `latest` comes first. Then the other statements, at most 2, and the
 * count of the rest.
 */
export function alsoStatements(
  child: ChildStatus,
  about: StatementView | null,
): { first: StatementView | null; others: StatementView[]; more: number } {
  const latest = child.latest;
  const first = latest && latest.id !== about?.id ? latest : null;
  const rest = child.others.filter((s) => s.id !== about?.id && s.id !== first?.id);
  return {
    first,
    others: rest.slice(0, ALSO_MAX),
    more: child.othersMore + Math.max(0, rest.length - ALSO_MAX),
  };
}

export function tone(state: ChildState): 'with' | 'seen' | 'none' {
  switch (state) {
    case 'with':
      return 'with';
    case 'seen':
      return 'seen';
    default:
      return 'none';
  }
}

const isYou = (s: StatementView, viewerId: string) => s.by.participantId === viewerId;

function reporter(s: StatementView | null, viewerId: string): string {
  if (!s) return 'Someone';
  return isYou(s, viewerId) ? 'You' : s.by.displayName;
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** When the past-state information was given. */
function staleSince(child: ChildStatus, now: number): number | null {
  const s = badgeStatement(child, now);
  if (s) return Date.parse(s.at);
  const times = child.withNow.map((w) => Date.parse(w.since));
  return times.length > 0 ? Math.max(...times) : null;
}

export function badgeText(child: ChildStatus, viewerId: string, now: number): string {
  const state = displayState(child, now);
  switch (state) {
    case 'with': {
      const fresh = freshWithNow(child, now);
      const you = fresh.some((w) => w.participantId === viewerId) ? ['you'] : [];
      const others = fresh.filter((w) => w.participantId !== viewerId).map((w) => w.displayName);
      return `With ${joinNames([...you, ...others])}`;
    }
    case 'seen':
      return `${reporter(badgeStatement(child, now), viewerId)} can see them`;
    case 'earlier':
      return `${reporter(badgeStatement(child, now), viewerId)} saw them earlier`;
    case 'stale':
      return pastText(child, viewerId, now);
    case 'unclaimed':
      return "No one has said they're with them";
    case 'none':
      return 'No update yet';
  }
}

/**
 * The past state: what the last statement said, in past tense, with its time, e.g.
 * "Sam was with them · 40 min ago", "You were with them · 40 min ago", "Sam saw them · 40 min
 * ago". When no statement is known, just the time. No label and no warning: an old update is
 * simply old.
 */
export function pastText(child: ChildStatus, viewerId: string, now: number): string {
  const at = staleSince(child, now);
  if (at === null) return 'No update yet';
  const ago = formatAgo(at, now);
  const s = badgeStatement(child, now);
  if (s?.kind === 'with_me') {
    return `${isYou(s, viewerId) ? 'You were' : `${s.by.displayName} was`} with them · ${ago}`;
  }
  if (s?.kind === 'can_see' || s?.kind === 'saw_earlier') {
    return `${reporter(s, viewerId)} saw them · ${ago}`;
  }
  return ago;
}

function phrase(s: StatementView, child: string, viewerId: string, now: number): string {
  const you = isYou(s, viewerId);
  const left = s.by.left ? ' (left the group)' : '';
  const name = you ? 'You' : `${s.by.displayName}${left}`;
  const fresh = isFreshAt(s.at, now);
  switch (s.kind) {
    case 'with_me':
      if (you) return fresh ? `You're with ${child}` : `You were with ${child}`;
      return `${name} ${fresh ? 'is' : 'was'} with ${child}`;
    case 'can_see':
      return `${name} ${fresh ? 'can' : 'could'} see ${child}`;
    case 'saw_earlier':
      return `${name} saw ${child} earlier`;
    case 'no_longer':
      return you ? `You're no longer with ${child}` : `${name} is no longer with ${child}`;
    case 'not_with_me':
      return you ? `You aren't with ${child}` : `${name} isn't with ${child}`;
    case 'checking':
      return you ? "You're checking" : `${name} is checking`;
    case 'unable':
      return you ? "You can't check right now" : `${name} can't check right now`;
  }
}

/** e.g. "Sam can see Mia, by the steps · 4 min ago". */
export function statementLine(
  s: StatementView,
  childName: string,
  viewerId: string,
  now: number,
): string {
  let line = phrase(s, childName, viewerId, now);
  if (s.place) line += `, ${s.place}`;
  if (s.kind === 'saw_earlier' && s.observedAt) {
    const before = Math.max(
      0,
      Math.round((Date.parse(s.at) - Date.parse(s.observedAt)) / MINUTE_MS),
    );
    line += ` (about ${formatAge(0, before * MINUTE_MS)} before)`;
  }
  line += ` · ${formatAgo(Date.parse(s.at), now)}`;
  if (s.late) {
    line += ` · Sent late: tapped ${formatClock(Date.parse(s.at))}, arrived ${formatClock(Date.parse(s.receivedAt))}`;
  }
  return line;
}

/** e.g. "Where is Mia? · asked by Sam · 3 of 5 replied". */
export function questionSummary(q: QuestionView): string {
  return `Where is ${q.childName}? · asked by ${q.askedBy.displayName} · ${q.repliedCount} of ${q.askedCount} replied`;
}

export function outcomeText(entry: Extract<TimelineEntry, { kind: 'closed' }>): string {
  switch (entry.outcome) {
    case 'resolved':
      return entry.sortedWith ? `Sorted: with ${entry.sortedWith}` : 'Sorted';
    case 'unresolved':
      return 'Closed without an answer';
    case 'canceled':
      return 'Cancelled';
  }
}

export const ALERT_RESPONSE_LABELS: Record<AlertResponseKindValue, string> = {
  acknowledge: 'Acknowledge',
  checking: "I'm checking",
  can_see: 'I can see them now',
  saw_earlier: 'I saw them earlier',
  with_child: "I'm with them",
  staff_contacted: 'I told venue staff',
};

/** The guidance shown in the raise sheet, on every open alert and with any failed urgent action. */
export const URGENT_HELP =
  "If a child is missing or in danger, tell a lifeguard, venue or security staff, or call 911 now. Don't wait for replies here. Rallvo doesn't contact anyone for you.";

/** "2 of 5 responded". */
export const alertCountsLine = (view: Pick<AlertView, 'respondedCount' | 'askedCount'>): string =>
  `${view.respondedCount} of ${view.askedCount} responded`;

/** How the alert ended: "Reunited: with Sam", "Closed: raised by mistake", "Closed without resolving". */
export function alertOutcomeLine(view: Pick<AlertView, 'status' | 'reunitedWith'>): string {
  switch (view.status) {
    case 'reunited':
      return view.reunitedWith ? `Reunited: with ${view.reunitedWith}` : 'Reunited';
    case 'mistaken':
      return 'Closed: raised by mistake';
    case 'unresolved':
      return 'Closed without resolving';
    case 'open':
      return '';
  }
}

/** Per asked person: their latest response, or "No response yet". */
export function alertPersonLine(person: AlertPerson, viewerId: string, now: number): string {
  const you = person.by.participantId === viewerId;
  const name = you ? 'You' : person.by.displayName;
  const left = person.by.left && !you ? ' (left the group)' : '';
  const r = person.latest;
  if (!r) return `${name}${left}: No response yet`;
  let line: string;
  if (r.kind === 'staff_contacted') {
    line = you ? 'You say you told venue staff' : `${name}${left} says they told venue staff`;
    if (r.note) line += ` (${r.note})`;
  } else {
    line = `${name}${left}: ${ALERT_RESPONSE_LABELS[r.kind]}`;
    if (r.place) line += `, ${r.place}`;
    if (r.kind === 'saw_earlier' && r.observedAt) {
      const before = Math.max(
        0,
        Math.round((Date.parse(r.at) - Date.parse(r.observedAt)) / MINUTE_MS),
      );
      line += ` (about ${formatAge(0, before * MINUTE_MS)} before)`;
    }
  }
  return `${line} · ${formatAgo(Date.parse(r.at), now)}`;
}

/** The organizer's per-person notification status. Never "seen" or "read". */
export function notificationLabel(state: NotificationState, at: string | null): string {
  const time = at ? ` ${formatClock(Date.parse(at))}` : '';
  switch (state) {
    case 'device':
      return `Reached their device${time}`;
    case 'sent':
      return `Notification sent${time}`;
    case 'pending':
      return 'Sending…';
    case 'failed':
      return "Notification didn't go through";
    case 'not_set_up':
      return 'Notifications not set up';
  }
}

const LAST_SEEN_LABELS: Record<AlertLastSeen['kind'], string> = {
  with_me: 'with them',
  can_see: 'could see them',
  saw_earlier: 'saw them earlier',
};

/** e.g. "Last reported: Sam could see them, by the steps · 4 min ago", or "No reports yet". */
export function lastSeenLine(lastSeen: AlertLastSeen | null, now: number): string {
  if (!lastSeen) return 'No reports yet';
  let line = `Last reported: ${lastSeen.by.displayName} ${LAST_SEEN_LABELS[lastSeen.kind]}`;
  if (lastSeen.place) line += `, ${lastSeen.place}`;
  line += ` · ${formatAgo(Date.parse(lastSeen.at), now)}`;
  return line;
}

const PILL_DOT: Record<ReturnType<typeof tone>, string> = {
  with: 'bg-teal',
  seen: 'bg-coral',
  none: 'bg-muted',
};

/** The colour class of the small dot on a child's pill, from the §5 state colour. */
export const pillDot = (child: ChildStatus, now: number): string =>
  PILL_DOT[tone(displayState(child, now))];

/** A short status for a child's pill: "With you", "Sam can see them", "Saw earlier", ... */
export function pillStatus(child: ChildStatus, viewerId: string, now: number): string {
  switch (displayState(child, now)) {
    case 'earlier':
      return 'Saw earlier';
    case 'stale': {
      const at = staleSince(child, now);
      return at === null ? 'No update yet' : formatAgo(at, now);
    }
    case 'unclaimed':
      return 'No one with them';
    case 'none':
      return 'No update yet';
    default:
      return badgeText(child, viewerId, now);
  }
}
