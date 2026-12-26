import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@rallvo/database';
import { REPORT_WINDOW_HOURS } from '@rallvo/shared';
import { GroupService } from '../group/group.service';
import { PrismaService } from '../prisma/prisma.service';
import { PURGE_TX_TIMEOUT_MS } from './closure.constants';
import {
  emptyCounts,
  neutralOutingName,
  PURGE_TABLES,
  type PurgeCounts,
} from './domain/purge-plan';
import type { PurgeOutcome, PurgeRunner } from './dto/purge-runner.dto';

const HOUR = 3_600_000;

/**
 * Deletes a closed outing's identifiable group data (FR-305). One transaction under the outing
 * lock, re-checking under it. Keeps the Outing row and every billing row.
 *
 * Verification: after the deletes it counts what is left in each deleted table for the outing.
 * If anything remains, the deletes are COMMITTED (the identifiable data we could remove should go
 * now, not wait on a retry), `purgedAt` stays null, `outing.purge_incomplete` is logged at error
 * level, and the outcome is 'incomplete'. The next tick selects the outing again (purgedAt null)
 * and retries, so the outing is never reported purged while data remains.
 */
@Injectable()
export class PurgeService implements PurgeRunner {
  private readonly logger = new Logger(PurgeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly group: GroupService,
  ) {}

  async purgeOuting(
    outingId: string,
    now: Date,
    options: { early: boolean },
  ): Promise<PurgeOutcome> {
    const result = await this.prisma.$transaction(
      async (tx) => {
        await this.group.lockOuting(tx, outingId);
        const outing = await tx.outing.findUnique({ where: { id: outingId } });
        if (!outing || !outing.closedAt) return { outcome: 'not_due' as const };
        if (outing.purgedAt) return { outcome: 'already' as const };
        // An earlier early request persists as reportDeletedEarly, so a retry stays early.
        const early = options.early || outing.reportDeletedEarly;
        const windowOver = outing.closedAt.getTime() + REPORT_WINDOW_HOURS * HOUR <= now.getTime();
        if (!windowOver && !early) return { outcome: 'not_due' as const };

        const counts = await this.deleteGroupData(tx, outingId);
        await tx.organizerFeedback.updateMany({
          where: { outingRef: outingId },
          data: { outingRef: null },
        });
        const left = await this.countRemaining(tx, outingId);
        const complete = Object.values(left).every((n) => n === 0);
        await tx.outing.update({
          where: { id: outingId },
          data: {
            name: neutralOutingName(outing.startsAt, outing.timeZone),
            destination: null,
            venueContact: null,
            // The early intent is saved with the deletes, even if verification fails below.
            ...(early ? { reportDeletedEarly: true } : {}),
            ...(complete ? { purgedAt: now } : {}),
          },
        });
        return {
          outcome: complete ? ('purged' as const) : ('incomplete' as const),
          counts,
          left,
          early,
        };
      },
      { timeout: PURGE_TX_TIMEOUT_MS },
    );

    if (result.outcome === 'purged') {
      this.logger.log({
        event: 'outing.purged',
        outingId,
        counts: result.counts,
        early: options.early,
      });
    } else if (result.outcome === 'incomplete') {
      this.logger.error({ event: 'outing.purge_incomplete', outingId, counts: result.left });
    }
    return result.outcome;
  }

  /** Rows of every deleted table still belonging to the outing. A seam the tests can spy on. */
  protected async countRemaining(
    tx: Prisma.TransactionClient,
    outingId: string,
  ): Promise<PurgeCounts> {
    const out = emptyCounts();
    for (const table of PURGE_TABLES) out[table] = await this.query(tx, table, outingId, 'count');
    return out;
  }

  private async deleteGroupData(
    tx: Prisma.TransactionClient,
    outingId: string,
  ): Promise<PurgeCounts> {
    const out = emptyCounts();
    for (const table of PURGE_TABLES) out[table] = await this.query(tx, table, outingId, 'delete');
    return out;
  }

  /** Every table is reached through its outing, directly or through a parent that has the id. */
  private async query(
    tx: Prisma.TransactionClient,
    table: (typeof PURGE_TABLES)[number],
    outingId: string,
    op: 'count' | 'delete',
  ): Promise<number> {
    const alert = { alert: { outingId } };
    const question = { question: { outingId } };
    const member = { member: { outingId } };
    const run = async <W>(
      model: {
        count: (a: { where: W }) => Promise<number>;
        deleteMany: (a: { where: W }) => Promise<{ count: number }>;
      },
      where: W,
    ): Promise<number> =>
      op === 'count' ? model.count({ where }) : (await model.deleteMany({ where })).count;
    switch (table) {
      case 'alertDelivery':
        return run(tx.alertDelivery, alert);
      case 'alertRecipient':
        return run(tx.alertRecipient, alert);
      case 'alertResponse':
        return run(tx.alertResponse, alert);
      case 'urgentAlert':
        return run(tx.urgentAlert, { outingId });
      case 'questionReminder':
        return run(tx.questionReminder, question);
      case 'questionReply':
        return run(tx.questionReply, question);
      case 'whereaboutsQuestion':
        return run(tx.whereaboutsQuestion, { outingId });
      case 'childReport':
        return run(tx.childReport, { outingId });
      case 'updateReply':
        return run(tx.updateReply, { update: { outingId } });
      case 'groupUpdate':
        return run(tx.groupUpdate, { outingId });
      case 'clientTap':
        return run(tx.clientTap, { outingId });
      case 'pushSubscription':
        return run(tx.pushSubscription, { outingId });
      case 'guestSession':
        return run(tx.guestSession, member);
      case 'child':
        return run(tx.child, { outingId });
      case 'member':
        return run(tx.member, { outingId });
      case 'invitation':
        return run(tx.invitation, { outingId });
    }
  }
}
