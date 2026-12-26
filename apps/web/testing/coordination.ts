import type {
  ChildStatus,
  CoordinationResponse,
  ParticipantRef,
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

export function makeCoordination(over: Partial<CoordinationResponse> = {}): CoordinationResponse {
  return {
    serverNow: new Date(NOW).toISOString(),
    open: true,
    closedReason: null,
    viewer: { participantId: 'p-me', displayName: 'Priya', canCancelAny: false },
    participants: [],
    children: [],
    questions: [],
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
    apply: jest.fn(),
    openQuestion: jest.fn(),
    ...over,
  };
}
