import { activityFeed } from './activity-feed';
import { decodeCursor, pageAfter } from './activity-cursor';
import type {
  ActivityAlertResponseRow,
  ActivityAlertRow,
  ActivityQuestionReplyRow,
  ActivityReportRow,
  ParticipantInfo,
  QuestionInput,
  UpdateReplyRow,
  UpdateRow,
} from './statement';

const t = (s: string) => new Date(`2026-12-25T${s}Z`);
const participants = new Map<string, ParticipantInfo>([
  ['organizer', { participantId: 'organizer', displayName: 'Ada', current: true }],
  ['sam', { participantId: 'sam', displayName: 'Sam', current: true }],
  ['zed', { participantId: 'zed', displayName: 'Zed', current: false }],
]);
const childNames = new Map([['c1', 'Mia']]);
const empty = {
  reports: [] as ActivityReportRow[],
  questionReplies: [] as ActivityQuestionReplyRow[],
  questions: [] as QuestionInput[],
  reminders: [],
  updates: [] as UpdateRow[],
  updateReplies: [] as UpdateReplyRow[],
  participants,
  childNames,
};
const feed = (over: Partial<Parameters<typeof activityFeed>[0]> = {}) =>
  activityFeed({ ...empty, ...over });
const entries = (over: Partial<Parameters<typeof activityFeed>[0]> = {}) =>
  feed(over).map((f) => f.entry);

const report = (over: Partial<ActivityReportRow> = {}): ActivityReportRow => ({
  id: 'p1',
  seq: 1n,
  participantId: 'sam',
  childId: 'c1',
  kind: 'with_me',
  place: 'Pool',
  observedAt: t('10:00:00.000'),
  tappedAt: t('10:01:00.000'),
  receivedAt: t('10:01:30.000'),
  late: false,
  ...over,
});
const question = (over: Partial<QuestionInput> = {}): QuestionInput => ({
  id: 'q1',
  childId: 'c1',
  askedById: 'organizer',
  text: 'Where is Mia?',
  status: 'open',
  createdAt: t('10:00:00.000'),
  closedAt: null,
  closedById: null,
  sortedWith: null,
  ...over,
});
const qreply = (over: Partial<ActivityQuestionReplyRow> = {}): ActivityQuestionReplyRow => ({
  id: 'qr1',
  seq: 2n,
  questionId: 'q1',
  participantId: 'sam',
  kind: 'checking',
  note: 'On it',
  reportId: null,
  tappedAt: t('10:02:00.000'),
  receivedAt: t('10:02:00.000'),
  late: false,
  ...over,
});
const alert = (over: Partial<ActivityAlertRow> = {}): ActivityAlertRow => ({
  id: 'a1',
  childId: 'c1',
  raisedById: 'organizer',
  note: 'Near the pool',
  status: 'open',
  tappedAt: t('11:00:00.000'),
  receivedAt: t('11:00:00.000'),
  late: false,
  closedAt: null,
  closedById: null,
  ...over,
});
const aresp = (over: Partial<ActivityAlertResponseRow> = {}): ActivityAlertResponseRow => ({
  id: 'ar1',
  seq: 5n,
  alertId: 'a1',
  participantId: 'sam',
  kind: 'checking',
  note: null,
  reportId: null,
  tappedAt: t('11:01:00.000'),
  receivedAt: t('11:01:00.000'),
  late: false,
  ...over,
});
const upd = (over: Partial<UpdateRow> = {}): UpdateRow => ({
  id: 'u1',
  seq: 7n,
  postedById: 'sam',
  text: 'Meet at the gate',
  tappedAt: t('12:00:00.000'),
  receivedAt: t('12:00:00.000'),
  late: false,
  status: 'open',
  closedAt: null,
  closedById: null,
  ...over,
});
const ureply = (over: Partial<UpdateReplyRow> = {}): UpdateReplyRow => ({
  id: 'ur1',
  seq: 8n,
  updateId: 'u1',
  participantId: 'organizer',
  kind: 'in',
  note: 'Coming',
  tappedAt: t('12:01:00.000'),
  receivedAt: t('12:01:00.000'),
  late: false,
  ...over,
});
const ref = (id: string, displayName: string, left = false) => ({
  participantId: id,
  displayName,
  left,
});

describe('activityFeed entry kinds', () => {
  it('report', () => {
    expect(entries({ reports: [report()] })).toEqual([
      {
        id: 'report:p1',
        at: t('10:01:30.000').toISOString(),
        tappedAt: t('10:01:00.000').toISOString(),
        late: false,
        by: ref('sam', 'Sam'),
        kind: 'report',
        childName: 'Mia',
        report: 'with_me',
        place: 'Pool',
        observedAt: t('10:00:00.000').toISOString(),
        note: null,
      },
    ]);
  });

  it('question asked and closed', () => {
    const q = question({
      status: 'resolved',
      closedAt: t('10:30:00.000'),
      closedById: 'sam',
      sortedWith: 'Priya',
    });
    expect(entries({ questions: [q] })).toEqual([
      {
        id: 'question_closed:q1',
        at: t('10:30:00.000').toISOString(),
        tappedAt: null,
        late: false,
        by: ref('sam', 'Sam'),
        kind: 'question_closed',
        childName: 'Mia',
        outcome: 'resolved',
        sortedWith: 'Priya',
      },
      {
        id: 'question:q1',
        at: t('10:00:00.000').toISOString(),
        tappedAt: null,
        late: false,
        by: ref('organizer', 'Ada'),
        kind: 'question_asked',
        childName: 'Mia',
        text: 'Where is Mia?',
      },
    ]);
  });

  it('question reply without a report', () => {
    expect(entries({ questions: [question()], questionReplies: [qreply()] })[0]).toEqual({
      id: 'question_reply:qr1',
      at: t('10:02:00.000').toISOString(),
      tappedAt: t('10:02:00.000').toISOString(),
      late: false,
      by: ref('sam', 'Sam'),
      kind: 'question_reply',
      childName: 'Mia',
      reply: 'checking',
      note: 'On it',
    });
  });

  it('reminder', () => {
    expect(
      entries({
        questions: [question()],
        reminders: [
          {
            id: 'm1',
            questionId: 'q1',
            participantId: 'organizer',
            sentAt: t('10:05:00.000'),
            recipientCount: 3,
          },
        ],
      })[0],
    ).toEqual({
      id: 'reminder:m1',
      at: t('10:05:00.000').toISOString(),
      tappedAt: null,
      late: false,
      by: ref('organizer', 'Ada'),
      kind: 'reminder',
      childName: 'Mia',
      recipientCount: 3,
    });
  });

  it('alert raised, response, closed', () => {
    const e = entries({
      alerts: [alert({ status: 'reunited', closedAt: t('11:30:00.000'), closedById: 'organizer' })],
      alertResponses: [aresp({ note: 'Looking' })],
    });
    expect(e.map((x) => x.kind)).toEqual(['alert_closed', 'alert_response', 'alert_raised']);
    expect(e[0]).toMatchObject({
      childName: 'Mia',
      outcome: 'reunited',
      by: ref('organizer', 'Ada'),
    });
    expect(e[1]).toMatchObject({ response: 'checking', note: 'Looking', childName: 'Mia' });
    expect(e[2]).toMatchObject({
      note: 'Near the pool',
      tappedAt: t('11:00:00.000').toISOString(),
    });
  });

  it('update posted, reply, closed', () => {
    const e = entries({
      updates: [upd({ status: 'closed', closedAt: t('12:30:00.000'), closedById: 'organizer' })],
      updateReplies: [ureply()],
    });
    expect(e).toEqual([
      {
        id: 'update_closed:u1',
        at: t('12:30:00.000').toISOString(),
        tappedAt: null,
        late: false,
        by: ref('organizer', 'Ada'),
        kind: 'update_closed',
      },
      {
        id: 'update_reply:ur1',
        at: t('12:01:00.000').toISOString(),
        tappedAt: t('12:01:00.000').toISOString(),
        late: false,
        by: ref('organizer', 'Ada'),
        kind: 'update_reply',
        reply: 'in',
        note: 'Coming',
      },
      {
        id: 'update:u1',
        at: t('12:00:00.000').toISOString(),
        tappedAt: t('12:00:00.000').toISOString(),
        late: false,
        by: ref('sam', 'Sam'),
        kind: 'update_posted',
        text: 'Meet at the gate',
      },
    ]);
  });
});

describe('activityFeed rules', () => {
  it('orders by server time with seq ties', () => {
    const same = t('10:00:00.000');
    const r = (id: string, seq: bigint) => report({ id, seq, tappedAt: same, receivedAt: same });
    const ids = entries({ reports: [r('a', 1n), r('b', 3n), r('c', 2n)] }).map((e) => e.id);
    expect(ids).toEqual(['report:b', 'report:c', 'report:a']);
  });

  it('typeRank orders different kinds at the same time, ahead of seq and id', () => {
    const same = t('10:00:00.000');
    const e = entries({
      questions: [question({ id: 'q1', createdAt: same })],
      updates: [upd({ id: 'u1', seq: 7n, receivedAt: same, tappedAt: same })],
    });
    // seq (7 > 0) alone would put the update first; typeRank puts the question first.
    expect(e.map((x) => x.id)).toEqual(['question:q1', 'update:u1']);
  });

  it('alert-written report carries no note when alerts are off', () => {
    const e = entries({
      reports: [report({ id: 'aw' })],
      alertResponses: [aresp({ kind: 'with_child', reportId: 'aw', note: 'Found' })],
    });
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({ kind: 'report', note: null });
    const on = entries({
      reports: [report({ id: 'aw' })],
      alerts: [alert()],
      alertResponses: [aresp({ kind: 'with_child', reportId: 'aw', note: 'Found' })],
    });
    expect(on.find((x) => x.kind === 'report')).toMatchObject({ note: 'Found' });
  });

  it('late tap sorts by server time', () => {
    const late = report({
      id: 'late',
      seq: 9n,
      tappedAt: t('09:00:00.000'),
      receivedAt: t('10:10:00.000'),
      late: true,
    });
    const e = entries({ reports: [report(), late] });
    expect(e[0]).toMatchObject({ id: 'report:late', late: true });
    expect(e[0]?.tappedAt).toBe(t('09:00:00.000').toISOString());
  });

  it('reply-written report shown once with place and note', () => {
    const e = entries({
      questions: [question()],
      reports: [report({ id: 'rw', place: 'Cafe' })],
      questionReplies: [qreply({ kind: 'with_me', reportId: 'rw', note: 'With me' })],
    });
    expect(e.filter((x) => x.kind === 'report' || x.kind === 'question_reply')).toHaveLength(1);
    expect(e.find((x) => x.kind === 'report')).toMatchObject({ place: 'Cafe', note: 'With me' });
  });

  it('replaced update has no closed entry', () => {
    const e = entries({
      updates: [upd({ status: 'replaced', closedAt: t('12:10:00.000'), closedById: 'sam' })],
    });
    expect(e.map((x) => x.kind)).toEqual(['update_posted']);
  });

  it('alerts hidden when off but alert-written reports remain', () => {
    const e = entries({
      reports: [report({ id: 'aw' })],
      alertResponses: [aresp({ kind: 'with_child', reportId: 'aw', note: 'Found' })],
      questions: [],
    });
    expect(e.map((x) => x.kind)).toEqual(['report']);
    const on = entries({
      reports: [report({ id: 'aw' })],
      alerts: [alert()],
      alertResponses: [aresp({ kind: 'with_child', reportId: 'aw' })],
    });
    expect(on.map((x) => x.kind).sort()).toEqual(['alert_raised', 'report']);
  });

  it('left adult marked', () => {
    const e = entries({ reports: [report({ participantId: 'zed' })] });
    expect(e[0]?.by).toEqual(ref('zed', 'Zed', true));
  });

  it('every page join equals the full feed (random feeds with ties)', () => {
    let s = 99;
    const rnd = (m: number) => ((s = (s * 1103515245 + 12345) & 0x7fffffff), s % m);
    for (let round = 0; round < 30; round++) {
      const slot = () => t(`10:0${rnd(3)}:00.000`);
      const reports = Array.from({ length: rnd(15) }, (_, i) =>
        report({ id: `p${i}`, seq: BigInt(100 + i), receivedAt: slot() }),
      );
      const updates = Array.from({ length: rnd(5) }, (_, i) =>
        upd({
          id: `u${i}`,
          seq: BigInt(200 + i),
          receivedAt: slot(),
          status: i % 2 ? 'closed' : 'open',
          closedAt: slot(),
          closedById: 'sam',
        }),
      );
      const questions = Array.from({ length: rnd(5) }, (_, i) =>
        question({ id: `q${i}`, createdAt: slot() }),
      );
      const full = feed({ reports, updates, questions });
      const size = 1 + rnd(9);
      const joined: string[] = [];
      let key = null as ReturnType<typeof decodeCursor>;
      for (let g = 0; g < 200; g++) {
        const page = pageAfter(full, key, size);
        joined.push(...page.entries.map((x) => x.id));
        if (!page.cursor) break;
        key = decodeCursor(page.cursor);
      }
      expect(joined).toEqual(full.map((f) => f.entry.id));
      expect(new Set(joined).size).toBe(joined.length);
    }
  });
});
