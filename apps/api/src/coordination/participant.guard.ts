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
import { readGuestCookie } from '../group/domain/guest-cookie';
import { notAMember } from '../group/group-exceptions';
import { GuestSessionsService } from '../group/guest-sessions.service';
import { PrismaService } from '../prisma/prisma.service';
import type { Participant, ParticipantRequest } from './dto/participant.dto';

/**
 * Like GroupActorGuard, but any approved member with a live session is a participant (not only the
 * co-organizer). Role and status are read fresh on every request; nothing is cached.
 */
@Injectable()
export class ParticipantGuard implements CanActivate {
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

    const organizer = await this.organizerParticipant(http.getResponse<Response>(), req, outingId);
    const participant =
      organizer.participant ?? (await this.memberParticipant(req, outingId, organizer.signedIn));
    (req as ParticipantRequest).participant = participant;
    return true;
  }

  /** `signedIn` is true for any valid organizer session, whether or not it owns this outing. */
  private async organizerParticipant(
    res: Response,
    req: Request,
    outingId: string,
  ): Promise<{ signedIn: boolean; participant: Participant | null }> {
    const raw: unknown = req.cookies?.[SESSION_COOKIE];
    if (typeof raw !== 'string' || raw === '') return { signedIn: false, participant: null };
    const result = await this.auth.authenticate(raw);
    if (!result) return { signedIn: false, participant: null };
    if (result.refreshed) {
      res.cookie(SESSION_COOKIE, raw, sessionCookieSetOptions(this.config.get('appEnv')));
    }
    const owned = await this.prisma.outing.findFirst({
      where: { id: outingId, organizerId: result.organizer.id, status: { not: 'canceled' } },
      select: { id: true },
    });
    return {
      signedIn: true,
      participant: owned ? { kind: 'organizer', organizerId: result.organizer.id, outingId } : null,
    };
  }

  /** No session and no guest cookie is 401 (so the web can send an expired organizer to sign in). */
  private async memberParticipant(
    req: Request,
    outingId: string,
    signedIn: boolean,
  ): Promise<Participant> {
    const raw = readGuestCookie(req, outingId);
    if (raw === null) throw signedIn ? new NotFoundException() : new UnauthorizedException();
    const resolved = await this.guests.resolve(raw, outingId, this.now());
    if (!resolved || resolved.expired || resolved.member.status !== 'approved') {
      throw notAMember();
    }
    return {
      kind: 'member',
      memberId: resolved.member.id,
      role: resolved.member.role,
      outingId,
    };
  }
}
