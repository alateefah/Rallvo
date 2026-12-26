import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Member, Prisma } from '@rallvo/database';
import type { GroupResponse } from '@rallvo/shared';
import { newToken } from '../auth/domain/tokens';
import { CLOCK } from '../common/clock';
import { PUSH_PROVIDER, type PushProvider } from '../integrations/push/push-provider';
import { PrismaService } from '../prisma/prisma.service';
import { canRemoveMember } from './domain/permissions';
import { setupState } from './domain/setup-state';
import { toGroupResponse } from './domain/to-group-response';
import { toNotificationsSelf } from './domain/to-notifications-self';
import type { GroupActor } from './dto/group-actor.dto';
import {
  groupClosed,
  groupFull,
  memberNotApproved,
  memberNotPending,
  notAMember,
} from './group-exceptions';

@Injectable()
export class GroupService {
  private readonly logger = new Logger(GroupService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    @Inject(CLOCK) private readonly now: () => Date,
    @Inject(PUSH_PROVIDER) private readonly push: PushProvider,
  ) {}

  /** Serialises every group write on one outing (like the Organizer lock in OutingsService). */
  async lockOuting(tx: Prisma.TransactionClient, outingId: string): Promise<void> {
    await tx.$queryRaw`SELECT id FROM "Outing" WHERE id = ${outingId} FOR UPDATE`;
  }

  /**
   * Takes a shared lock on the outing. Writes take FOR UPDATE, so a read inside this transaction
   * cannot interleave with a removal, demotion or suspension.
   */
  async shareLockOuting(tx: Prisma.TransactionClient, outingId: string): Promise<void> {
    await tx.$queryRaw`SELECT id FROM "Outing" WHERE id = ${outingId} FOR SHARE`;
  }

  /**
   * The route read: only the organizer keeps reading once setup has closed. A co-organizer's read
   * runs under the shared lock and re-checks the role, so it cannot outlive a demotion.
   */
  async readGroup(outingId: string, actor: GroupActor): Promise<GroupResponse> {
    if (actor.kind === 'organizer') return this.loadGroup(outingId, actor, this.now());
    return this.prisma.$transaction(async (tx) => {
      await this.shareLockOuting(tx, outingId);
      const now = this.now();
      await this.assertStillCoOrganizer(tx, outingId, actor);
      const group = await this.loadGroup(outingId, actor, now, tx);
      if (!group.open) throw notAMember();
      return group;
    });
  }

  /** The guard checked this outside the lock; a co-organizer must still be one inside it. */
  async assertStillCoOrganizer(
    tx: Prisma.TransactionClient,
    outingId: string,
    actor: GroupActor,
  ): Promise<void> {
    if (actor.kind !== 'co_organizer') return;
    const member = await tx.member.findUnique({ where: { id: actor.memberId } });
    if (
      !member ||
      member.outingId !== outingId ||
      member.status !== 'approved' ||
      member.role !== 'co_organizer'
    ) {
      throw notAMember();
    }
  }

  /** The group as the actor may see it. Pass `actor: null` for a read with no manage rights. */
  async loadGroup(
    outingId: string,
    actor: GroupActor | null,
    now: Date,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<GroupResponse> {
    const outing = await db.outing.findUnique({
      where: { id: outingId },
      include: {
        organizer: { select: { name: true } },
        entitlement: true,
        invitations: { where: { revokedAt: null }, take: 1 },
        members: { where: { status: { in: ['pending', 'approved'] } } },
        children: true,
        // Only the organizer's own subscription (memberId null); it feeds `self`, nobody else's.
        pushSubscriptions: { where: { memberId: null }, take: 1 },
      },
    });
    if (!outing || outing.status === 'canceled') throw new NotFoundException();
    return toGroupResponse({
      organizerName: outing.organizer.name,
      state: setupState(
        {
          outingStatus: outing.status,
          closedAt: outing.closedAt,
          endsAt: outing.endsAt,
          entitlement: outing.entitlement,
        },
        now,
      ),
      actor,
      invitation: outing.invitations[0] ?? null,
      members: outing.members,
      children: outing.children,
      organizerNotifyStatus: outing.organizerNotifyStatus,
      // Only the organizer gets `self`; a co-organizer's own readiness is in the guest response.
      self:
        actor?.kind === 'organizer'
          ? toNotificationsSelf(
              {
                status: outing.organizerNotifyStatus,
                confirmedAt: outing.organizerNotifyConfirmedAt,
                subscription: outing.pushSubscriptions[0] ?? null,
              },
              this.push.publicKey(),
            )
          : null,
    });
  }

  /** Ends a membership (removed or left): role back to guest, and their children need a guardian. */
  async endMembership(
    tx: Prisma.TransactionClient,
    member: Pick<Member, 'id'>,
    status: 'removed' | 'left',
    now: Date,
  ): Promise<void> {
    await tx.member.update({
      where: { id: member.id },
      data: { status, endedAt: now, role: 'guest' },
    });
    await this.clearGuardian(tx, member.id);
    await tx.pushSubscription.deleteMany({ where: { memberId: member.id } });
  }

  private async clearGuardian(tx: Prisma.TransactionClient, memberId: string): Promise<void> {
    await tx.child.updateMany({
      where: { guardianMemberId: memberId },
      data: { guardianMemberId: null, guardianConfirmedAt: null },
    });
  }

  createInvitation(outingId: string, actor: GroupActor): Promise<GroupResponse> {
    return this.write(outingId, actor, async (tx, outing, now) => {
      await this.revokeActive(tx, outingId, now);
      // Spec decision 2: unlike other tokens, this one is stored as-is so the organizer can copy the
      // link again. It only lets someone ask to join; approval is still required.
      await tx.invitation.create({
        data: { outingId, token: newToken().raw, expiresAt: outing.endsAt },
      });
      this.logger.log({ event: 'invitation.created', outingId });
    });
  }

  revokeInvitation(outingId: string, actor: GroupActor): Promise<GroupResponse> {
    return this.write(outingId, actor, async (tx, _outing, now) => {
      await this.revokeActive(tx, outingId, now);
    });
  }

  approve(outingId: string, memberId: string, actor: GroupActor): Promise<GroupResponse> {
    const maxAdults = this.config.getOrThrow<number>('limits.groupMaxAdults');
    return this.write(outingId, actor, async (tx, _outing, now) => {
      const member = await tx.member.findFirst({ where: { id: memberId, outingId } });
      if (!member || member.status !== 'pending') throw memberNotPending();
      const approved = await tx.member.count({ where: { outingId, status: 'approved' } });
      if (approved >= maxAdults) throw groupFull();
      const { count } = await tx.member.updateMany({
        where: { id: memberId, outingId, status: 'pending' },
        data: { status: 'approved', decidedAt: now },
      });
      if (count === 0) throw memberNotPending();
      this.logger.log({ event: 'member.approved', outingId, memberId });
    });
  }

  decline(outingId: string, memberId: string, actor: GroupActor): Promise<GroupResponse> {
    return this.write(outingId, actor, async (tx, _outing, now) => {
      const { count } = await tx.member.updateMany({
        where: { id: memberId, outingId, status: 'pending' },
        data: { status: 'declined', decidedAt: now, endedAt: now },
      });
      if (count === 0) throw memberNotPending();
      this.logger.log({ event: 'member.declined', outingId, memberId });
    });
  }

  declineAll(outingId: string, actor: GroupActor): Promise<GroupResponse> {
    return this.write(outingId, actor, async (tx, _outing, now) => {
      await this.declinePending(tx, outingId, now);
    });
  }

  removeMember(outingId: string, memberId: string, actor: GroupActor): Promise<GroupResponse> {
    return this.write(outingId, actor, async (tx, _outing, now) => {
      const member = await tx.member.findFirst({ where: { id: memberId, outingId } });
      if (!member || member.status !== 'approved') throw memberNotApproved();
      if (!canRemoveMember(actor, member)) throw notAMember();
      const { count } = await tx.member.updateMany({
        where: { id: memberId, outingId, status: 'approved' },
        data: { status: 'removed', endedAt: now, role: 'guest' },
      });
      if (count === 0) throw memberNotApproved();
      await this.clearGuardian(tx, memberId);
      await tx.pushSubscription.deleteMany({ where: { memberId } });
      this.logger.log({ event: 'member.removed', outingId, memberId });
    });
  }

  /** Organizer only (the caller proves ownership): sets or clears the one co-organizer. */
  async setCoOrganizer(
    organizerId: string,
    outingId: string,
    memberId: string | null,
  ): Promise<GroupResponse> {
    const owned = await this.prisma.outing.findFirst({
      where: { id: outingId, organizerId, status: { not: 'canceled' } },
      select: { id: true },
    });
    if (!owned) throw new NotFoundException();
    const actor: GroupActor = { kind: 'organizer', organizerId };
    return this.write(outingId, actor, async (tx) => {
      if (memberId !== null) {
        const member = await tx.member.findFirst({ where: { id: memberId, outingId } });
        if (!member || member.status !== 'approved') throw memberNotApproved();
      }
      await tx.member.updateMany({
        where: { outingId, status: 'approved', role: 'co_organizer' },
        data: { role: 'guest' },
      });
      if (memberId !== null) {
        await tx.member.update({ where: { id: memberId }, data: { role: 'co_organizer' } });
        this.logger.log({ event: 'co_organizer.set', outingId, memberId });
      } else {
        this.logger.log({ event: 'co_organizer.cleared', outingId });
      }
    });
  }

  /**
   * One group write: lock the outing, then read the clock, re-check a co-organizer, re-read the
   * outing with its pass, require setup to be open (else 409 group_closed), act, then return the
   * fresh response as the actor sees it.
   */
  private async write(
    outingId: string,
    actor: GroupActor,
    act: (tx: Prisma.TransactionClient, outing: { endsAt: Date }, now: Date) => Promise<void>,
  ): Promise<GroupResponse> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOuting(tx, outingId);
      const now = this.now();
      await this.assertStillCoOrganizer(tx, outingId, actor);
      const outing = await tx.outing.findUnique({
        where: { id: outingId },
        include: { entitlement: true },
      });
      if (!outing || outing.status === 'canceled') throw new NotFoundException();
      const state = setupState(
        {
          outingStatus: outing.status,
          closedAt: outing.closedAt,
          endsAt: outing.endsAt,
          entitlement: outing.entitlement,
        },
        now,
      );
      if (!state.open) throw groupClosed();
      await act(tx, outing, now);
      return this.loadGroup(outingId, actor, now, tx);
    });
  }

  /** Revokes the active link, if any, and declines the requests that were waiting on it. */
  private async revokeActive(tx: Prisma.TransactionClient, outingId: string, now: Date) {
    const { count } = await tx.invitation.updateMany({
      where: { outingId, revokedAt: null },
      data: { revokedAt: now },
    });
    if (count > 0) {
      await this.declinePending(tx, outingId, now);
      this.logger.log({ event: 'invitation.revoked', outingId });
    }
  }

  private async declinePending(tx: Prisma.TransactionClient, outingId: string, now: Date) {
    await tx.member.updateMany({
      where: { outingId, status: 'pending' },
      data: { status: 'declined', decidedAt: now, endedAt: now },
    });
  }
}
