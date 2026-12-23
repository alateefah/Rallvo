import { DEMO_SCENARIOS } from './scenarios';
import { REQUEST_REPLY_LABELS, UPDATE_REPLY_LABELS, storyClock, viewAt } from './engine';
import type { DemoScenario } from './types';
import { BANNED_COPY } from './copy-rules';

const scenario = (id: string): DemoScenario => DEMO_SCENARIOS.find((s) => s.id === id)!;
const card = (s: DemoScenario, count: number, childId: string) =>
  viewAt(s, count).children.find((c) => c.id === childId)!;

describe('storyClock', () => {
  it('formats story time as a 12-hour clock', () => {
    expect(storyClock({ hour: 14, minute: 10 }, 0)).toBe('2:10 pm');
    expect(storyClock({ hour: 22, minute: 40 }, 18)).toBe('10:58 pm');
    expect(storyClock({ hour: 18, minute: 40 }, -25)).toBe('6:15 pm');
    expect(storyClock({ hour: 23, minute: 50 }, 20)).toBe('12:10 am');
    expect(storyClock({ hour: 0, minute: 5 }, 0)).toBe('12:05 am');
  });
});

describe('scenario 1: Can someone watch Mia?', () => {
  const s = scenario('watch-mia');

  it('opens first', () => {
    expect(DEMO_SCENARIOS[0]!.id).toBe('watch-mia');
  });

  it('starts with Mia with you and no request', () => {
    const view = viewAt(s, 0);
    expect(card(s, 0, 'mia').badge).toBe('With you');
    expect(view.request).toBeNull();
    expect(view.clock).toBe('2:10 pm');
  });

  it('asks every other adult, and nobody has replied yet', () => {
    const { request } = viewAt(s, 1);
    expect(request?.rows.map((r) => r.adult)).toEqual(['Aunt Maya', 'Uncle Daniel', 'Grandma']);
    expect(request?.rows.every((r) => r.label === 'No reply yet')).toBe(true);
    expect(request?.repliedCount).toBe(0);
  });

  it('"Not with me" is recorded but does not change the card', () => {
    expect(card(s, 2, 'mia')).toEqual(card(s, 1, 'mia'));
    const daniel = viewAt(s, 2).request!.rows.find((r) => r.adult === 'Uncle Daniel')!;
    expect(daniel).toMatchObject({ label: 'Not with me', note: 'At the wave pool with Ellie' });
  });

  it('"I can see them" never counts as being with the child', () => {
    const mia = card(s, 3, 'mia');
    expect(mia.badge).toBe('With you');
    expect(mia.detail).toBe('Aunt Maya can see her · By the steps · just now');
  });

  it('"With me now" adds Aunt Maya alongside you', () => {
    expect(card(s, 4, 'mia').badge).toBe('With you and Aunt Maya');
  });

  it('"No longer with me" removes only you, and assigns nobody else', () => {
    const mia = card(s, 5, 'mia');
    expect(mia.badge).toBe('With Aunt Maya');
    expect(mia.tone).toBe('with');
  });

  it('ends with the request closed and Grandma as "No reply yet", never a no', () => {
    const { request } = viewAt(s, s.steps.length);
    expect(request?.closed).toBe(true);
    expect(request?.rows.find((r) => r.adult === 'Grandma')).toMatchObject({
      label: 'No reply yet',
      replied: false,
    });
    expect(request?.repliedCount).toBe(2);
  });

  it('the timeline lists who said what, newest first, with story times', () => {
    const { timeline } = viewAt(s, 3);
    expect(timeline[0]).toMatchObject({
      clock: '2:11 pm',
      text: "Aunt Maya can see Mia · By the steps · “I'm on the bench right next to her”",
    });
    expect(timeline[1]!.text).toBe("Uncle Daniel isn't with Mia · “At the wave pool with Ellie”");
    expect(timeline[2]!.text).toMatch(/^You asked about Mia: “Taking Theo/);
  });

  it('uses "You" grammar in the timeline', () => {
    const { timeline } = viewAt(s, 5);
    expect(timeline[0]!.text).toBe("You're no longer with Mia");
  });
});

describe('scenario 2: Where is Ellie?', () => {
  const s = scenario('where-is-ellie');

  it("starts with Ellie's 25-minute-old report out of date, not as with Uncle Daniel", () => {
    const ellie = card(s, 0, 'ellie');
    expect(ellie.badge).toBe('Out of date · 25 min');
    expect(ellie.tone).toBe('stale');
    expect(ellie.detail).toBe(
      'Uncle Daniel was with her · Courtyard · 25 min ago. Ask for an update.',
    );
  });

  it('a recent report stays current', () => {
    expect(card(s, 0, 'mia').badge).toBe('With Aunt Maya');
  });

  it('"Not with me" leaves the out-of-date card unchanged', () => {
    expect(card(s, 2, 'ellie')).toEqual(card(s, 1, 'ellie'));
  });

  it('"Saw them earlier" never makes the card current', () => {
    expect(card(s, 3, 'ellie').tone).toBe('stale');
    expect(card(s, 3, 'ellie').badge).toBe('Out of date · 26 min');
  });

  it('"I can see them" makes the card current as a sighting, not as with someone', () => {
    const ellie = card(s, 4, 'ellie');
    expect(ellie.badge).toBe('Aunt Maya can see her');
    expect(ellie.tone).toBe('seen');
    expect(ellie.detail).toBe('Aunt Maya can see her · By the fountain · just now');
  });

  it('shows earlier reports in the timeline before the story starts', () => {
    const { timeline } = viewAt(s, 0);
    expect(timeline.map((t) => t.clock)).toEqual(['6:40 pm', '6:30 pm', '6:15 pm']);
  });
});

describe('scenario 3: Anyone sharing a cab?', () => {
  const s = scenario('share-cab');

  it('is an adults-only group with person cards', () => {
    const view = viewAt(s, 0);
    expect(view.children).toEqual([]);
    expect(view.people.map((p) => p.badge)).toEqual(Array(5).fill('At the festival'));
  });

  it('after the update, everyone else is "No reply yet" until they answer', () => {
    const view = viewAt(s, 1);
    expect(view.update?.text).toMatch(/Anyone sharing a cab\?/);
    expect(view.people.find((p) => p.name === 'You')?.badge).toBe('Posted the update');
    expect(view.people.filter((p) => p.badge === 'No reply yet')).toHaveLength(4);
  });

  it('ends with who is leaving, who is staying and who never replied', () => {
    const badges = Object.fromEntries(
      viewAt(s, s.steps.length).people.map((p) => [p.name, p.badge]),
    );
    expect(badges).toEqual({
      You: 'At the meeting point',
      Priya: 'On my way',
      Jordan: 'Not me',
      Sam: 'No reply yet',
      Lee: 'No reply yet',
    });
  });
});

describe('"No longer with me" by the last adult with the child', () => {
  const base = scenario('watch-mia');
  const s: DemoScenario = {
    ...base,
    steps: [
      base.steps[0]!,
      {
        kind: 'reply',
        at: 1,
        by: 'Aunt Maya',
        reply: 'with_me',
        place: 'By the steps',
        caption: 'x',
      },
      { kind: 'no_longer_with_me', at: 2, by: 'You', childId: 'mia', caption: 'x' },
      { kind: 'no_longer_with_me', at: 3, by: 'Aunt Maya', childId: 'mia', caption: 'x' },
    ],
  };

  it('badge and detail agree that nobody is with her now', () => {
    const mia = card(s, 4, 'mia');
    expect(mia.badge).toBe("No one has said they're with her");
    expect(mia.detail).toBe('Aunt Maya was with her · By the steps · 2 min ago');
    expect(mia.detail).not.toMatch(/is with/);
  });
});

describe('typed notes', () => {
  it('never reach a child card, in any scenario or step', () => {
    for (const s of DEMO_SCENARIOS) {
      const notes = s.steps.flatMap((step) => ('note' in step && step.note ? [step.note] : []));
      for (let n = 0; n <= s.steps.length; n += 1) {
        for (const c of viewAt(s, n).children) {
          for (const note of notes) {
            expect(c.detail).not.toContain(note);
            expect(c.badge).not.toContain(note);
          }
        }
      }
    }
  });
});

describe('an adult\'s latest reply replaces their own earlier "With me now"', () => {
  const base = scenario('watch-mia');
  const withThen = (reply: 'not_with_me' | 'can_see' | 'checking'): DemoScenario => ({
    ...base,
    steps: [
      base.steps[0]!,
      { kind: 'reply', at: 1, by: 'Aunt Maya', reply: 'with_me', caption: 'x' },
      { kind: 'no_longer_with_me', at: 1, by: 'You', childId: 'mia', caption: 'x' },
      { kind: 'reply', at: 2, by: 'Aunt Maya', reply, caption: 'x' },
    ],
  });

  it.each(['not_with_me', 'can_see', 'checking'] as const)('after %s', (reply) => {
    expect(card(withThen(reply), 3, 'mia').badge).toBe('With Aunt Maya');
    expect(card(withThen(reply), 4, 'mia').badge).not.toMatch(/^With /);
  });
});

describe('every scenario', () => {
  it.each(DEMO_SCENARIOS.map((s) => [s.id, s]))('%s follows the copy rules', (_id, s) => {
    const copy = [
      s.title,
      s.tab,
      s.intro,
      s.endLine,
      ...s.steps.flatMap((step) => [
        step.caption,
        'text' in step ? step.text : '',
        'note' in step ? (step.note ?? '') : '',
      ]),
    ].join('\n');
    expect(copy).not.toMatch(BANNED_COPY);
  });

  it.each(DEMO_SCENARIOS.map((s) => [s.id, s]))(
    '%s: text built by the engine follows the copy rules at every step',
    (_id, s) => {
      for (let n = 0; n <= s.steps.length; n += 1) {
        const v = viewAt(s, n);
        const text = [
          ...v.children.flatMap((c) => [c.badge, c.detail]),
          ...v.people.flatMap((p) => [p.badge, p.note ?? '']),
          ...(v.request?.rows ?? []).flatMap((r) => [r.label, r.note ?? '']),
          ...v.timeline.map((t) => t.text),
        ].join('\n');
        expect(text).not.toMatch(BANNED_COPY);
      }
    },
  );

  it.each(DEMO_SCENARIOS.map((s) => [s.id, s]))(
    '%s has steps in time order, from people in the group',
    (_id, s) => {
      const times = s.steps.map((step) => step.at);
      expect(times).toEqual([...times].sort((a, b) => a - b));
      for (const step of s.steps) {
        if ('by' in step) expect(s.adults).toContain(step.by);
        if ('childId' in step) expect(s.children.map((c) => c.id)).toContain(step.childId);
      }
    },
  );

  it('uses the MVP reply wording', () => {
    expect(Object.values(REQUEST_REPLY_LABELS)).toEqual([
      'With me now',
      'I can see them',
      'Saw them earlier',
      'Not with me',
      'Checking',
      'Unable to check',
    ]);
    expect(Object.values(UPDATE_REPLY_LABELS)).toEqual([
      "I'm in",
      'Not me',
      'On my way',
      'At the meeting point',
    ]);
  });

  it('clamps the step count', () => {
    const s = DEMO_SCENARIOS[0]!;
    expect(viewAt(s, -3)).toEqual(viewAt(s, 0));
    expect(viewAt(s, 99)).toEqual(viewAt(s, s.steps.length));
  });
});
