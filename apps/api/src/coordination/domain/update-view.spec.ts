import type { ParticipantInfo, UpdateReplyRow, UpdateRow } from './statement';
import { updateView } from './update-view';

const t = (s: string) => new Date(`2026-12-25T${s}:00.000Z`);
const info = (id: string, current = true): [string, ParticipantInfo] => [
  id,
  { participantId: id, displayName: id, current },
];
const people = (...extra: [string, ParticipantInfo][]) =>
  new Map<string, ParticipantInfo>([info('organizer'), info('sam'), info('alex'), ...extra]);

const update = (over: Partial<UpdateRow> = {}): UpdateRow => ({
  id: 'u1',
  seq: 1n,
  postedById: 'sam',
  text: 'Meet at the gate',
  tappedAt: t('10:00'),
  receivedAt: t('10:00'),
  late: false,
  status: 'open',
  closedAt: null,
  closedById: null,
  ...over,
});
let n = 1;
const reply = (
  participantId: string,
  at: string,
  kind: UpdateReplyRow['kind'],
  note = null as string | null,
): UpdateReplyRow => ({
  id: `r${++n}`,
  seq: BigInt(n),
  updateId: 'u1',
  participantId,
  kind,
  note,
  tappedAt: t(at),
  receivedAt: t(at),
  late: false,
});
const base = { viewerId: 'alex', viewerIsManager: false, open: true };

describe('updateView', () => {
  it('poster is not asked', () => {
    const v = updateView({ ...base, update: update(), replies: [], participants: people() });
    expect(v.asked.map((a) => a.by.participantId)).toEqual(['organizer', 'alex']);
    expect(v.askedCount).toBe(2);
    expect(v.postedBy.displayName).toBe('sam');
  });

  it('latest update reply wins', () => {
    const v = updateView({
      ...base,
      update: update(),
      replies: [reply('alex', '10:05', 'in'), reply('alex', '10:09', 'on_my_way', 'Parking')],
      participants: people(),
    });
    const alex = v.asked.find((a) => a.by.participantId === 'alex');
    expect(alex?.latest).toEqual({
      kind: 'on_my_way',
      note: 'Parking',
      at: t('10:09').toISOString(),
      late: false,
    });
    expect(v.repliedCount).toBe(1);
  });

  it('left replier keeps Activity entry but leaves counts', () => {
    const v = updateView({
      ...base,
      update: update(),
      replies: [reply('zed', '10:05', 'in')],
      participants: people(info('zed', false)),
    });
    expect(v.asked.map((a) => a.by.participantId)).toEqual(['organizer', 'alex']);
    expect(v.repliedCount).toBe(0);
    expect(v.askedCount).toBe(2);
  });

  it('viewerCanReply false when closed group', () => {
    const v = updateView({
      ...base,
      open: false,
      update: update(),
      replies: [],
      participants: people(),
    });
    expect(v.viewerCanReply).toBe(false);
    expect(v.viewerCanClose).toBe(false);
  });

  it('poster cannot reply but can close; manager can close; guest cannot', () => {
    const run = (viewerId: string, viewerIsManager: boolean) =>
      updateView({
        ...base,
        viewerId,
        viewerIsManager,
        update: update(),
        replies: [],
        participants: people(),
      });
    expect(run('sam', false)).toMatchObject({ viewerCanReply: false, viewerCanClose: true });
    expect(run('organizer', true)).toMatchObject({ viewerCanReply: true, viewerCanClose: true });
    expect(run('alex', false)).toMatchObject({ viewerCanReply: true, viewerCanClose: false });
  });
});
