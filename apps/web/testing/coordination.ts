import type {
  AlertPerson,
  AlertResponseView,
  AlertView,
  ChildStatus,
  CoordinationResponse,
  ActivityEntry,
  ParticipantRef,
  PersonStatus,
  UpdateView,
  QuestionView,
  StatementView,
} from '@rallvo/shared';
import type { CoordinationCtx } from '@/components/coordination/coordination-context';

// jsdom has no crypto.randomUUID; use node's.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { randomUUID } = require('node:crypto') as typeof import('node:crypto');
Object.defineProperty(globalThis, 'crypto', { configurable: true, value: { randomUUID } });

export const NOW = Date.now();
export const minsAgo = (m: number) => new Date(NOW - m * 60_000).toISOString();
export const ME: ParticipantRef = { participantId: 'p-me', displayName: 'Priya', left: false };
export const SAM: ParticipantRef = { participantId: 'p-sam', displayName: 'Sam', left: false };

/** Fictional statement. */
export function makeStatement(over: Partial<StatementView> = {}): StatementView {
  return {
    id: 's1',
    source: 'report',
    by: SAM,
    kind: 'can_see',
    place: null,
    observedAt: null,
    at: minsAgo(4),
    receivedAt: minsAgo(4),
    late: false,
    questionId: null,
    note: null,
    ...over,
  };
}

export function makeChild(over: Partial<ChildStatus> = {}): ChildStatus {
  return {
    id: 'c1',
    name: 'Mia',
    ageRange: null,
    state: 'none',
    withNow: [],
    latest: null,
    others: [],
    othersMore: 0,
    recent: [],
    openQuestionId: null,
    openAlertId: null,
    viewerCanEndClaim: false,
    ...over,
  };
}

export function makeQuestion(over: Partial<QuestionView> = {}): QuestionView {
  return {
    id: 'q1',
    childId: 'c1',
    childName: 'Mia',
    askedBy: ME,
    text: null,
    status: 'open',
    createdAt: minsAgo(3),
    closedAt: null,
    asked: [
      { by: SAM, latest: null },
      { by: { participantId: 'p-jo', displayName: 'Jo', left: false }, latest: null },
    ],
    repliedCount: 0,
    askedCount: 2,
    remindableCount: 2,
    remindersLeft: 3,
    remindRetryAfterSeconds: null,
    canMarkSorted: true,
    viewerCanCancel: false,
    timeline: [{ kind: 'asked', at: minsAgo(3), by: ME, text: null }],
    ...over,
  };
}

export function makeAlertResponse(over: Partial<AlertResponseView> = {}): AlertResponseView {
  return {
    id: 'ar1',
    by: SAM,
    kind: 'checking',
    place: null,
    observedAt: null,
    note: null,
    at: minsAgo(1),
    receivedAt: minsAgo(1),
    late: false,
    ...over,
  };
}

export function makeAlertPerson(over: Partial<AlertPerson> = {}): AlertPerson {
  return { by: SAM, latest: null, notification: null, ...over };
}

/** Fictional open alert raised by ME about Mia; Sam and Jo are asked. */
export function makeAlert(over: Partial<AlertView> = {}): AlertView {
  const jo: ParticipantRef = { participantId: 'p-jo', displayName: 'Jo', left: false };
  return {
    id: 'al1',
    childId: 'c1',
    childName: 'Mia',
    raisedBy: ME,
    note: null,
    questionId: null,
    status: 'open',
    at: minsAgo(2),
    receivedAt: minsAgo(2),
    late: false,
    closedAt: null,
    closedBy: null,
    reunitedWith: null,
    lastSeen: null,
    people: [makeAlertPerson(), makeAlertPerson({ by: jo })],
    respondedCount: 0,
    askedCount: 2,
    viewerCanClose: true,
    canConfirmReunion: false,
    timeline: [{ kind: 'raised', at: minsAgo(2), by: ME, note: null }],
    ...over,
  };
}

export function makeCoordination(over: Partial<CoordinationResponse> = {}): CoordinationResponse {
  return {
    serverNow: new Date(NOW).toISOString(),
    open: true,
    closedReason: null,
    viewer: { participantId: 'p-me', displayName: 'Priya', canCancelAny: false },
    participants: [],
    children: [],
    questions: [],
    alertsEnabled: false,
    alerts: [],
    update: null,
    people: [],
    activity: [],
    activityCursor: null,
    ...over,
  };
}

export function makeCtx(over: Partial<CoordinationCtx> = {}): CoordinationCtx {
  return {
    call: jest.fn().mockResolvedValue(makeCoordination()),
    outingId: 'out-1',
    viewerId: 'p-me',
    now: NOW,
    canAct: true,
    reads: 0,
    apply: jest.fn(),
    openQuestion: jest.fn(),
    alertsEnabled: false,
    offline: false,
    openAlertId: () => null,
    hasOpenAlertNow: () => false,
    goToAlert: jest.fn(),
    enqueue: jest.fn(),
    ...over,
  };
}

/** Fictional group update posted by Sam; the viewer (Priya) can reply but not close. */
export function makeUpdate(over: Partial<UpdateView> = {}): UpdateView {
  return {
    id: 'u1',
    text: 'Fireworks at 9:15 by the lake',
    postedBy: SAM,
    at: minsAgo(5),
    late: false,
    asked: [{ by: ME, latest: null }],
    repliedCount: 0,
    askedCount: 1,
    viewerCanReply: true,
    viewerCanClose: false,
    ...over,
  };
}

export function makePerson(over: Partial<PersonStatus> = {}): PersonStatus {
  return { participant: SAM, role: 'organizer', state: 'idle', reply: null, ...over };
}

export function makeActivity(
  over: Partial<Extract<ActivityEntry, { kind: 'update_posted' }>> = {},
): ActivityEntry {
  return {
    id: 'update:u1',
    at: minsAgo(5),
    tappedAt: minsAgo(5),
    late: false,
    by: SAM,
    kind: 'update_posted',
    text: 'Fireworks at 9:15 by the lake',
    ...over,
  };
}
