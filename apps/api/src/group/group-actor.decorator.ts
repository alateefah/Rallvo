import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { GroupActor, GroupActorRequest } from './dto/group-actor.dto';

/** The actor GroupActorGuard attached to the request. Use only on routes behind that guard. */
export const CurrentGroupActor = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): GroupActor =>
    ctx.switchToHttp().getRequest<GroupActorRequest>().groupActor,
);
