import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@rallvo/database';
import { CLOCK } from '../common/clock';
import { PrismaService } from '../prisma/prisma.service';
import { computeOutingStatus } from './domain/compute-outing-status';
import { editableFields } from './domain/edit-rules';
import { hasOpenCheckout } from './domain/payment-flags';
import { parseSchedule } from './domain/parse-schedule';
import { ScheduleError } from './domain/schedule-error';
import { isIanaStyleName } from './domain/time-zone-name';
import { toOutingResponse } from './domain/to-outing-response';
import type { CreateOutingDto } from './dto/create-outing.dto';
import type { OutingResponse } from './dto/outing-response.dto';
import type { UpdateOutingDto } from './dto/update-outing.dto';
import {
  datesLocked,
  fieldLocked,
  incompleteSchedule,
  outingNotDeletable,
  paymentPending,
  rateLimited,
  scheduleHttpError,
  tooManyUnpaid,
} from './outing-exceptions';

const WITH_PAYMENTS = {
  payments: { orderBy: { createdAt: 'asc' } },
  entitlement: { select: { id: true } },
} as const;
const HOUR_MS = 3_600_000;

@Injectable()
export class OutingsService {
  private readonly logger = new Logger(OutingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    @Inject(CLOCK) private readonly now: () => Date,
  ) {}

  async list(organizerId: string): Promise<OutingResponse[]> {
    const now = this.now();
    const rows = await this.prisma.outing.findMany({
      where: { organizerId, status: { not: 'canceled' } },
      include: WITH_PAYMENTS,
      orderBy: [{ startsAt: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map((row) => toOutingResponse(row, now));
  }

  async get(organizerId: string, outingId: string): Promise<OutingResponse> {
    return toOutingResponse(await this.getOwned(organizerId, outingId), this.now());
  }

  /** The caller's own, non-canceled outing with its payments; 404 for anyone else's. */
  async getOwned(organizerId: string, outingId: string) {
    const outing = await this.prisma.outing.findFirst({
      where: { id: outingId, organizerId, status: { not: 'canceled' } },
      include: WITH_PAYMENTS,
    });
    if (!outing) throw new NotFoundException();
    return outing;
  }

  async create(organizerId: string, dto: CreateOutingDto): Promise<OutingResponse> {
    const now = this.now();
    const { startsAt, endsAt } = this.schedule(dto, now);
    const maxUnpaid = this.config.getOrThrow<number>('limits.maxFutureUnpaidOutings');
    const maxPerHour = this.config.getOrThrow<number>('limits.outingCreatesPerHour');

    const created = await this.prisma.$transaction(async (tx) => {
      // One lock per organizer: concurrent creates queue here, so the counts below are exact.
      await tx.$queryRaw`SELECT id FROM "Organizer" WHERE id = ${organizerId} FOR UPDATE`;
      // Counts every outing created, canceled ones included, so deleting drafts does not reset it.
      const recent = await tx.outing.count({
        where: { organizerId, createdAt: { gte: new Date(now.getTime() - HOUR_MS) } },
      });
      if (recent >= maxPerHour) throw rateLimited();
      const unpaid = await tx.outing.count({
        where: {
          organizerId,
          status: { in: ['draft', 'payment_pending'] },
          startsAt: { gt: now },
        },
      });
      if (unpaid >= maxUnpaid) throw tooManyUnpaid();
      return tx.outing.create({
        data: {
          organizerId,
          name: dto.name,
          timeZone: dto.timeZone,
          startsAt,
          endsAt,
          destination: dto.destination || null,
          venueContact: dto.venueContact || null,
          createdAt: now,
        },
        include: WITH_PAYMENTS,
      });
    });
    this.logger.log(`outing.created outingId=${created.id} organizerId=${organizerId}`);
    return toOutingResponse(created, now);
  }

  async update(
    organizerId: string,
    outingId: string,
    dto: UpdateOutingDto,
  ): Promise<OutingResponse> {
    const now = this.now();
    const scheduleKeys = [dto.timeZone, dto.startLocal, dto.endLocal];
    const touchesSchedule = scheduleKeys.some((v) => v !== undefined);
    if (touchesSchedule && scheduleKeys.some((v) => v === undefined)) throw incompleteSchedule();
    const maxUnpaid = this.config.getOrThrow<number>('limits.maxFutureUnpaidOutings');

    await this.prisma.$transaction(async (tx) => {
      // Lock first, then decide everything from a read taken under the lock: a concurrent
      // PATCH or create on this organizer cannot change what was counted in the meantime.
      await tx.$queryRaw`SELECT id FROM "Organizer" WHERE id = ${organizerId} FOR UPDATE`;
      // Then the outing lock (closure and purge take it): the lifecycle below is read under it.
      await tx.$queryRaw`SELECT id FROM "Outing" WHERE id = ${outingId} FOR UPDATE`;
      const outing = await tx.outing.findFirst({
        where: { id: outingId, organizerId, status: { not: 'canceled' } },
        include: WITH_PAYMENTS,
      });
      if (!outing) throw new NotFoundException();
      if (outing.status === 'payment_pending' || hasOpenCheckout(outing.payments, now)) {
        throw paymentPending();
      }

      // A closed or purged outing is over, whatever its stored status says: nothing is editable.
      const lifecycle =
        outing.closedAt || outing.purgedAt ? 'completed' : computeOutingStatus(outing, now);
      const allowed = editableFields(lifecycle, false);
      if (touchesSchedule && !allowed.has('startsAt')) throw datesLocked();
      const data: Prisma.OutingUpdateManyMutationInput = {};
      if (dto.name !== undefined) {
        if (!allowed.has('name')) throw fieldLocked();
        data.name = dto.name;
      }
      for (const key of ['destination', 'venueContact'] as const) {
        if (dto[key] === undefined) continue;
        if (!allowed.has(key)) throw fieldLocked();
        data[key] = dto[key] || null;
      }
      if (touchesSchedule) {
        const { startsAt, endsAt } = this.schedule(
          { timeZone: dto.timeZone!, startLocal: dto.startLocal!, endLocal: dto.endLocal! },
          now,
        );
        Object.assign(data, { timeZone: dto.timeZone, startsAt, endsAt });
        // A draft whose start was in the past is not in the future-unpaid count; moving it
        // into the future adds to the count.
        if (outing.status === 'draft' && outing.startsAt <= now) {
          const unpaid = await tx.outing.count({
            where: {
              organizerId,
              id: { not: outingId },
              status: { in: ['draft', 'payment_pending'] },
              startsAt: { gt: now },
            },
          });
          if (unpaid >= maxUnpaid) throw tooManyUnpaid();
        }
      }
      await tx.outing.update({ where: { id: outingId }, data });
    });
    return this.get(organizerId, outingId);
  }

  /** Soft delete. Only drafts can go: a paid outing needs a refund path, a pending one a closed checkout. */
  async remove(organizerId: string, outingId: string): Promise<void> {
    const now = this.now();
    const outing = await this.getOwned(organizerId, outingId);
    if (outing.status === 'payment_pending' || hasOpenCheckout(outing.payments, now)) {
      throw paymentPending();
    }
    if (outing.status !== 'draft') throw outingNotDeletable();
    const { count } = await this.prisma.outing.updateMany({
      where: { id: outingId, organizerId, status: 'draft' },
      data: { status: 'canceled' },
    });
    if (count === 0) throw paymentPending();
    this.logger.log(`outing.deleted outingId=${outingId} organizerId=${organizerId}`);
  }

  private schedule(input: { timeZone: string; startLocal: string; endLocal: string }, now: Date) {
    try {
      if (!isIanaStyleName(input.timeZone)) throw new ScheduleError('invalid_time_zone');
      return parseSchedule(input, now);
    } catch (error) {
      if (error instanceof ScheduleError) throw scheduleHttpError(error);
      throw error;
    }
  }
}
