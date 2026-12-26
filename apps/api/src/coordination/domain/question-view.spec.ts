import type { TimelineEntry } from '@rallvo/shared';
import type { ParticipantInfo } from './statement';
import { questionView } from './question-view';
import { remindGate } from './question-view';

const MIN = 60_000;
const now = new Date('2026-12-25T12:00:00.000Z');
const ago = (m: number) => new Date(now.getTime() - m * MIN);

const info = (id: string, current = true): [string, ParticipantInfo] => [
  id,
  { participantId: id, displayName: id, current },
];
const people = (...extra: [string, ParticipantInfo][]) =>
  new Map<string, ParticipantInfo>([info('organizer'), info('sam'), info('alex'), ...extra]);

const question = (over: Record<string, unknown> = {}) => ({
  id: 'q1',
  childId: 'c1',
  askedById: 'sam',
  text: 'Where is Mia?',
  status: 'open' as const,
  createdAt: ago(10),
  closedAt: null,
  closedById: null,
  sortedWith: null,
  ...over,
});
let seqN = 0;
const reply = (id: string, participantId: string, m: number, kind = 'checking', over = {}) => ({
  id,
  seq: BigInt(++seqN),
  participantId,
  kind: kind as 'checking',
  place: null,
  observedAt: null,
  tappedAt: ago(m),
  receivedAt: ago(m),
  late: false,
  reportId: null as string | null,
  ...over,
});

const view = (over: Record<string, unknown> = {}) =>
  questionView({
    question: question(),
    replies: [],
    reminders: [],
    childName: 'Mia',
    participants: people(),
    viewerId: 'alex',
    viewerIsManager: false,
    withNowNames: [],
    now,
    ...over,
  } as Parameters<typeof questionView>[0]);

describe('questionView', () => {
  it('asker not asked', () => {
    const v = view();
    expect(v.asked.map((a) => a.by.participantId).sort()).toEqual(['alex', 'organizer']);
    expect(v.askedCount).toBe(2);
  });

  it('no reply shows latest null', () => {
    const v = view();
    expect(v.asked.every((a) => a.latest === null)).toBe(true);
    expect(v.repliedCount).toBe(0);
    expect(v.remindableCount).toBe(1); // the viewer (alex) is never counted
  });

  it('latest reply wins', () => {
    const v = view({
      replies: [reply('r1', 'alex', 5), reply('r2', 'alex', 2, 'can_see')],
    });
    const alex = v.asked.find((a) => a.by.participantId === 'alex');
    expect(alex?.latest?.kind).toBe('can_see');
    expect(v.repliedCount).toBe(1);
    expect(v.remindableCount).toBe(1);
  });

  it('same receivedAt: the reply with the higher seq is the latest', () => {
    const v = view({
      replies: [
        reply('zzz', 'alex', 2, 'checking', { seq: BigInt(1) }),
        reply('aaa', 'alex', 2, 'can_see', { seq: BigInt(2) }),
      ],
    });
    expect(v.asked.find((a) => a.by.participantId === 'alex')?.latest?.kind).toBe('can_see');
  });

  it('left replier dropped from counts but kept in timeline', () => {
    const v = view({
      participants: people(info('gone', false)),
      replies: [reply('r1', 'gone', 3)],
    });
    expect(v.askedCount).toBe(2);
    expect(v.repliedCount).toBe(0);
    const entry = v.timeline.find((t) => t.kind === 'reply');
    expect(entry && entry.kind === 'reply' && entry.by.left).toBe(true);
  });

  it('joined later is asked', () => {
    const v = view({ participants: people(info('newbie')) });
    expect(v.askedCount).toBe(3);
    expect(v.remindableCount).toBe(2); // the viewer (alex) is never counted
  });

  it('remindableCount never counts the viewer', () => {
    // alex (the viewer) has not replied; the organizer has: nobody but the viewer is left.
    const v = view({ replies: [reply('r1', 'organizer', 2)] });
    expect(v.remindableCount).toBe(0);
    expect(view().remindableCount).toBe(1);
    expect(view({ viewerId: 'sam' }).remindableCount).toBe(2);
  });

  it('canMarkSorted needs withNow', () => {
    expect(view().canMarkSorted).toBe(false);
    expect(view({ withNowNames: ['Sam'] }).canMarkSorted).toBe(true);
    expect(
      view({ withNowNames: ['Sam'], question: question({ status: 'resolved' }) }).canMarkSorted,
    ).toBe(false);
  });

  it('remindGate 2 min spacing and cap 3', () => {
    expect(remindGate([], now)).toEqual({ ok: true });
    expect(remindGate([ago(0.5)], now)).toEqual({ ok: false, retryAfterSeconds: 90 });
    expect(remindGate([ago(2)], now)).toEqual({ ok: true });
    expect(remindGate([ago(30), ago(20), ago(10)], now)).toEqual({
      ok: false,
      retryAfterSeconds: null,
    });
    const v = view({ reminders: [{ participantId: 'sam', sentAt: ago(1), recipientCount: 2 }] });
    expect(v.remindersLeft).toBe(2);
    expect(v.remindRetryAfterSeconds).toBe(60);
    expect(view().remindRetryAfterSeconds).toBeNull();
  });

  it('viewerCanCancel for asker and managers only', () => {
    expect(view({ viewerId: 'sam' }).viewerCanCancel).toBe(true);
    expect(view({ viewerId: 'alex' }).viewerCanCancel).toBe(false);
    expect(view({ viewerId: 'alex', viewerIsManager: true }).viewerCanCancel).toBe(true);
  });

  it('reply with report counted once', () => {
    const v = view({ replies: [reply('r1', 'alex', 2, 'can_see', { reportId: 'rep1' })] });
    expect(v.repliedCount).toBe(1);
    expect(v.timeline.filter((t) => t.kind === 'reply')).toHaveLength(1);
  });

  it('timeline is oldest first with asked, reminder and closed entries', () => {
    const v = view({
      question: question({
        status: 'resolved',
        closedAt: ago(0.5),
        closedById: 'sam',
        sortedWith: 'Sam',
      }),
      replies: [reply('r1', 'alex', 6)],
      reminders: [{ participantId: 'sam', sentAt: ago(3), recipientCount: 1 }],
    });
    expect(v.timeline.map((t) => t.kind)).toEqual(['asked', 'reply', 'reminder', 'closed']);
    const closed = v.timeline[3] as Extract<TimelineEntry, { kind: 'closed' }>;
    expect(closed.sortedWith).toBe('Sam');
    expect(closed.outcome).toBe('resolved');
  });

  it('note on asked and timeline', () => {
    const v = view({
      replies: [
        reply('r1', 'alex', 3, 'checking', { note: 'Looking now' }),
        reply('r2', 'organizer', 2, 'checking'),
      ],
    });
    expect(v.asked.find((a) => a.by.participantId === 'alex')?.latest?.note).toBe('Looking now');
    expect(v.asked.find((a) => a.by.participantId === 'organizer')?.latest?.note).toBeNull();
    const notes = v.timeline.flatMap((e) => (e.kind === 'reply' ? [e.reply.note] : []));
    expect(notes).toEqual(['Looking now', null]);
  });
});
