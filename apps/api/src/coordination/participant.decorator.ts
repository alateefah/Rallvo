import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Participant, ParticipantRequest } from './dto/participant.dto';

/** The participant ParticipantGuard attached to the request. Use only behind that guard. */
export const CurrentParticipant = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): Participant =>
    ctx.switchToHttp().getRequest<ParticipantRequest>().participant,
);
