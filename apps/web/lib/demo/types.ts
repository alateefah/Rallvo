/**
 * Types for the scripted `/demo` stories. Fictional data only: the demo never
 * calls the API and stores nothing.
 *
 * Story time is counted in whole minutes from the scenario's start, so the
 * demo renders the same on the server and in the browser.
 */

/** One-tap replies to "Where is [child]?" (MVP FR-203–205). */
export type RequestReply =
  'with_me' | 'can_see' | 'saw_earlier' | 'not_with_me' | 'checking' | 'unable';

/** One-tap replies to a group update (new requirement, 2026-12-23). */
export type UpdateReply = 'in' | 'not_me' | 'on_my_way' | 'at_meeting_point';

export interface DemoChild {
  id: string;
  name: string;
  age: number;
  pronoun: 'her' | 'him';
  /** Adults reporting they are with the child when the story starts. */
  withAdults: { by: string; at: number }[];
  /** Latest report when the story starts; null when there is none. */
  report: ChildReport | null;
}

export interface ChildReport {
  by: string;
  kind: 'with' | 'can_see';
  place: string | null;
  at: number;
}

interface StepBase {
  /** Story minutes from the scenario start. */
  at: number;
  /** One line under the demo explaining what just happened. */
  caption: string;
}

export type DemoStep =
  | (StepBase & { kind: 'ask'; by: string; childId: string; text: string })
  | (StepBase & {
      kind: 'reply';
      by: string;
      reply: RequestReply;
      /** Where the child is, as a structured field. Only this reaches the child's card. */
      place?: string;
      /** Words the adult typed. Shown as a quote, never read as a status or a place. */
      note?: string;
    })
  | (StepBase & { kind: 'no_longer_with_me'; by: string; childId: string })
  | (StepBase & { kind: 'close_request'; by: string })
  | (StepBase & { kind: 'post_update'; by: string; text: string })
  | (StepBase & { kind: 'update_reply'; by: string; reply: UpdateReply; note?: string })
  | (StepBase & { kind: 'note' });

export interface DemoScenario {
  id: string;
  /** Short label for the tab. */
  tab: string;
  title: string;
  group: string;
  setting: string;
  /** Wall-clock start of the story, 24-hour. */
  start: { hour: number; minute: number };
  /** Everyone in the group. "You" is the viewer. */
  adults: string[];
  /** Empty for an adults-only group. */
  children: DemoChild[];
  /** Adults-only groups: what each person's card says before anyone posts. */
  idleStatus?: string;
  intro: string;
  steps: DemoStep[];
  endLine: string;
}
