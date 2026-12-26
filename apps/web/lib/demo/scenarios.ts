import type { DemoOuting } from './types';

/**
 * The approved demo scripts (founder, 2026-12-23), grouped by outing: the
 * thing a group pays for. The source of truth for the wording is
 * docs/superpowers/specs/2026-12-23-demo-scenarios.md.
 */

const FAMILY_ADULTS = ['You', 'Aunt Maya', 'Uncle Daniel', 'Grandma'];

/** Moment 2 starts at 6:40 pm, 270 minutes after the outing's 2:10 pm start. */
const EVENING = 270;

const splashBay: DemoOuting = {
  id: 'splash-bay',
  name: 'Splash Bay Resort',
  kind: 'Family weekend',
  group: 'Saturday at Splash Bay',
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
  firstMoment: {
    title: 'Can someone watch Mia?',
    setting: 'Water park',
    intro:
      "2:10 pm at the Splash Bay water park. Mia is playing in the outdoor pool, and Theo needs the bathroom. Mia can't be left on her own.",
  },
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
      kind: 'mark_sorted',
      at: 2,
      by: 'You',
      caption: "Grandma didn't reply. No reply is never counted as a no.",
    },
    {
      kind: 'scene',
      at: EVENING,
      caption: 'Later the same day. Same outing, same Group Pass.',
      moment: {
        title: 'Where is Ellie?',
        setting: 'Back at the hotel',
        intro:
          "6:40 pm, back at the hotel. Ellie and Mia are playing in the courtyard, and you're in the room. Ellie's last update is 25 minutes old.",
      },
      children: [
        {
          id: 'ellie',
          withAdults: [{ by: 'Uncle Daniel', at: EVENING - 25 }],
          report: { by: 'Uncle Daniel', kind: 'with', place: 'Courtyard', at: EVENING - 25 },
        },
        {
          id: 'mia',
          withAdults: [{ by: 'Aunt Maya', at: EVENING - 10 }],
          report: { by: 'Aunt Maya', kind: 'with', place: 'Courtyard', at: EVENING - 10 },
        },
        {
          id: 'theo',
          withAdults: [{ by: 'Grandma', at: EVENING }],
          report: { by: 'Grandma', kind: 'with', place: 'Room 214', at: EVENING },
        },
      ],
    },
    {
      kind: 'ask',
      at: EVENING,
      by: 'You',
      childId: 'ellie',
      text: 'Where is Ellie?',
      caption: 'Her last update was 25 min ago, so you ask the group.',
    },
    {
      kind: 'reply',
      at: EVENING,
      by: 'Grandma',
      reply: 'not_with_me',
      note: 'In the room with Theo',
      caption: 'No need to go round asking one adult at a time.',
    },
    {
      kind: 'reply',
      at: EVENING + 1,
      by: 'Uncle Daniel',
      reply: 'saw_earlier',
      note: 'In the courtyard, about 6:15',
      caption: "An earlier sighting doesn't count as now, so Ellie's card still shows 26 min ago.",
    },
    {
      kind: 'reply',
      at: EVENING + 1,
      by: 'Aunt Maya',
      reply: 'can_see',
      place: 'By the fountain',
      note: "She's playing with Mia",
      caption: 'Someone can see her right now.',
    },
    {
      kind: 'mark_sorted',
      at: EVENING + 2,
      by: 'You',
      caption: 'Sorted. The whole day stays in the timeline.',
    },
  ],
  endLine: 'One outing, one Group Pass. Every question and answer, all day, in one place.',
};

/** Moment 2 starts at 10:40 pm, 110 minutes after the outing's 8:50 pm start. */
const LATE = 110;

const riversideFestival: DemoOuting = {
  id: 'riverside-festival',
  name: 'Riverside Festival',
  kind: "Friends' night out",
  group: "Sam's birthday",
  start: { hour: 20, minute: 50 },
  adults: ['You', 'Priya', 'Jordan', 'Sam', 'Lee'],
  children: [],
  idleStatus: 'At the festival',
  firstMoment: {
    title: "Fireworks at 9:15, who's coming?",
    setting: 'Main stage',
    intro:
      '8:50 pm at Riverside Festival. Five friends, spread out across the site. The fireworks start at 9:15.',
  },
  steps: [
    {
      kind: 'post_update',
      at: 0,
      by: 'You',
      text: "Fireworks at the main stage at 9:15! Who's coming?",
      caption: 'Tell the whole group in one go.',
    },
    {
      kind: 'update_reply',
      at: 1,
      by: 'Priya',
      reply: 'in',
      note: 'Save me a spot',
      caption: 'Answers collect in one place: tap one, or type a few words.',
    },
    {
      kind: 'update_reply',
      at: 2,
      by: 'Sam',
      reply: 'not_me',
      note: 'Getting food, will catch up later',
      caption: 'No scrolling back through a busy chat.',
    },
    {
      kind: 'note',
      at: 3,
      caption: "Jordan and Lee haven't replied yet. You can see who hasn't answered.",
    },
    {
      kind: 'update_reply',
      at: 20,
      by: 'You',
      reply: 'at_meeting_point',
      note: 'By the sound desk',
      caption: "You're at the main stage.",
    },
    {
      kind: 'update_reply',
      at: 21,
      by: 'Jordan',
      reply: 'on_my_way',
      caption: "Jordan's on the way. Everyone can see who's coming.",
    },
    {
      kind: 'scene',
      at: LATE,
      caption: 'Later that night. Same outing, same Group Pass.',
      moment: {
        title: 'Leaving early, anyone sharing a cab?',
        setting: 'Main gate',
        intro:
          "10:40 pm. The fireworks are over. You want to leave early, and you'd rather not go alone.",
      },
      children: [],
    },
    {
      kind: 'post_update',
      at: LATE,
      by: 'You',
      text: 'Leaving at 11 from the main gate. Anyone sharing a cab?',
      caption: 'A new update for the whole group.',
    },
    {
      kind: 'update_reply',
      at: LATE + 1,
      by: 'Priya',
      reply: 'in',
      note: 'Meet you at the gate',
      caption: "Priya's in. You won't be leaving on your own.",
    },
    {
      kind: 'update_reply',
      at: LATE + 2,
      by: 'Jordan',
      reply: 'not_me',
      note: 'Staying till the end',
      caption: "Jordan's staying. That's fine too.",
    },
    {
      kind: 'note',
      at: LATE + 3,
      caption: "Sam and Lee haven't replied. No reply is never counted as a no.",
    },
    {
      kind: 'update_reply',
      at: LATE + 18,
      by: 'You',
      reply: 'at_meeting_point',
      note: 'At the main gate',
      caption: "You're at the gate.",
    },
    {
      kind: 'update_reply',
      at: LATE + 18,
      by: 'Priya',
      reply: 'on_my_way',
      caption: "Everyone can see who's leaving, and who's on the way.",
    },
  ],
  endLine: 'One night out, one Group Pass. Plans change, and your group stays in the loop.',
};

export const DEMO_OUTINGS: readonly DemoOuting[] = [splashBay, riversideFestival];
