import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AuthenticatedRequest } from './dto/authenticated-request.dto';

/** The organizer SessionGuard attached to the request. Use only on routes behind SessionGuard. */
export const CurrentOrganizer = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest<AuthenticatedRequest>().organizer;
});
