import type {
  AlertPerson,
  AlertResponseView,
  ChildStatus,
  StatementView,
  TimelineEntry,
  QuestionView,
} from '@rallvo/shared';
import { BANNED_COPY } from './demo/copy-rules';
import { formatClock } from './whereabouts';
import {
  ALERT_RESPONSE_LABELS,
  URGENT_HELP,
  alertCountsLine,
  alertOutcomeLine,
  alertPersonLine,
  lastSeenLine,
  notificationLabel,
  pastText,
  pillStatus,
  REPLY_LABELS,
  REPORT_LABELS,
  badgeStatement,
  badgeText,
  displayState,
  freshWithNow,
  outcomeText,
  questionSummary,
  statementLine,
  tone,
} from './coordination';

const NOW = Date.parse('2026-12-25T10:20:00.000Z');
const minsAgo = (m: number) => new Date(NOW - m * 60_000).toISOString();
const SAM = { participantId: 'p-sam', displayName: 'Sam', left: false };
const ME = { participantId: 'p-me', displayName: 'Priya', left: false };

function statement(over: Partial<StatementView> = {}): StatementView {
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
function child(over: Partial<ChildStatus> = {}): ChildStatus {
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
const withNow = (id: string, name: string, m: number) => ({
  participantId: id,
  displayName: name,
  since: minsAgo(m),
});

describe('badgeText', () => {
  it('none', () => expect(badgeText(child(), 'x', NOW)).toBe('No update yet'));

  it('with one other adult', () => {
    const c = child({
      state: 'with',
      withNow: [withNow('p-sam', 'Sam', 3)],
      latest: statement({ kind: 'with_me', at: minsAgo(3) }),
    });
    expect(badgeText(c, 'p-me', NOW)).toBe('With Sam');
  });
  it('with you and Sam', () => {
    const c = child({
      state: 'with',
      withNow: [withNow('p-me', 'Priya', 2), withNow('p-sam', 'Sam', 3)],
      latest: statement({ kind: 'with_me', by: ME, at: minsAgo(2) }),
    });
    expect(badgeText(c, 'p-me', NOW)).toBe('With you and Sam');
  });
  it('puts you first whatever the server order', () => {
    const c = child({
      state: 'with',
      withNow: [withNow('p-sam', 'Sam', 2), withNow('p-me', 'Priya', 3)],
    });
    expect(badgeText(c, 'p-me', NOW)).toBe('With you and Sam');
  });
  it('with only you', () => {
    const c = child({ state: 'with', withNow: [withNow('p-me', 'Priya', 2)] });
    expect(badgeText(c, 'p-me', NOW)).toBe('With you');
  });
  it('seen', () => {
    const c = child({ state: 'seen', latest: statement({ kind: 'can_see' }) });
    expect(badgeText(c, 'p-me', NOW)).toBe('Sam can see them');
    expect(badgeText(c, 'p-sam', NOW)).toBe('You can see them');
  });
  it('earlier', () => {
    const c = child({ state: 'earlier', latest: statement({ kind: 'saw_earlier' }) });
    expect(badgeText(c, 'p-me', NOW)).toBe('Sam saw them earlier');
    expect(badgeText(c, 'p-sam', NOW)).toBe('You saw them earlier');
  });
  it('past state: the statement in past tense with its time, no label', () => {
    const sight = child({
      state: 'stale',
      latest: statement({ kind: 'can_see', at: minsAgo(40) }),
    });
    expect(badgeText(sight, 'p-me', NOW)).toBe('Sam saw them · 40 min ago');
    expect(badgeText(sight, 'p-sam', NOW)).toBe('You saw them · 40 min ago');
    const earlier = child({
      state: 'stale',
      latest: statement({ kind: 'saw_earlier', at: minsAgo(40) }),
    });
    expect(badgeText(earlier, 'p-me', NOW)).toBe('Sam saw them · 40 min ago');
    const claim = child({
      state: 'stale',
      latest: statement({ kind: 'with_me', at: minsAgo(40) }),
    });
    expect(badgeText(claim, 'p-me', NOW)).toBe('Sam was with them · 40 min ago');
    expect(badgeText(claim, 'p-sam', NOW)).toBe('You were with them · 40 min ago');
  });
  it('past state with no known statement is just the time', () => {
    const c = child({ state: 'stale', latest: statement({ kind: 'no_longer', at: minsAgo(30) }) });
    expect(pastText(c, 'p-me', NOW)).toBe('30 min ago');
  });
  it('unclaimed', () => {
    const c = child({ state: 'unclaimed', latest: statement({ kind: 'no_longer' }) });
    expect(badgeText(c, 'p-me', NOW)).toBe("No one has said they're with them");
  });
});

describe('displayState', () => {
  it('lapses to stale while offline', () => {
    const c = child({
      state: 'with',
      withNow: [withNow('p-sam', 'Sam', 10)],
      latest: statement({ kind: 'with_me', at: minsAgo(10) }),
    });
    expect(displayState(c, NOW)).toBe('with');
    const later = NOW + 6 * 60_000; // 16 min after the claim
    expect(displayState(c, later)).toBe('stale');
    expect(badgeText(c, 'p-me', later)).toBe('Sam was with them · 16 min ago');
  });
  it('a fresh sighting lapses to stale', () => {
    const c = child({ state: 'seen', latest: statement({ kind: 'can_see', at: minsAgo(14) }) });
    expect(displayState(c, NOW)).toBe('seen');
    expect(displayState(c, NOW + 2 * 60_000)).toBe('stale');
  });
  it('keeps one fresh claim when another lapsed', () => {
    const c = child({
      state: 'with',
      withNow: [withNow('p-sam', 'Sam', 20), withNow('p-me', 'Priya', 5)],
    });
    expect(freshWithNow(c, NOW).map((w) => w.displayName)).toEqual(['Priya']);
    expect(displayState(c, NOW)).toBe('with');
  });
  it('falls back to a fresh sighting in others when the with claims lapse', () => {
    const alex = { participantId: 'p-alex', displayName: 'Alex', left: false };
    const c = child({
      state: 'with',
      withNow: [withNow('p-sam', 'Sam', 14)],
      latest: statement({ kind: 'with_me', at: minsAgo(14) }),
      others: [statement({ id: 's2', kind: 'can_see', by: alex, at: minsAgo(1) })],
    });
    expect(displayState(c, NOW)).toBe('with');
    const later = NOW + 60_000 + 1000; // Sam's claim is now 15 min old
    expect(displayState(c, later)).toBe('seen');
    expect(badgeText(c, 'p-me', later)).toBe('Alex can see them');
    // Once the sighting is old too, the card is out of date.
    expect(displayState(c, NOW + 20 * 60_000)).toBe('stale');
  });
  it('leaves unclaimed and none alone', () => {
    expect(displayState(child({ state: 'unclaimed' }), NOW + 3_600_000)).toBe('unclaimed');
    expect(displayState(child(), NOW)).toBe('none');
  });
});

describe('badgeStatement', () => {
  const alex = { participantId: 'p-alex', displayName: 'Alex', left: false };

  it('picks the newest sighting by receivedAt, as the server does, not by tap time', () => {
    // Alex tapped 10 min ago but it arrived 1 min ago (late); Sam's arrived 3 min ago.
    const late = statement({
      id: 's-late',
      by: alex,
      at: minsAgo(10),
      receivedAt: minsAgo(1),
      late: true,
    });
    const onTime = statement({ id: 's-sam', at: minsAgo(3), receivedAt: minsAgo(3) });
    for (const c of [
      child({ state: 'seen', latest: late, others: [onTime] }),
      child({ state: 'seen', latest: onTime, others: [late] }),
    ]) {
      expect(badgeStatement(c, NOW)?.id).toBe('s-late');
      expect(badgeText(c, 'p-me', NOW)).toBe('Alex can see them');
    }
  });

  it('rule 2: the newest fresh sighting wins over a later-arriving stale one (Ana / Sam)', () => {
    const ana = { participantId: 'p-ana', displayName: 'Ana', left: false };
    // Ana can_see 1 min ago; Sam saw_earlier tapped 21 min ago, arrived just now (late).
    const anaSees = statement({ id: 's-ana', by: ana, at: minsAgo(1), receivedAt: minsAgo(1) });
    const samLate = statement({
      id: 's-sam',
      kind: 'saw_earlier',
      at: minsAgo(21),
      receivedAt: minsAgo(0),
      late: true,
    });
    for (const c of [
      child({ state: 'seen', latest: samLate, others: [anaSees] }),
      child({ state: 'seen', latest: anaSees, others: [samLate] }),
    ]) {
      expect(displayState(c, NOW)).toBe('seen');
      expect(badgeStatement(c, NOW)?.id).toBe('s-ana');
      expect(badgeText(c, 'p-me', NOW)).toBe('Ana can see them');
    }
  });

  it('rule 2: with no fresh sighting the newest one decides and the badge is out of date', () => {
    const a = statement({ id: 's-a', at: minsAgo(30), receivedAt: minsAgo(30) });
    const b = statement({
      id: 's-b',
      kind: 'saw_earlier',
      at: minsAgo(25),
      receivedAt: minsAgo(20),
    });
    const c = child({ state: 'stale', latest: b, others: [a] });
    expect(displayState(c, NOW)).toBe('stale');
    expect(badgeStatement(c, NOW)?.id).toBe('s-b');
  });

  it('breaks a receivedAt tie by id', () => {
    const a = statement({ id: 's-a', by: alex, receivedAt: minsAgo(2), at: minsAgo(2) });
    const b = statement({ id: 's-b', receivedAt: minsAgo(2), at: minsAgo(2) });
    expect(badgeStatement(child({ state: 'seen', latest: a, others: [b] }), NOW)?.id).toBe('s-b');
    expect(badgeStatement(child({ state: 'seen', latest: b, others: [a] }), NOW)?.id).toBe('s-b');
  });

  it('is the fresh sighting the badge falls back to when the with claims lapse', () => {
    const c = child({
      state: 'with',
      withNow: [withNow('p-sam', 'Sam', 20)],
      latest: statement({
        id: 's-with',
        kind: 'with_me',
        at: minsAgo(20),
        receivedAt: minsAgo(20),
      }),
      others: [statement({ id: 's-alex', kind: 'can_see', by: alex, at: minsAgo(3) })],
    });
    expect(badgeStatement(c, NOW)?.id).toBe('s-alex');
  });

  it('in with, is the newest fresh with_me even when a late claim (latest) has lapsed', () => {
    // Sam's late claim arrived last (so it is latest) but was tapped 20 min ago; Alex's is fresh.
    const c = child({
      state: 'with',
      withNow: [withNow('p-sam', 'Sam', 20), withNow('p-alex', 'Alex', 5)],
      latest: statement({
        id: 's-late',
        kind: 'with_me',
        at: minsAgo(20),
        receivedAt: minsAgo(1),
        late: true,
      }),
    });
    const s = badgeStatement(c, NOW);
    expect(s?.kind).toBe('with_me');
    expect(s?.by.participantId).toBe('p-alex');
    expect(s?.at).toBe(minsAgo(5));
    expect(badgeText(c, 'p-me', NOW)).toBe('With Alex');
  });

  it('is the latest statement for with, stale and unclaimed; null for none', () => {
    const w = statement({ id: 's-w', kind: 'with_me', at: minsAgo(2) });
    expect(
      badgeStatement(
        child({ state: 'with', withNow: [withNow('p-sam', 'Sam', 2)], latest: w }),
        NOW,
      )?.id,
    ).toBe('s-w');
    const old = statement({ id: 's-old', kind: 'with_me', at: minsAgo(40) });
    expect(badgeStatement(child({ state: 'stale', latest: old }), NOW)?.id).toBe('s-old');
    const ended = statement({ id: 's-end', kind: 'no_longer' });
    expect(badgeStatement(child({ state: 'unclaimed', latest: ended }), NOW)?.id).toBe('s-end');
    expect(badgeStatement(child({ state: 'unclaimed', latest: null }), NOW)).toBeNull();
    expect(badgeStatement(child(), NOW)).toBeNull();
  });
});

describe('tone', () => {
  it('maps states', () => {
    expect(tone('with')).toBe('with');
    expect(tone('seen')).toBe('seen');
    expect(tone('stale')).toBe('none');
    expect(tone('earlier')).toBe('none');
    expect(tone('unclaimed')).toBe('none');
    expect(tone('none')).toBe('none');
  });
});

describe('statementLine', () => {
  it('can see with place', () => {
    expect(statementLine(statement({ place: 'by the steps' }), 'Mia', 'p-me', NOW)).toBe(
      'Sam can see Mia, by the steps · 4 min ago',
    );
  });
  it('you wording', () => {
    expect(
      statementLine(statement({ kind: 'with_me', by: ME, at: minsAgo(1) }), 'Mia', 'p-me', NOW),
    ).toBe("You're with Mia · 1 min ago");
  });
  it('no longer', () => {
    expect(
      statementLine(statement({ kind: 'no_longer', at: minsAgo(2) }), 'Mia', 'p-me', NOW),
    ).toBe('Sam is no longer with Mia · 2 min ago');
    expect(
      statementLine(statement({ kind: 'no_longer', by: ME, at: minsAgo(2) }), 'Mia', 'p-me', NOW),
    ).toBe("You're no longer with Mia · 2 min ago");
  });
  it('saw earlier with how long before', () => {
    const s = statement({ kind: 'saw_earlier', at: minsAgo(2), observedAt: minsAgo(12) });
    expect(statementLine(s, 'Mia', 'p-me', NOW)).toBe(
      'Sam saw Mia earlier (about 10 min before) · 2 min ago',
    );
  });
  it('late', () => {
    const s = statement({
      late: true,
      at: new Date(NOW - 60_000).toISOString(),
      receivedAt: new Date(NOW).toISOString(),
    });
    const line = statementLine(s, 'Mia', 'p-me', NOW);
    expect(line).toMatch(/^Sam can see Mia · 1 min ago · Sent late: tapped .+, arrived .+$/);
  });
  it('left the group', () => {
    const s = statement({ by: { ...SAM, left: true } });
    expect(statementLine(s, 'Mia', 'p-me', NOW)).toBe(
      'Sam (left the group) can see Mia · 4 min ago',
    );
  });
  it('reply kinds', () => {
    const f = (kind: StatementView['kind'], by = SAM) =>
      statementLine(statement({ kind, by, at: minsAgo(0) }), 'Mia', 'p-me', NOW);
    expect(f('not_with_me')).toBe("Sam isn't with Mia · just now");
    expect(f('checking')).toBe('Sam is checking · just now');
    expect(f('unable')).toBe("Sam can't check right now · just now");
    expect(f('not_with_me', ME)).toBe("You aren't with Mia · just now");
    expect(f('checking', ME)).toBe("You're checking · just now");
    expect(f('unable', ME)).toBe("You can't check right now · just now");
  });
  it('an old claim is past tense', () => {
    expect(statementLine(statement({ kind: 'with_me', at: minsAgo(40) }), 'Mia', 'p-me', NOW)).toBe(
      'Sam was with Mia · 40 min ago',
    );
  });
});

describe('labels and summaries', () => {
  it('has the spec button text', () => {
    expect(REPORT_LABELS).toEqual({
      with_me: 'With me now',
      can_see: 'I can see them',
      saw_earlier: 'I saw them earlier',
      no_longer: 'No longer with me',
    });
    expect(REPLY_LABELS).toEqual({
      with_me: 'With me now',
      can_see: 'I can see them',
      saw_earlier: 'Saw them earlier',
      not_with_me: 'Not with me',
      checking: 'Checking',
      unable: 'Unable to check',
    });
  });
  const q = { childName: 'Mia', askedBy: SAM, repliedCount: 3, askedCount: 5 } as QuestionView;
  it('summarises a question', () => {
    expect(questionSummary(q)).toBe('Where is Mia? · asked by Sam · 3 of 5 replied');
  });
  it('outcome text', () => {
    const closed = (outcome: 'resolved' | 'unresolved' | 'canceled', sortedWith: string | null) =>
      ({ kind: 'closed', at: minsAgo(1), by: SAM, outcome, sortedWith }) as Extract<
        TimelineEntry,
        { kind: 'closed' }
      >;
    expect(outcomeText(closed('resolved', 'Sam'))).toBe('Sorted: with Sam');
    expect(outcomeText(closed('unresolved', null))).toBe('Closed without an answer');
    expect(outcomeText(closed('canceled', null))).toBe('Cancelled');
  });
});

describe('banned copy', () => {
  it('no output matches BANNED_COPY', () => {
    const outputs: string[] = [
      ...Object.values(REPORT_LABELS),
      ...Object.values(REPLY_LABELS),
      questionSummary({
        childName: 'Mia',
        askedBy: SAM,
        repliedCount: 0,
        askedCount: 2,
      } as QuestionView),
      outcomeText({ kind: 'closed', at: '', by: SAM, outcome: 'resolved', sortedWith: 'Sam' }),
      outcomeText({ kind: 'closed', at: '', by: SAM, outcome: 'unresolved', sortedWith: null }),
      outcomeText({ kind: 'closed', at: '', by: SAM, outcome: 'canceled', sortedWith: null }),
    ];
    const kinds: StatementView['kind'][] = [
      'with_me',
      'can_see',
      'saw_earlier',
      'no_longer',
      'not_with_me',
      'checking',
      'unable',
    ];
    for (const viewer of ['p-me', 'p-sam']) {
      for (const kind of kinds) {
        for (const m of [0, 4, 40]) {
          const s = statement({
            kind,
            at: minsAgo(m),
            observedAt: kind === 'saw_earlier' ? minsAgo(m + 10) : null,
            place: 'the exit',
            late: m === 4,
          });
          outputs.push(statementLine(s, 'Mia', viewer, NOW));
          for (const state of ['with', 'seen', 'earlier', 'stale', 'unclaimed', 'none'] as const) {
            outputs.push(
              badgeText(
                child({
                  state,
                  latest: s,
                  withNow: [withNow('p-sam', 'Sam', m), withNow('p-me', 'Priya', m)],
                }),
                viewer,
                NOW,
              ),
            );
          }
        }
      }
    }
    for (const text of outputs) expect(text).not.toMatch(BANNED_COPY);
  });
});

describe('alert copy', () => {
  const person = (over: Partial<AlertPerson> = {}): AlertPerson => ({
    by: SAM,
    latest: null,
    notification: null,
    ...over,
  });
  const response = (over: Partial<AlertResponseView> = {}): AlertResponseView => ({
    id: 'r1',
    by: SAM,
    kind: 'checking',
    place: null,
    observedAt: null,
    note: null,
    at: minsAgo(2),
    receivedAt: minsAgo(2),
    late: false,
    ...over,
  });

  it('response labels', () => {
    expect(ALERT_RESPONSE_LABELS).toEqual({
      acknowledge: 'Acknowledge',
      checking: "I'm checking",
      can_see: 'I can see them now',
      saw_earlier: 'I saw them earlier',
      with_child: "I'm with them",
      staff_contacted: 'I told venue staff',
    });
  });

  it('counts and outcomes', () => {
    expect(alertCountsLine({ respondedCount: 2, askedCount: 5 })).toBe('2 of 5 responded');
    expect(alertOutcomeLine({ status: 'reunited', reunitedWith: 'Sam' })).toBe(
      'Reunited: with Sam',
    );
    expect(alertOutcomeLine({ status: 'mistaken', reunitedWith: null })).toBe(
      'Closed: raised by mistake',
    );
    expect(alertOutcomeLine({ status: 'unresolved', reunitedWith: null })).toBe(
      'Closed without resolving',
    );
  });

  it('person lines', () => {
    expect(alertPersonLine(person(), 'p-me', NOW)).toBe('Sam: No response yet');
    expect(alertPersonLine(person({ latest: response() }), 'p-me', NOW)).toBe(
      "Sam: I'm checking · 2 min ago",
    );
    expect(alertPersonLine(person({ latest: response() }), 'p-sam', NOW)).toBe(
      "You: I'm checking · 2 min ago",
    );
    expect(
      alertPersonLine(
        person({ latest: response({ kind: 'can_see', place: 'by the steps' }) }),
        'p-me',
        NOW,
      ),
    ).toBe('Sam: I can see them now, by the steps · 2 min ago');
    expect(
      alertPersonLine(
        person({
          by: { ...SAM, left: true },
          latest: response({ kind: 'staff_contacted', note: 'lifeguard at the wave pool' }),
        }),
        'p-me',
        NOW,
      ),
    ).toBe(
      'Sam (left the group) says they told venue staff (lifeguard at the wave pool) · 2 min ago',
    );
  });

  it('notification labels, never seen or read', () => {
    const at = minsAgo(5);
    const clock = formatClock(Date.parse(at));
    expect(notificationLabel('device', at)).toBe(`Reached their device ${clock}`);
    expect(notificationLabel('sent', at)).toBe(`Notification sent ${clock}`);
    expect(notificationLabel('pending', null)).toBe('Sending…');
    expect(notificationLabel('failed', null)).toBe("Notification didn't go through");
    expect(notificationLabel('not_set_up', null)).toBe('Notifications not set up');
  });

  it('last seen', () => {
    expect(lastSeenLine(null, NOW)).toBe('No reports yet');
    const seen = { kind: 'can_see' as const, place: 'by the steps', at: minsAgo(4), by: SAM };
    expect(lastSeenLine(seen, NOW)).toBe(
      'Last reported: Sam could see them, by the steps · 4 min ago',
    );
    expect(lastSeenLine({ ...seen, at: minsAgo(20) }, NOW)).toBe(
      'Last reported: Sam could see them, by the steps · 20 min ago',
    );
  });

  it('guidance text is exact', () => {
    expect(URGENT_HELP).toBe(
      "If a child is missing or in danger, tell a lifeguard, venue or security staff, or call 911 now. Don't wait for replies here. Rallvo doesn't contact anyone for you.",
    );
  });

  it('no alert copy matches BANNED_COPY', () => {
    const outputs = [
      ...Object.values(ALERT_RESPONSE_LABELS),
      URGENT_HELP,
      alertCountsLine({ respondedCount: 0, askedCount: 3 }),
      alertOutcomeLine({ status: 'reunited', reunitedWith: 'Sam' }),
      alertOutcomeLine({ status: 'mistaken', reunitedWith: null }),
      alertOutcomeLine({ status: 'unresolved', reunitedWith: null }),
      lastSeenLine(null, NOW),
      lastSeenLine({ kind: 'saw_earlier', place: null, at: minsAgo(30), by: SAM }, NOW),
      alertPersonLine(person(), 'p-me', NOW),
      ...(['device', 'sent', 'pending', 'failed', 'not_set_up'] as const).map((s) =>
        notificationLabel(s, minsAgo(1)),
      ),
    ];
    for (const text of outputs) {
      expect(text).not.toMatch(BANNED_COPY);
      expect(text).not.toMatch(/\b(seen by|read)\b/i);
    }
  });
});

describe('past state wording', () => {
  it('the pill short status is just the time', () => {
    const c = child({ state: 'stale', latest: statement({ kind: 'can_see', at: minsAgo(40) }) });
    expect(pillStatus(c, 'p-me', NOW)).toBe('40 min ago');
  });
  it('never says out of date, whatever the state', () => {
    for (const state of ['with', 'seen', 'earlier', 'stale', 'unclaimed', 'none'] as const) {
      const c = child({ state, latest: statement({ kind: 'can_see', at: minsAgo(40) }) });
      expect(badgeText(c, 'p-me', NOW)).not.toMatch(/out of date/i);
      expect(pillStatus(c, 'p-me', NOW)).not.toMatch(/out of date/i);
    }
  });
});
