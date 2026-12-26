import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Member, Prisma } from '@rallvo/database';
import type { GuestOutingResponse, InvitePreview } from '@rallvo/shared';
import { newToken, hashToken } from '../auth/domain/tokens';
import { CLOCK } from '../common/clock';
import { PUSH_PROVIDER, type PushProvider } from '../integrations/push/push-provider';
import { PrismaService } from '../prisma/prisma.service';
import { GroupNameError, parseGroupName } from './domain/display-name';
import { setupState } from './domain/setup-state';
import { toNotificationsSelf } from './domain/to-notifications-self';
import type { JoinResult } from './dto/join-result.dto';
import { GUEST_GRACE_MS } from './group.constants';
import {
  groupFull,
  guestNotFound,
  inviteUnavailable,
  invalidName,
  requestDeclined,
  tooManyRequests,
} from './group-exceptions';
import { GroupService } from './group.service';
import { GuestSessionsService } from './guest-sessions.service';

@Injectable()
export class GuestAccessService {
  private readonly logger = new Logger(GuestAccessService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly group: GroupService,
    private readonly sessions: GuestSessionsService,
    @Inject(CLOCK) private readonly now: () => Date,
    @Inject(PUSH_PROVIDER) private readonly push: PushProvider,
  ) {}

  async preview(
    token: string,
    cookieFor: (outingId: string) => string | null,
  ): Promise<InvitePreview> {
    const now = this.now();
    const invitation = await this.findInvitation(this.prisma, token);
    if (!invitation) throw inviteUnavailable();
    const { outing } = invitation;
    const preview: InvitePreview = {
      organizerName: outing.organizer.name,
      startsAt: outing.startsAt.toISOString(),
      endsAt: outing.endsAt.toISOString(),
      timeZone: outing.timeZone,
    };
    // A device that already belongs to this outing is told so even if the link was rotated, turned
    // off or has expired. Only a token that maps to an invitation of that outing counts.
    const existing = await this.liveMember(cookieFor(outing.id), outing.id, now);
    if (existing) return { ...preview, existing: { outingId: outing.id } };
    this.assertUsable(invitation, now);
    return preview;
  }

  async join(
    token: string,
    displayName: string,
    cookieFor: (outingId: string) => string | null,
  ): Promise<JoinResult> {
    let name: string;
    try {
      name = parseGroupName(displayName);
    } catch (error) {
      if (error instanceof GroupNameError) throw invalidName();
      throw error;
    }
    const maxAdults = this.config.getOrThrow<number>('limits.groupMaxAdults');
    const maxPending = this.config.getOrThrow<number>('limits.groupMaxPending');

    // The outing id comes from the unlocked read; everything is re-validated under the lock.
    const first = await this.validInvitation(this.prisma, token, this.now());
    const outingId = first.outing.id;
    const cookie = cookieFor(outingId);
    const existing = await this.liveMember(cookie, outingId, this.now());
    const previous = existing ?? (await this.resolvedMember(cookie, outingId, this.now()));

    return this.prisma.$transaction(async (tx) => {
      await this.group.lockOuting(tx, outingId);
      const now = this.now();
      const { invitation, outing } = await this.validInvitation(tx, token, now);
      if (previous) {
        const current = await tx.member.findUnique({ where: { id: previous.id } });
        if (current && (current.status === 'pending' || current.status === 'approved')) {
          return {
            response: { outingId, status: current.status },
            session: null,
          };
        }
        // Declined or removed on this very link: they may ask again only through a new link.
        if (
          current &&
          (current.status === 'declined' || current.status === 'removed') &&
          current.invitationId === invitation.id
        ) {
          throw requestDeclined();
        }
      }
      const pending = await tx.member.count({ where: { outingId, status: 'pending' } });
      if (pending >= maxPending) throw tooManyRequests();
      const approved = await tx.member.count({ where: { outingId, status: 'approved' } });
      if (approved >= maxAdults) throw groupFull();

      const member = await tx.member.create({
        data: { outingId, invitationId: invitation.id, displayName: name, requestedAt: now },
      });
      const raw = newToken().raw;
      await tx.guestSession.create({
        data: { tokenHash: hashToken(raw), memberId: member.id, expiresAt: outing.endsAt },
      });
      this.logger.log({ event: 'member.requested', outingId, memberId: member.id });
      return {
        response: { outingId, status: 'pending' as const },
        session: { raw, maxAgeMs: outing.endsAt.getTime() - now.getTime() + GUEST_GRACE_MS },
      };
    });
  }

  async read(outingId: string, raw: string | null): Promise<GuestOutingResponse> {
    if (raw === null) throw guestNotFound();
    // One transaction under a shared outing lock: the membership, pass and group are read as of
    // one moment, so a removal or suspension cannot land between them.
    return this.prisma.$transaction(async (tx) => {
      await this.group.shareLockOuting(tx, outingId);
      const now = this.now();
      const resolved = await this.sessions.resolve(raw, outingId, now, tx);
      if (!resolved) throw guestNotFound();
      const { member } = resolved;
      const me = {
        memberId: member.id,
        displayName: member.displayName,
        status: member.status,
        role: member.role,
      };
      const outing = await tx.outing.findUnique({
        where: { id: outingId },
        include: { organizer: { select: { name: true } }, entitlement: true },
      });
      if (!outing || outing.status === 'canceled') throw guestNotFound();
      const empty = {
        outing: null,
        adults: null,
        children: null,
        notifications: null,
        manage: null,
      };
      const base = { me, organizerName: outing.organizer.name };

      if (resolved.expired) return { ...base, closedReason: 'ended' as const, ...empty };
      if (member.status !== 'pending' && member.status !== 'approved') {
        return { ...base, closedReason: null, ...empty };
      }
      const state = setupState(
        {
          outingStatus: outing.status,
          closedAt: outing.closedAt,
          endsAt: outing.endsAt,
          entitlement: outing.entitlement,
        },
        now,
      );
      if (member.status === 'pending' || !state.open) {
        return { ...base, closedReason: state.closedReason, ...empty };
      }
      const coOrganizer = member.role === 'co_organizer';
      const view = await this.group.loadGroup(
        outingId,
        coOrganizer ? { kind: 'co_organizer', memberId: member.id } : null,
        now,
        tx,
      );
      const subscription = await tx.pushSubscription.findFirst({
        where: { outingId, memberId: member.id },
      });
      return {
        ...base,
        closedReason: null,
        outing: {
          name: outing.name,
          startsAt: outing.startsAt.toISOString(),
          endsAt: outing.endsAt.toISOString(),
          timeZone: outing.timeZone,
        },
        adults: view.adults.map((a) => ({
          id: a.id,
          displayName: a.displayName,
          role: a.role,
          approvedAt: a.approvedAt,
        })),
        children: view.children,
        notifications: toNotificationsSelf(
          {
            status: member.notifyStatus,
            confirmedAt: member.notifyConfirmedAt,
            subscription,
          },
          this.push.publicKey(),
        ),
        manage: coOrganizer ? view : null,
      };
    });
  }

  /** Pending or approved becomes `left`; this device's session is deleted either way. */
  async leave(outingId: string, raw: string | null): Promise<void> {
    const first = raw === null ? null : await this.sessions.resolve(raw, outingId, this.now());
    if (!first) throw guestNotFound();
    await this.prisma.$transaction(async (tx) => {
      await this.group.lockOuting(tx, outingId);
      const now = this.now();
      const member = await tx.member.findUnique({ where: { id: first.member.id } });
      let left = false;
      if (member?.status === 'pending') {
        await tx.member.update({
          where: { id: member.id },
          data: { status: 'left', endedAt: now },
        });
        left = true;
      } else if (member?.status === 'approved') {
        await this.group.endMembership(tx, member, 'left', now);
        left = true;
      }
      await tx.guestSession.deleteMany({ where: { id: first.sessionId } });
      this.logger.log({
        event: left ? 'member.left' : 'guest_session.cleared',
        outingId,
        memberId: first.member.id,
      });
    });
  }

  private async liveMember(
    raw: string | null,
    outingId: string,
    now: Date,
  ): Promise<Member | null> {
    if (raw === null) return null;
    const resolved = await this.sessions.resolve(raw, outingId, now);
    if (!resolved || resolved.expired) return null;
    const { member } = resolved;
    return member.status === 'pending' || member.status === 'approved' ? member : null;
  }

  /** The member a cookie resolves to, whatever its status (null when absent or past the grace). */
  private async resolvedMember(
    raw: string | null,
    outingId: string,
    now: Date,
  ): Promise<Member | null> {
    if (raw === null) return null;
    const resolved = await this.sessions.resolve(raw, outingId, now);
    return resolved ? resolved.member : null;
  }

  private findInvitation(db: Prisma.TransactionClient, token: string) {
    return db.invitation.findUnique({
      where: { token },
      include: {
        outing: { include: { organizer: { select: { name: true } }, entitlement: true } },
      },
    });
  }

  /** 404 invite_unavailable unless the link is live and setup is open. */
  private assertUsable(
    invitation: NonNullable<Awaited<ReturnType<GuestAccessService['findInvitation']>>>,
    now: Date,
  ): void {
    const { outing } = invitation;
    if (invitation.revokedAt || invitation.expiresAt.getTime() <= now.getTime()) {
      throw inviteUnavailable();
    }
    const state = setupState(
      {
        outingStatus: outing.status,
        closedAt: outing.closedAt,
        endsAt: outing.endsAt,
        entitlement: outing.entitlement,
      },
      now,
    );
    if (outing.status === 'canceled' || !state.open) throw inviteUnavailable();
  }

  /** The invitation and its outing, or 404 invite_unavailable (also when setup is not open). */
  private async validInvitation(db: Prisma.TransactionClient, token: string, now: Date) {
    const invitation = await this.findInvitation(db, token);
    if (!invitation) throw inviteUnavailable();
    this.assertUsable(invitation, now);
    return { invitation, outing: invitation.outing };
  }
}
