import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@rallvo/database';
import type { GroupResponse } from '@rallvo/shared';
import { CLOCK } from '../common/clock';
import { PrismaService } from '../prisma/prisma.service';
import { GroupNameError, parseGroupName } from './domain/display-name';
import { setupState } from './domain/setup-state';
import type { GroupActor } from './dto/group-actor.dto';
import type { CreateChildDto } from './dto/create-child.dto';
import type { UpdateChildDto } from './dto/update-child.dto';
import {
  childHasOpenAlert,
  childLimit,
  groupClosed,
  guardianConfirmationRequired,
  invalidGuardian,
  invalidName,
} from './group-exceptions';
import { GroupService } from './group.service';

@Injectable()
export class ChildrenService {
  private readonly logger = new Logger(ChildrenService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly group: GroupService,
    @Inject(CLOCK) private readonly now: () => Date,
  ) {}

  create(organizerId: string, outingId: string, dto: CreateChildDto): Promise<GroupResponse> {
    const maxChildren = this.config.getOrThrow<number>('limits.groupMaxChildren');
    return this.write(organizerId, outingId, async (tx, now) => {
      const name = this.name(dto.name);
      if (dto.guardianConfirmed !== true) throw guardianConfirmationRequired();
      await this.assertGuardian(tx, outingId, dto.guardianMemberId);
      if ((await tx.child.count({ where: { outingId } })) >= maxChildren) throw childLimit();
      const child = await tx.child.create({
        data: {
          outingId,
          name,
          ageRange: dto.ageRange ?? null,
          guardianMemberId: dto.guardianMemberId,
          guardianConfirmedAt: now,
        },
      });
      this.logger.log({ event: 'child.added', outingId, childId: child.id });
    });
  }

  update(
    organizerId: string,
    outingId: string,
    childId: string,
    dto: UpdateChildDto,
  ): Promise<GroupResponse> {
    return this.write(organizerId, outingId, async (tx, now) => {
      const child = await tx.child.findFirst({ where: { id: childId, outingId } });
      if (!child) throw new NotFoundException();
      const data: Prisma.ChildUncheckedUpdateInput = {};
      if (dto.name !== undefined) data.name = this.name(dto.name);
      if (dto.ageRange !== undefined) data.ageRange = dto.ageRange;
      if (dto.guardianMemberId !== undefined) {
        if (dto.guardianConfirmed !== true) throw guardianConfirmationRequired();
        await this.assertGuardian(tx, outingId, dto.guardianMemberId);
        data.guardianMemberId = dto.guardianMemberId;
        data.guardianConfirmedAt = now;
      }
      await tx.child.update({ where: { id: childId }, data });
      this.logger.log({ event: 'child.updated', outingId, childId });
    });
  }

  remove(organizerId: string, outingId: string, childId: string): Promise<GroupResponse> {
    return this.write(organizerId, outingId, async (tx) => {
      // The open-alert check applies only while urgent alerts are on; with the flag off nothing
      // can close an alert, so it must not block removal.
      if (this.config.get<boolean>('urgentAlertsEnabled') === true) {
        const open = await tx.urgentAlert.findFirst({
          where: { childId, outingId, closedAt: null },
          select: { id: true },
        });
        if (open) throw childHasOpenAlert();
      }
      const { count } = await tx.child.deleteMany({ where: { id: childId, outingId } });
      if (count === 0) throw new NotFoundException();
      this.logger.log({ event: 'child.removed', outingId, childId });
    });
  }

  private name(raw: string): string {
    try {
      return parseGroupName(raw);
    } catch (error) {
      if (error instanceof GroupNameError) throw invalidName();
      throw error;
    }
  }

  /** null means the organizer; otherwise an approved member of this outing. */
  private async assertGuardian(
    tx: Prisma.TransactionClient,
    outingId: string,
    guardianMemberId: string | null,
  ): Promise<void> {
    if (guardianMemberId === null) return;
    const member = await tx.member.findFirst({
      where: { id: guardianMemberId, outingId, status: 'approved' },
      select: { id: true },
    });
    if (!member) throw invalidGuardian();
  }

  /** Locks the outing, requires the organizer to own it and setup to be open, acts, re-reads. */
  private write(
    organizerId: string,
    outingId: string,
    act: (tx: Prisma.TransactionClient, now: Date) => Promise<void>,
  ): Promise<GroupResponse> {
    const actor: GroupActor = { kind: 'organizer', organizerId };
    return this.prisma.$transaction(async (tx) => {
      await this.group.lockOuting(tx, outingId);
      const now = this.now();
      const outing = await tx.outing.findFirst({
        where: { id: outingId, organizerId, status: { not: 'canceled' } },
        include: { entitlement: true },
      });
      if (!outing) throw new NotFoundException();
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
      await act(tx, now);
      return this.group.loadGroup(outingId, actor, now, tx);
    });
  }
}
