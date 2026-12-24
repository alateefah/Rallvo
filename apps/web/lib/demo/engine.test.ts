import { DEMO_OUTINGS } from './scenarios';
import {
  KNOWN_PLACES,
  QUESTION_REPLY_LABELS,
  UPDATE_REPLY_LABELS,
  placeAfterComma,
  storyClock,
  viewAt,
} from './engine';
import type { DemoOuting } from './types';
import { BANNED_COPY } from './copy-rules';

const outing = (id: string): DemoOuting => DEMO_OUTINGS.find((s) => s.id === id)!;
const card = (s: DemoOuting, count: number, childId: string) =>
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

describe('Splash Bay, moment 1: Can someone watch Mia?', () => {
  const s = outing('splash-bay');

  it('opens first', () => {
    expect(DEMO_OUTINGS[0]!.id).toBe('splash-bay');
  });

  it('starts with Mia with you and no question', () => {
    const view = viewAt(s, 0);
    expect(card(s, 0, 'mia').badge).toBe('With you');
    expect(view.question).toBeNull();
    expect(view.clock).toBe('2:10 pm');
  });

  it('asks every other adult, and nobody has replied yet', () => {
    const { question } = viewAt(s, 1);
    expect(question?.rows.map((r) => r.adult)).toEqual(['Aunt Maya', 'Uncle Daniel', 'Grandma']);
    expect(question?.rows.every((r) => r.label === 'No reply yet')).toBe(true);
    expect(question?.repliedCount).toBe(0);
  });

  it('"Not with me" is recorded but does not change the card', () => {
    expect(card(s, 2, 'mia')).toEqual(card(s, 1, 'mia'));
    const daniel = viewAt(s, 2).question!.rows.find((r) => r.adult === 'Uncle Daniel')!;
    expect(daniel).toMatchObject({ label: 'Not with me', note: 'At the wave pool with Ellie' });
  });

  it('"I can see them" never counts as being with the child', () => {
    const mia = card(s, 3, 'mia');
    expect(mia.badge).toBe('With you');
    expect(mia.report).toBe('Aunt Maya can see her, by the steps');
    expect(mia.reportAge).toBe('just now');
    expect(mia.askForUpdate).toBe(false);
  });

  it('"With me now" adds Aunt Maya alongside you', () => {
    expect(card(s, 4, 'mia').badge).toBe('With you and Aunt Maya');
  });

  it('"No longer with me" removes only you, and assigns nobody else', () => {
    const mia = card(s, 5, 'mia');
    expect(mia.badge).toBe('With Aunt Maya');
    expect(mia.tone).toBe('with');
  });

  it('ends with the question marked sorted and Grandma as "No reply yet", never a no', () => {
    const endOfMoment1 = s.steps.findIndex((step) => step.kind === 'scene');
    const { question } = viewAt(s, endOfMoment1);
    expect(question?.sorted).toBe(true);
    expect(question?.rows.find((r) => r.adult === 'Grandma')).toMatchObject({
      label: 'No reply yet',
      replied: false,
    });
    expect(question?.repliedCount).toBe(2);
  });

  it('the timeline lists who said what, newest first, with story times', () => {
    const { timeline } = viewAt(s, 3);
    expect(timeline[0]).toMatchObject({
      clock: '2:11 pm',
      text: 'Aunt Maya can see Mia, by the steps',
      quote: "I'm on the bench right next to her",
    });
    expect(timeline[1]).toMatchObject({
      text: "Uncle Daniel isn't with Mia",
      quote: 'At the wave pool with Ellie',
    });
    expect(timeline[2]!.text).toMatch(/^You asked about Mia: “Taking Theo/);
    expect(timeline[2]!.quote).toBeNull();
  });

  it('uses "You" grammar in the timeline', () => {
    const { timeline } = viewAt(s, 5);
    expect(timeline[0]).toMatchObject({ text: "You're no longer with Mia", quote: null });
  });
});

describe('Splash Bay, moment 2: Where is Ellie?', () => {
  const s = outing('splash-bay');
  /** Step count once the evening scene has played. */
  const M2 = s.steps.findIndex((step) => step.kind === 'scene') + 1;

  it("starts with Ellie's 25-minute-old report out of date, not as with Uncle Daniel", () => {
    const ellie = card(s, M2, 'ellie');
    expect(ellie.badge).toBe('Out of date · 25 min ago');
    expect(ellie.tone).toBe('stale');
    expect(ellie.report).toBe('Uncle Daniel was with her, courtyard');
    expect(ellie.reportAge).toBe('25 min ago');
    expect(ellie.askForUpdate).toBe(true);
  });

  it('a recent report stays current', () => {
    expect(card(s, M2, 'mia').badge).toBe('With Aunt Maya');
  });

  it('"Not with me" leaves the out-of-date card unchanged', () => {
    expect(card(s, M2 + 2, 'ellie')).toEqual(card(s, M2 + 1, 'ellie'));
  });

  it('"Saw them earlier" never makes the card current', () => {
    expect(card(s, M2 + 3, 'ellie').tone).toBe('stale');
    expect(card(s, M2 + 3, 'ellie').badge).toBe('Out of date · 26 min ago');
  });

  it('"I can see them" makes the card current as a sighting, not as with someone', () => {
    const ellie = card(s, M2 + 4, 'ellie');
    expect(ellie.badge).toBe('Aunt Maya can see her');
    expect(ellie.tone).toBe('seen');
    expect(ellie.report).toBe('Aunt Maya can see her, by the fountain');
    expect(ellie.reportAge).toBe('just now');
    expect(ellie.askForUpdate).toBe(false);
  });

  it("adds the evening's starting reports above a divider that labels the earlier moment", () => {
    const { timeline } = viewAt(s, M2);
    expect(timeline.slice(0, 4).map((t) => t.clock)).toEqual(['6:40 pm', '6:30 pm', '6:15 pm', '']);
    expect(timeline[3]!.text).toBe('Earlier: water park');
    expect(timeline[3]!.quote).toBeNull();
    // The water park entries are still there below it: one timeline for the whole outing.
    expect(timeline.some((t) => t.text === "You're no longer with Mia")).toBe(true);
  });

  it('is moment 2 of 2 of the same outing, with the earlier question cleared', () => {
    expect(viewAt(s, 0).moment).toMatchObject({
      index: 1,
      total: 2,
      title: 'Can someone watch Mia?',
    });
    const view = viewAt(s, M2);
    expect(view.moment).toMatchObject({
      index: 2,
      total: 2,
      title: 'Where is Ellie?',
      setting: 'Back at the hotel',
    });
    expect(view.question).toBeNull();
    expect(view.clock).toBe('6:40 pm');
  });
});

describe('starting reports and update replies', () => {
  it('joins a place that has its own comma', () => {
    expect(viewAt(outing('splash-bay'), 0).timeline.map((t) => t.text)).toContain(
      "You're with Mia, outdoor pool, by the steps",
    );
  });

  it('a child with no report says so, with no age', () => {
    const s = outing('splash-bay');
    const noReport: DemoOuting = {
      ...s,
      children: s.children.map((c) => ({ ...c, report: null, withAdults: [] })),
    };
    const mia = viewAt(noReport, 0).children[0]!;
    expect(mia.report).toBe('No update yet in this outing');
    expect(mia.reportAge).toBeNull();
    expect(mia.askForUpdate).toBe(false);
  });

  it('puts the typed note of an update reply in quote', () => {
    const s = outing('riverside-festival');
    const entries = viewAt(s, s.steps.length).timeline.filter((t) => t.text === "Priya: I'm in");
    expect(entries.map((t) => t.quote)).toContain('Save me a spot');
  });
});

describe('Riverside Festival: two moments, fireworks then a cab', () => {
  const s = outing('riverside-festival');
  const M2 = s.steps.findIndex((step) => step.kind === 'scene') + 1;
  const badges = (count: number) =>
    Object.fromEntries(viewAt(s, count).people.map((p) => [p.name, p.badge]));

  it('is an adults-only group with person cards', () => {
    const view = viewAt(s, 0);
    expect(view.children).toEqual([]);
    expect(view.people.map((p) => p.badge)).toEqual(Array(5).fill('At the festival'));
    expect(view.moment).toMatchObject({
      index: 1,
      total: 2,
      title: "Fireworks at 9:15, who's coming?",
    });
  });

  it('after the update, everyone else is "No reply yet" until they answer', () => {
    const view = viewAt(s, 1);
    expect(view.update?.text).toMatch(/Who's coming\?/);
    expect(view.people.find((p) => p.name === 'You')?.badge).toBe('Posted the update');
    expect(view.people.filter((p) => p.badge === 'No reply yet')).toHaveLength(4);
  });

  it('ends moment 1 with who is coming and who never replied', () => {
    expect(badges(M2 - 1)).toEqual({
      You: 'At the meeting point',
      Priya: "I'm in",
      Jordan: 'On my way',
      Sam: 'Not me',
      Lee: 'No reply yet',
    });
  });

  it('a new moment starts with a clean slate: no update, everyone back to "At the festival"', () => {
    const view = viewAt(s, M2);
    expect(view.update).toBeNull();
    expect(view.moment).toMatchObject({ index: 2, title: 'Leaving early, anyone sharing a cab?' });
    expect(Object.values(badges(M2))).toEqual(Array(5).fill('At the festival'));
    expect(view.clock).toBe('10:40 pm');
  });

  it('ends with who is leaving, who is staying and who never replied', () => {
    expect(badges(s.steps.length)).toEqual({
      You: 'At the meeting point',
      Priya: 'On my way',
      Jordan: 'Not me',
      Sam: 'No reply yet',
      Lee: 'No reply yet',
    });
  });
});

describe('"No longer with me" by the last adult with the child', () => {
  const base = outing('splash-bay');
  const s: DemoOuting = {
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
    expect(mia.report).toBe('Aunt Maya was with her, by the steps');
    expect(mia.reportAge).toBe('2 min ago');
    expect(mia.report).not.toMatch(/is with/);
  });
});

describe('typed notes', () => {
  it('never reach a child card, in any outing or step', () => {
    for (const s of DEMO_OUTINGS) {
      const notes = s.steps.flatMap((step) => ('note' in step && step.note ? [step.note] : []));
      for (let n = 0; n <= s.steps.length; n += 1) {
        for (const c of viewAt(s, n).children) {
          for (const note of notes) {
            expect(c.report).not.toContain(note);
            expect(c.badge).not.toContain(note);
          }
        }
      }
    }
  });
});

describe('an adult\'s latest reply replaces their own earlier "With me now"', () => {
  const base = outing('splash-bay');
  const withThen = (reply: 'not_with_me' | 'can_see' | 'checking'): DemoOuting => ({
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

describe('no middle dots in structured strings', () => {
  it('report, badges and timeline text carry no " · "', () => {
    for (const s of DEMO_OUTINGS) {
      for (let n = 0; n <= s.steps.length; n += 1) {
        const v = viewAt(s, n);
        for (const c of v.children) {
          expect(c.report).not.toContain(' · ');
          if (c.tone !== 'stale') expect(c.badge).not.toContain(' · ');
        }
        for (const p of v.people) expect(p.badge).not.toContain(' · ');
        for (const t of v.timeline) expect(t.text).not.toContain(' · ');
      }
    }
  });
});

describe('places', () => {
  it('scenario places are exactly the known list', () => {
    const collected: string[] = [];
    for (const s of DEMO_OUTINGS) {
      collected.push(s.firstMoment.setting);
      for (const c of s.children) if (c.report?.place) collected.push(c.report.place);
      for (const step of s.steps) {
        if (step.kind === 'reply' && step.place) collected.push(step.place);
        if (step.kind === 'scene') {
          collected.push(step.moment.setting);
          for (const c of step.children) if (c.report?.place) collected.push(c.report.place);
        }
      }
    }
    expect(new Set(collected)).toEqual(new Set(KNOWN_PLACES));
  });

  it('lower-cases only the first letter after a comma or colon', () => {
    expect(placeAfterComma('Room 214')).toBe('room 214');
    expect(placeAfterComma('Outdoor pool, by the steps')).toBe('outdoor pool, by the steps');
    expect(KNOWN_PLACES.map(placeAfterComma)).toEqual([
      'by the fountain',
      'by the steps',
      'courtyard',
      'outdoor pool',
      'outdoor pool, by the steps',
      'room 214',
      'wave pool',
      'water park',
      'back at the hotel',
      'main gate',
      'main stage',
    ]);
  });
});

describe('every outing', () => {
  it.each(DEMO_OUTINGS.map((s) => [s.id, s]))('%s follows the copy rules', (_id, s) => {
    const copy = [
      s.name,
      s.kind,
      s.group,
      s.firstMoment.title,
      s.firstMoment.setting,
      s.firstMoment.intro,
      s.endLine,
      ...s.steps.flatMap((step) => [
        step.caption,
        'text' in step ? step.text : '',
        'note' in step ? (step.note ?? '') : '',
        step.kind === 'scene'
          ? `${step.moment.title} ${step.moment.setting} ${step.moment.intro}`
          : '',
      ]),
    ].join('\n');
    expect(copy).not.toMatch(BANNED_COPY);
  });

  it.each(DEMO_OUTINGS.map((s) => [s.id, s]))(
    '%s: text built by the engine follows the copy rules at every step',
    (_id, s) => {
      for (let n = 0; n <= s.steps.length; n += 1) {
        const v = viewAt(s, n);
        const text = [
          ...v.children.flatMap((c) => [c.badge, c.report, c.reportAge ?? '']),
          ...v.people.flatMap((p) => [p.badge, p.note ?? '']),
          ...(v.question?.rows ?? []).flatMap((r) => [r.label, r.note ?? '']),
          ...v.timeline.flatMap((t) => [t.text, t.quote ?? '']),
        ].join('\n');
        expect(text).not.toMatch(BANNED_COPY);
      }
    },
  );

  it.each(DEMO_OUTINGS.map((s) => [s.id, s]))(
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
    expect(Object.values(QUESTION_REPLY_LABELS)).toEqual([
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
    const s = DEMO_OUTINGS[0]!;
    expect(viewAt(s, -3)).toEqual(viewAt(s, 0));
    expect(viewAt(s, 99)).toEqual(viewAt(s, s.steps.length));
  });
});
