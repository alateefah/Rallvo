import type { DemoScenario } from './types';

/**
 * The three approved demo scripts (founder, 2026-12-23). The source of truth for
 * the wording is docs/superpowers/specs/2026-12-23-demo-scenarios.md.
 */

const FAMILY_ADULTS = ['You', 'Aunt Maya', 'Uncle Daniel', 'Grandma'];

const watchMia: DemoScenario = {
  id: 'watch-mia',
  tab: 'Can someone watch Mia?',
  title: 'Can someone watch Mia?',
  group: 'Saturday at Splash Bay',
  setting: 'A made-up water park',
  start: { hour: 14, minute: 10 },
  adults: FAMILY_ADULTS,
  children: [
    {
      id: 'mia',
      name: 'Mia',
      age: 6,
      pronoun: 'her',
      withAdults: [{ by: 'You', at: 0 }],
      report: { by: 'You', kind: 'with', place: 'Outdoor pool, by the steps', at: 0 },
    },
    {
      id: 'theo',
      name: 'Theo',
      age: 4,
      pronoun: 'him',
      withAdults: [{ by: 'You', at: 0 }],
      report: { by: 'You', kind: 'with', place: 'Outdoor pool', at: 0 },
    },
    {
      id: 'ellie',
      name: 'Ellie',
      age: 8,
      pronoun: 'her',
      withAdults: [{ by: 'Uncle Daniel', at: -5 }],
      report: { by: 'Uncle Daniel', kind: 'with', place: 'Wave pool', at: -5 },
    },
  ],
  intro:
    "2:10 pm at Splash Bay. Mia is playing in the outdoor pool, and Theo needs the bathroom. Mia can't be left on her own.",
  steps: [
    {
      kind: 'ask',
      at: 0,
      by: 'You',
      childId: 'mia',
      text: "Taking Theo to the bathroom. Can someone watch Mia? She's by the steps.",
      caption: 'Ask the whole group at once.',
    },
    {
      kind: 'reply',
      at: 0,
      by: 'Uncle Daniel',
      reply: 'not_with_me',
      note: 'At the wave pool with Ellie',
      caption: 'Everyone answers with one tap, or types a few words.',
    },
    {
      kind: 'reply',
      at: 1,
      by: 'Aunt Maya',
      reply: 'can_see',
      place: 'By the steps',
      note: "I'm on the bench right next to her",
      caption: "Seeing her isn't the same as being with her. Rallvo keeps the two apart.",
    },
    {
      kind: 'reply',
      at: 1,
      by: 'Aunt Maya',
      reply: 'with_me',
      place: 'By the steps',
      note: 'Got her, take your time',
      caption: 'Now everyone knows who has Mia.',
    },
    {
      kind: 'no_longer_with_me',
      at: 2,
      by: 'You',
      childId: 'mia',
      caption: "You head off with Theo. Mia isn't left on her own.",
    },
    {
      kind: 'close_request',
      at: 2,
      by: 'You',
      caption: "Grandma didn't reply. No reply is never counted as a no.",
    },
  ],
  endLine: 'One question, one answer, and the whole group can see who has Mia.',
};

const whereIsEllie: DemoScenario = {
  id: 'where-is-ellie',
  tab: 'Where is Ellie?',
  title: 'Where is Ellie?',
  group: 'Saturday at Splash Bay',
  setting: 'Back at the hotel',
  start: { hour: 18, minute: 40 },
  adults: FAMILY_ADULTS,
  children: [
    {
      id: 'ellie',
      name: 'Ellie',
      age: 8,
      pronoun: 'her',
      withAdults: [{ by: 'Uncle Daniel', at: -25 }],
      report: { by: 'Uncle Daniel', kind: 'with', place: 'Courtyard', at: -25 },
    },
    {
      id: 'mia',
      name: 'Mia',
      age: 6,
      pronoun: 'her',
      withAdults: [{ by: 'Aunt Maya', at: -10 }],
      report: { by: 'Aunt Maya', kind: 'with', place: 'Courtyard', at: -10 },
    },
    {
      id: 'theo',
      name: 'Theo',
      age: 4,
      pronoun: 'him',
      withAdults: [{ by: 'Grandma', at: 0 }],
      report: { by: 'Grandma', kind: 'with', place: 'Room 214', at: 0 },
    },
  ],
  intro:
    "6:40 pm, back at the hotel. Ellie and Mia are playing in the courtyard, and you're in the room. Ellie's last update is 25 minutes old.",
  steps: [
    {
      kind: 'ask',
      at: 0,
      by: 'You',
      childId: 'ellie',
      text: 'Where is Ellie?',
      caption: 'Her last update is out of date, so you ask the group.',
    },
    {
      kind: 'reply',
      at: 0,
      by: 'Grandma',
      reply: 'not_with_me',
      note: 'In the room with Theo',
      caption: 'No need to go round asking one adult at a time.',
    },
    {
      kind: 'reply',
      at: 1,
      by: 'Uncle Daniel',
      reply: 'saw_earlier',
      note: 'In the courtyard, about 6:15',
      caption: "An earlier sighting doesn't count as now, so Ellie's card stays out of date.",
    },
    {
      kind: 'reply',
      at: 1,
      by: 'Aunt Maya',
      reply: 'can_see',
      place: 'By the fountain',
      note: "She's playing with Mia",
      caption: 'Someone can see her right now.',
    },
    {
      kind: 'close_request',
      at: 2,
      by: 'You',
      caption: 'You close the request. The whole exchange stays in the timeline.',
    },
  ],
  endLine: 'Ask once. Whoever can see her answers.',
};

const shareCab: DemoScenario = {
  id: 'share-cab',
  tab: 'Anyone sharing a cab?',
  title: 'Leaving early, anyone sharing a cab?',
  group: "Sam's birthday",
  setting: 'Riverside Festival, a made-up night out',
  start: { hour: 22, minute: 40 },
  adults: ['You', 'Priya', 'Jordan', 'Sam', 'Lee'],
  children: [],
  idleStatus: 'At the festival',
  intro:
    "10:40 pm at Riverside Festival. Five friends. You want to leave early, and you'd rather not go alone.",
  steps: [
    {
      kind: 'post_update',
      at: 0,
      by: 'You',
      text: 'Leaving at 11 from the main gate. Anyone sharing a cab?',
      caption: 'Tell the whole group in one go.',
    },
    {
      kind: 'update_reply',
      at: 1,
      by: 'Priya',
      reply: 'in',
      note: 'Meet you at the gate',
      caption: 'Answers collect in one place: tap one, or type a few words.',
    },
    {
      kind: 'update_reply',
      at: 2,
      by: 'Jordan',
      reply: 'not_me',
      note: 'Staying till the end',
      caption: 'No scrolling back through a busy chat.',
    },
    {
      kind: 'note',
      at: 3,
      caption: "Sam and Lee haven't replied yet. You can see who hasn't answered.",
    },
    {
      kind: 'update_reply',
      at: 18,
      by: 'You',
      reply: 'at_meeting_point',
      note: 'At the main gate',
      caption: "You're at the gate.",
    },
    {
      kind: 'update_reply',
      at: 18,
      by: 'Priya',
      reply: 'on_my_way',
      caption: "Everyone can see who's leaving, and who's on the way.",
    },
  ],
  endLine: 'Plans change. Your group stays in the loop.',
};

export const DEMO_SCENARIOS: readonly DemoScenario[] = [watchMia, whereIsEllie, shareCab];
