import type { ParticipantInfo, UpdateRow } from './statement';
import { peopleStatus } from './people';
import { updateView } from './update-view';

const t = new Date('2026-12-25T10:00:00.000Z');
const participants = new Map<string, ParticipantInfo>([
  ['organizer', { participantId: 'organizer', displayName: 'Org', current: true }],
  ['sam', { participantId: 'sam', displayName: 'Sam', current: true, role: 'co_organizer' }],
  ['alex', { participantId: 'alex', displayName: 'Alex', current: true }],
  ['zed', { participantId: 'zed', displayName: 'Zed', current: false }],
]);
const order = ['organizer', 'sam', 'alex', 'zed'];
const row: UpdateRow = {
  id: 'u1',
  seq: 1n,
  postedById: 'sam',
  text: 'Gate',
  tappedAt: t,
  receivedAt: t,
  late: false,
  status: 'open',
  closedAt: null,
  closedById: null,
};
const view = (replied: boolean) =>
  updateView({
    update: row,
    replies: replied
      ? [
          {
            id: 'r1',
            seq: 2n,
            updateId: 'u1',
            participantId: 'alex',
            kind: 'in',
            note: 'Coming',
            tappedAt: t,
            receivedAt: t,
            late: false,
          },
        ]
      : [],
    participants,
    viewerId: 'alex',
    viewerIsManager: false,
    open: true,
  });

describe('peopleStatus', () => {
  it('posted / replied / waiting', () => {
    const p = peopleStatus({ update: view(true), participants, order });
    expect(p.map((x) => [x.participant.participantId, x.state, x.role])).toEqual([
      ['organizer', 'waiting', 'organizer'],
      ['sam', 'posted', 'co_organizer'],
      ['alex', 'replied', 'guest'],
    ]);
    expect(p[2]?.reply?.note).toBe('Coming');
    expect(p[0]?.reply).toBeNull();
  });

  it('idle when there is no open update', () => {
    const p = peopleStatus({ update: null, participants, order });
    expect(p.map((x) => x.state)).toEqual(['idle', 'idle', 'idle']);
    expect(p.every((x) => x.reply === null)).toBe(true);
  });

  it('waiting when asked and silent', () => {
    const p = peopleStatus({ update: view(false), participants, order });
    expect(p.find((x) => x.participant.participantId === 'alex')?.state).toBe('waiting');
  });
});
