import type { ParticipantInfo, StatementRow } from './statement';
import { alertOrder, alertView, type AlertViewInput } from './alert-view';

const MIN = 60_000;
const now = new Date('2026-12-25T12:00:00.000Z');
const ago = (m: number) => new Date(now.getTime() - m * MIN);

const info = (id: string, current = true): [string, ParticipantInfo] => [
  id,
  { participantId: id, displayName: id, current },
];
const people = (...extra: [string, ParticipantInfo][]) =>
  new Map<string, ParticipantInfo>([info('organizer'), info('sam'), info('alex'), ...extra]);

const alert = (over = {}) => ({
  id: 'a1',
  childId: 'c1',
  raisedByMemberId: 'sam' as string | null,
  note: 'Near the pool',
  questionId: null,
  status: 'open' as const,
  tappedAt: ago(10),
  receivedAt: ago(10),
  late: false,
  closedAt: null,
  closedByMemberId: null,
  closedByOrganizer: false,
  reunitedWith: null,
  ...over,
});
let n = 0;
const resp = (memberId: string | null, m: number, kind = 'checking') => ({
  id: `r${++n}`,
  seq: BigInt(n),
  memberId,
  kind: kind as 'checking',
  place: null,
  observedAt: null,
  note: null,
  tappedAt: ago(m),
  receivedAt: ago(m),
  late: false,
});

const build = (over: Partial<AlertViewInput> = {}, at = now) =>
  alertView(
    {
      alert: alert(),
      childName: 'Mia',
      responses: [],
      recipients: [{ memberId: 'alex' }, { memberId: null }],
      deliveries: [],
      statements: [],
      participants: people(),
      viewerId: 'alex',
      viewerIsManager: false,
      ...over,
    },
    at,
  );

describe('alertView', () => {
  it('asks current participants except the raiser', () => {
    const v = build();
    expect(v.people.map((p) => p.by.participantId).sort()).toEqual(['alex', 'organizer']);
    expect(v.askedCount).toBe(2);
    expect(v.respondedCount).toBe(0);
  });

  it('counts responses and uses the latest per person', () => {
    const v = build({
      responses: [resp('alex', 5, 'acknowledge'), resp('alex', 2, 'checking')],
    });
    expect(v.respondedCount).toBe(1);
    expect(v.people.find((p) => p.by.participantId === 'alex')?.latest?.kind).toBe('checking');
  });

  it('shows a leaver who responded as left but does not count them', () => {
    const v = build({
      participants: people(info('gone', false)),
      responses: [resp('gone', 4)],
    });
    const gone = v.people.find((p) => p.by.participantId === 'gone');
    expect(gone?.by.left).toBe(true);
    expect(v.askedCount).toBe(2);
    expect(v.respondedCount).toBe(0);
  });

  it('omits a leaver who never responded', () => {
    const v = build({ participants: people(info('gone', false)) });
    expect(v.people.some((p) => p.by.participantId === 'gone')).toBe(false);
  });

  it('hides notification from a guest viewer', () => {
    expect(build().people.every((p) => p.notification === null)).toBe(true);
  });

  it('gives a manager notification, null for people without a recipient row', () => {
    const v = build({
      viewerIsManager: true,
      viewerId: 'organizer',
      participants: people(info('late')),
      recipients: [{ memberId: 'alex' }],
      deliveries: [
        { memberId: 'alex', state: 'sent', sentAt: ago(9), deviceAt: null, createdAt: ago(10) },
      ],
    });
    const by = (id: string) => v.people.find((p) => p.by.participantId === id);
    expect(by('alex')?.notification?.state).toBe('sent');
    expect(by('late')?.notification).toBeNull();
  });

  it('marks a recipient with no deliveries not_set_up', () => {
    const v = build({ viewerIsManager: true, viewerId: 'organizer' });
    expect(v.people.find((p) => p.by.participantId === 'alex')?.notification?.state).toBe(
      'not_set_up',
    );
  });

  it.each([
    ['sam', false, true],
    ['organizer', true, true],
    ['alex', true, true],
    ['alex', false, false],
  ])('viewerCanClose viewer=%s manager=%s -> %s', (viewerId, viewerIsManager, expected) => {
    expect(build({ viewerId, viewerIsManager }).viewerCanClose).toBe(expected);
  });

  it('cannot close a closed alert', () => {
    const v = build({
      alert: alert({
        status: 'mistaken',
        closedAt: ago(1),
        closedByMemberId: 'sam',
      }),
      viewerId: 'sam',
    });
    expect(v.viewerCanClose).toBe(false);
    expect(v.closedBy?.participantId).toBe('sam');
  });

  it('orders the timeline oldest first, with the close last', () => {
    const v = build({
      alert: alert({ status: 'unresolved', closedAt: ago(1), closedByOrganizer: true }),
      responses: [resp('alex', 2), resp('organizer', 6)],
    });
    expect(v.timeline.map((t) => t.kind)).toEqual(['raised', 'response', 'response', 'closed']);
    expect(v.timeline.map((t) => t.at)).toEqual([...v.timeline.map((t) => t.at)].sort());
    expect(v.closedBy?.participantId).toBe('organizer');
  });

  it('sets canConfirmReunion from the viewer statement', () => {
    const statements = [
      {
        id: 's1',
        seq: 1n,
        source: 'report',
        participantId: 'alex',
        childId: 'c1',
        kind: 'with_me',
        place: null,
        observedAt: null,
        tappedAt: ago(2),
        receivedAt: ago(2),
        late: false,
        questionId: null,
      } as StatementRow,
    ];
    expect(build({ statements }).canConfirmReunion).toBe(true);
    expect(build({ statements, viewerId: 'sam' }).canConfirmReunion).toBe(false);
  });
});

describe('alertOrder', () => {
  const o = (status: 'open' | 'reunited', r: number, c: number | null = null) => ({
    status,
    receivedAt: ago(r),
    closedAt: c === null ? null : ago(c),
  });
  it('open first newest first, then closed by closedAt newest first', () => {
    const list = [o('reunited', 30, 5), o('open', 20), o('reunited', 40, 2), o('open', 10)];
    const sorted = [...list].sort(alertOrder);
    expect(sorted.map((a) => [a.status, a.receivedAt.getTime()])).toEqual([
      ['open', ago(10).getTime()],
      ['open', ago(20).getTime()],
      ['reunited', ago(40).getTime()],
      ['reunited', ago(30).getTime()],
    ]);
  });
});
