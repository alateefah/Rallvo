import type { MemberRoleValue } from '@rallvo/shared';
import type { Request } from 'express';

export type Participant =
  | { kind: 'organizer'; organizerId: string; outingId: string }
  | { kind: 'member'; memberId: string; role: MemberRoleValue; outingId: string };

export type ParticipantRequest = Request & { participant: Participant };
