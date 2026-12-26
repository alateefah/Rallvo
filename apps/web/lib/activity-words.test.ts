import type { ActivityEntry, PersonStatus } from '@rallvo/shared';
import { activityText, lateSuffix, personBadge, UPDATE_REPLY_LABELS } from './activity-words';
import { BANNED_COPY } from './demo/copy-rules';
import { REPORT_LABELS } from './coordination';

const ME = { participantId: 'p-me', displayName: 'Dana', left: false };
const PRIYA = { participantId: 'p-priya', displayName: 'Priya', left: false };
const GONE = { participantId: 'p-gone', displayName: 'Lee', left: true };

const base = { at: '2026-12-25T10:02:00.000Z', tappedAt: null, late: false };
const e = (id: string, by: ActivityEntry['by'], rest: object): ActivityEntry =>
  ({ ...base, id, by, ...rest }) as ActivityEntry;

describe('UPDATE_REPLY_LABELS', () => {
  it('uses the spec strings', () => {
    expect(UPDATE_REPLY_LABELS).toEqual({
      in: "I'm in",
      not_me: 'Not me',
      on_my_way: 'On my way',
      at_meeting_point: 'At the meeting point',
    });
  });
});

type Row = [string, ActivityEntry, string, string | null];
const rows: Row[] = [
  [
    'update posted (you)',
    e('update:1', ME, { kind: 'update_posted', text: 'Meet at the gate' }),
    'You posted an update',
    'Meet at the gate',
  ],
  [
    'update posted',
    e('update:1', PRIYA, { kind: 'update_posted', text: 'Meet at the gate' }),
    'Priya posted an update',
    'Meet at the gate',
  ],
  [
    'update reply (you)',
    e('update_reply:1', ME, { kind: 'update_reply', reply: 'in', note: null }),
    "You: I'm in",
    null,
  ],
  [
    'update reply with note',
    e('update_reply:2', PRIYA, { kind: 'update_reply', reply: 'on_my_way', note: 'Five min' }),
    'Priya: On my way',
    'Five min',
  ],
  [
    'update closed',
    e('update_closed:1', PRIYA, { kind: 'update_closed' }),
    'Priya closed the update',
    null,
  ],
  [
    'update closed (you)',
    e('update_closed:1', ME, { kind: 'update_closed' }),
    'You closed the update',
    null,
  ],
  [
    'report with_me',
    e('report:1', PRIYA, {
      kind: 'report',
      childName: 'Mia',
      report: 'with_me',
      place: null,
      observedAt: null,
      note: null,
    }),
    'Priya is with Mia',
    null,
  ],
  [
    'report with_me (you) and place',
    e('report:2', ME, {
      kind: 'report',
      childName: 'Mia',
      report: 'with_me',
      place: 'by the steps',
      observedAt: null,
      note: 'Snack time',
    }),
    "You're with Mia, by the steps",
    'Snack time',
  ],
  [
    'report can_see',
    e('report:3', PRIYA, {
      kind: 'report',
      childName: 'Mia',
      report: 'can_see',
      place: null,
      observedAt: null,
      note: null,
    }),
    'Priya can see Mia',
    null,
  ],
  [
    'report saw_earlier',
    e('report:4', PRIYA, {
      kind: 'report',
      childName: 'Mia',
      report: 'saw_earlier',
      place: null,
      observedAt: null,
      note: null,
    }),
    'Priya saw Mia earlier',
    null,
  ],
  [
    'report no_longer (you)',
    e('report:5', ME, {
      kind: 'report',
      childName: 'Mia',
      report: 'no_longer',
      place: null,
      observedAt: null,
      note: null,
    }),
    "You're no longer with Mia",
    null,
  ],
  [
    'question asked',
    e('question:1', PRIYA, { kind: 'question_asked', childName: 'Mia', text: 'Anyone seen her?' }),
    'Priya asked: Where is Mia?',
    'Anyone seen her?',
  ],
  [
    'question asked (you)',
    e('question:1', ME, { kind: 'question_asked', childName: 'Mia', text: null }),
    'You asked: Where is Mia?',
    null,
  ],
  [
    'question reply',
    e('question_reply:1', PRIYA, {
      kind: 'question_reply',
      childName: 'Mia',
      reply: 'checking',
      note: 'Looking now',
    }),
    'Priya: Checking (about Mia)',
    'Looking now',
  ],
  [
    'question reply (you)',
    e('question_reply:2', ME, {
      kind: 'question_reply',
      childName: 'Mia',
      reply: 'not_with_me',
      note: null,
    }),
    'You: Not with me (about Mia)',
    null,
  ],
  [
    'reminder',
    e('reminder:1', PRIYA, { kind: 'reminder', childName: 'Mia', recipientCount: 3 }),
    'Priya reminded 3 people about Mia',
    null,
  ],
  [
    'reminder one (you)',
    e('reminder:2', ME, { kind: 'reminder', childName: 'Mia', recipientCount: 1 }),
    'You reminded 1 person about Mia',
    null,
  ],
  [
    'question sorted with',
    e('question_closed:1', PRIYA, {
      kind: 'question_closed',
      childName: 'Mia',
      outcome: 'resolved',
      sortedWith: 'Priya',
    }),
    'Question about Mia sorted: with Priya',
    null,
  ],
  [
    'question sorted, no one',
    e('question_closed:2', PRIYA, {
      kind: 'question_closed',
      childName: 'Mia',
      outcome: 'resolved',
      sortedWith: null,
    }),
    'Question about Mia sorted',
    null,
  ],
  [
    'question closed unresolved',
    e('question_closed:3', PRIYA, {
      kind: 'question_closed',
      childName: 'Mia',
      outcome: 'unresolved',
      sortedWith: null,
    }),
    'Question about Mia closed without an answer',
    null,
  ],
  [
    'question canceled',
    e('question_closed:4', ME, {
      kind: 'question_closed',
      childName: 'Mia',
      outcome: 'canceled',
      sortedWith: null,
    }),
    'Question about Mia cancelled',
    null,
  ],
  [
    'alert raised',
    e('alert:1', PRIYA, { kind: 'alert_raised', childName: 'Mia', note: 'Last by the pool' }),
    'Priya raised an urgent alert for Mia',
    'Last by the pool',
  ],
  [
    'alert raised (you)',
    e('alert:1', ME, { kind: 'alert_raised', childName: 'Mia', note: null }),
    'You raised an urgent alert for Mia',
    null,
  ],
  [
    'alert response',
    e('alert_response:1', PRIYA, {
      kind: 'alert_response',
      childName: 'Mia',
      response: 'checking',
      note: null,
    }),
    'Priya is checking on Mia (urgent alert)',
    null,
  ],
  [
    'alert response (you)',
    e('alert_response:2', ME, {
      kind: 'alert_response',
      childName: 'Mia',
      response: 'with_child',
      note: 'By the gate',
    }),
    "You're with Mia (urgent alert)",
    'By the gate',
  ],
  [
    'alert acknowledge',
    e('alert_response:3', PRIYA, {
      kind: 'alert_response',
      childName: 'Mia',
      response: 'acknowledge',
      note: null,
    }),
    'Priya saw the urgent alert for Mia',
    null,
  ],
  [
    'alert staff contacted keeps the hedge',
    e('alert_response:4', PRIYA, {
      kind: 'alert_response',
      childName: 'Mia',
      response: 'staff_contacted',
      note: null,
    }),
    'Priya says they told venue staff (urgent alert for Mia)',
    null,
  ],
  [
    'alert staff contacted (you)',
    e('alert_response:5', ME, {
      kind: 'alert_response',
      childName: 'Mia',
      response: 'staff_contacted',
      note: null,
    }),
    'You say you told venue staff (urgent alert for Mia)',
    null,
  ],
  [
    'alert closed reunited',
    e('alert_closed:1', PRIYA, { kind: 'alert_closed', childName: 'Mia', outcome: 'reunited' }),
    'Alert for Mia closed: reunited',
    null,
  ],
  [
    'alert closed mistaken',
    e('alert_closed:2', PRIYA, { kind: 'alert_closed', childName: 'Mia', outcome: 'mistaken' }),
    'Alert for Mia closed: raised by mistake',
    null,
  ],
  [
    'alert closed unresolved',
    e('alert_closed:3', null, { kind: 'alert_closed', childName: 'Mia', outcome: 'unresolved' }),
    'Alert for Mia closed without resolving',
    null,
  ],
  [
    'left member',
    e('update:2', GONE, { kind: 'update_posted', text: 'Bye' }),
    'Lee (left the group) posted an update',
    'Bye',
  ],
  [
    'no actor',
    e('update_reply:9', null, { kind: 'update_reply', reply: 'not_me', note: null }),
    'Rallvo: Not me',
    null,
  ],
];

describe('activityText', () => {
  it.each(rows)('%s', (_n, entry, text, quote) => {
    expect(activityText(entry, ME.participantId)).toEqual({ text, quote });
  });

  it('covers every report kind', () => {
    for (const k of Object.keys(REPORT_LABELS)) {
      const r = activityText(
        e('report:x', PRIYA, {
          kind: 'report',
          childName: 'Mia',
          report: k,
          place: null,
          observedAt: null,
          note: null,
        }),
        'p-me',
      );
      expect(r.text).toContain('Mia');
    }
  });

  it('avoids the banned words across the fixture table', () => {
    for (const [, entry] of rows) {
      const { text } = activityText(entry, ME.participantId);
      expect(text).not.toMatch(BANNED_COPY);
    }
    for (const label of Object.values(UPDATE_REPLY_LABELS)) expect(label).not.toMatch(BANNED_COPY);
  });
});

describe('lateSuffix', () => {
  it('is empty when on time', () =>
    expect(lateSuffix(e('u:1', ME, { kind: 'update_closed' }))).toBe(''));
  it('shows the tap time when late', () => {
    const late = { ...e('u:1', ME, { kind: 'update_closed' }), late: true, tappedAt: base.at };
    expect(lateSuffix(late)).toMatch(/^Sent late · tapped \d{1,2}:\d{2}/);
  });
  it('still says late without a tap time', () => {
    expect(lateSuffix({ ...e('u:1', ME, { kind: 'update_closed' }), late: true })).toBe(
      'Sent late',
    );
  });
});

const person = (
  state: PersonStatus['state'],
  kind?: 'in' | 'not_me' | 'on_my_way' | 'at_meeting_point',
): PersonStatus => ({
  participant: PRIYA,
  role: 'member' as PersonStatus['role'],
  state,
  reply: kind ? { kind, note: null, at: base.at, late: false } : null,
});

describe('personBadge', () => {
  it('posted', () =>
    expect(personBadge(person('posted'))).toEqual({ text: 'Posted the update', tone: 'with' }));
  it('replied in / on my way / at meeting point is with', () => {
    expect(personBadge(person('replied', 'in'))).toEqual({ text: "I'm in", tone: 'with' });
    expect(personBadge(person('replied', 'on_my_way')).tone).toBe('with');
    expect(personBadge(person('replied', 'at_meeting_point')).text).toBe('At the meeting point');
  });
  it('replied not me is none', () =>
    expect(personBadge(person('replied', 'not_me'))).toEqual({ text: 'Not me', tone: 'none' }));
  it('waiting', () =>
    expect(personBadge(person('waiting'))).toEqual({ text: 'No reply yet', tone: 'mist' }));
  it('idle', () =>
    expect(personBadge(person('idle'))).toEqual({ text: 'In the group', tone: 'none' }));
  it('badge words pass the banned check', () => {
    for (const s of ['posted', 'waiting', 'idle'] as const) {
      expect(personBadge(person(s)).text).not.toMatch(BANNED_COPY);
    }
  });
});
