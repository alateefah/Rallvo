/** Whose readiness an action is about: the organizer (not a Member row) or one approved member. */
export type NotifyOwner =
  { kind: 'organizer'; outingId: string } | { kind: 'member'; outingId: string; memberId: string };
