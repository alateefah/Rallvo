import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { SESSION_COOKIE } from '../auth/auth.constants';
import { AuthService } from '../auth/auth.service';
import { sessionCookieSetOptions } from '../auth/session-cookie';
import { CLOCK } from '../common/clock';
import { PrismaService } from '../prisma/prisma.service';
import type { GroupActor, GroupActorRequest } from './dto/group-actor.dto';
import { readGuestCookie } from './domain/guest-cookie';
import { notAMember } from './group-exceptions';
import { GuestSessionsService } from './guest-sessions.service';

/**
 * Decides who is acting on `/outings/:id/...` on every request: the owning organizer, else the
 * outing's current co-organizer (read fresh from the database). Nothing is cached.
 */
@Injectable()
export class GroupActorGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly guests: GuestSessionsService,
    @Inject(CLOCK) private readonly now: () => Date,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const outingId = String(req.params.id ?? '');

    const organizer = await this.organizerActor(http.getResponse<Response>(), req, outingId);
    const actor =
      organizer.actor ?? (await this.coOrganizerActor(req, outingId, organizer.signedIn));
    (req as GroupActorRequest).groupActor = actor;
    return true;
  }

  /** `signedIn` is true for any valid organizer session, whether or not it owns this outing. */
  private async organizerActor(
    res: Response,
    req: Request,
    outingId: string,
  ): Promise<{ signedIn: boolean; actor: GroupActor | null }> {
    const raw: unknown = req.cookies?.[SESSION_COOKIE];
    if (typeof raw !== 'string' || raw === '') return { signedIn: false, actor: null };
    const result = await this.auth.authenticate(raw);
    if (!result) return { signedIn: false, actor: null };
    if (result.refreshed) {
      res.cookie(SESSION_COOKIE, raw, sessionCookieSetOptions(this.config.get('appEnv')));
    }
    const owned = await this.prisma.outing.findFirst({
      where: { id: outingId, organizerId: result.organizer.id, status: { not: 'canceled' } },
      select: { id: true },
    });
    return {
      signedIn: true,
      actor: owned ? { kind: 'organizer', organizerId: result.organizer.id } : null,
    };
  }

  /** No session and no guest cookie is 401 (so the web can send an expired organizer to sign in). */
  private async coOrganizerActor(
    req: Request,
    outingId: string,
    signedIn: boolean,
  ): Promise<GroupActor> {
    const raw = readGuestCookie(req, outingId);
    if (raw === null) throw signedIn ? new NotFoundException() : new UnauthorizedException();
    const resolved = await this.guests.resolve(raw, outingId, this.now());
    if (
      !resolved ||
      resolved.expired ||
      resolved.member.status !== 'approved' ||
      resolved.member.role !== 'co_organizer'
    ) {
      throw notAMember();
    }
    return { kind: 'co_organizer', memberId: resolved.member.id };
  }
}
