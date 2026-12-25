import type { Request } from 'express';

export type GroupActor =
  { kind: 'organizer'; organizerId: string } | { kind: 'co_organizer'; memberId: string };

export type GroupActorRequest = Request & { groupActor: GroupActor };
