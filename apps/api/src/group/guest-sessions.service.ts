import { Injectable } from '@nestjs/common';
import { hashToken } from '../auth/domain/tokens';
import type { Prisma } from '@rallvo/database';
import { PrismaService } from '../prisma/prisma.service';
import type { ResolvedGuestSession } from './dto/resolved-guest-session.dto';
import { GUEST_GRACE_MS } from './group.constants';

@Injectable()
export class GuestSessionsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * The device's member for this outing, or null. Resolves up to 24 h past the session's expiry
   * (`expired: true`) so the status read can say the outing has ended; callers treat expired as
   * no access. The member's status and role are always read fresh, never cached.
   */
  async resolve(
    raw: string,
    outingId: string,
    now: Date,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<ResolvedGuestSession | null> {
    const session = await db.guestSession.findUnique({
      where: { tokenHash: hashToken(raw) },
      include: { member: true },
    });
    if (!session || session.member.outingId !== outingId) return null;
    if (now.getTime() >= session.expiresAt.getTime() + GUEST_GRACE_MS) return null;
    return {
      sessionId: session.id,
      member: session.member,
      expired: now.getTime() >= session.expiresAt.getTime(),
    };
  }
}
