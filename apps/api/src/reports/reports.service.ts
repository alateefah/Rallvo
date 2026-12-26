import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@rallvo/database';
import type { OutingReport } from '@rallvo/shared';
import { CLOCK } from '../common/clock';
import { reportState } from '../closure/domain/report-state';
import { PurgeService } from '../closure/purge.service';
import { GroupService } from '../group/group.service';
import { OutingsService } from '../outings/outings.service';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateFeedbackDto } from './dto/create-feedback.dto';
import type { ReportSnapshot } from './dto/report-snapshot.dto';
import { buildReport } from './domain/build-report';
import { localDate } from './domain/local-date';
import { renderReportPdf } from './pdf/render-report-pdf';
import { REPORT_TX_TIMEOUT_MS } from './reports.constants';

@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly group: GroupService,
    private readonly outings: OutingsService,
    private readonly purge: PurgeService,
    @Inject(CLOCK) private readonly now: () => Date,
  ) {}

  async getReport(organizerId: string, outingId: string): Promise<OutingReport> {
    await this.outings.getOwned(organizerId, outingId);
    const report = await this.readReport(outingId);
    this.logger.log({ event: 'report.viewed', outingId });
    return report;
  }

  async getPdf(organizerId: string, outingId: string): Promise<Buffer> {
    await this.outings.getOwned(organizerId, outingId);
    const report = await this.readReport(outingId);
    const pdf = await renderReportPdf(report);
    this.logger.log({ event: 'report.downloaded', outingId });
    return pdf;
  }

  /**
   * Deletes the report now by running cleanup at once. 404 before the outing closes; idempotent
   * after. An 'incomplete' purge has already saved the early-delete flag, so the report is
   * unreachable and the sweep retries; the organizer still gets 204.
   */
  async deleteNow(organizerId: string, outingId: string): Promise<void> {
    await this.outings.getOwned(organizerId, outingId);
    const result = await this.purge.purgeOuting(outingId, this.now(), { early: true });
    if (result === 'not_due') throw new NotFoundException();
    if (result === 'incomplete') {
      this.logger.error({ event: 'report.delete_incomplete', outingId });
    }
    this.logger.log({ event: 'report.deleted', outingId });
  }

  /** One answer per outing; a second replaces the first. Only while the report is available. */
  async submitFeedback(
    organizerId: string,
    outingId: string,
    dto: CreateFeedbackDto,
  ): Promise<void> {
    await this.outings.getOwned(organizerId, outingId);
    const comment = dto.comment?.trim() || null;
    await this.prisma.$transaction(
      async (tx) => {
        const outing = await this.availableOuting(tx, outingId);
        const data = {
          rating: dto.rating,
          comment,
          // The 30-day clear counts from here; a replaced or emptied comment resets it.
          commentWrittenAt: comment ? this.now() : null,
          outingEndedOn: localDate(outing.closedAt, outing.timeZone),
        };
        await tx.organizerFeedback.upsert({
          where: { organizerId_outingRef: { organizerId, outingRef: outingId } },
          create: { organizerId, outingRef: outingId, ...data },
          update: data,
        });
      },
      { timeout: REPORT_TX_TIMEOUT_MS },
    );
    this.logger.log({ event: 'feedback.submitted', rating: dto.rating });
  }

  /**
   * Reads the report inside one transaction that holds the outing lock in share mode. Cleanup
   * takes the lock for update, so a read and a purge never interleave: the caller gets the whole
   * report or a 404.
   */
  private readReport(outingId: string): Promise<OutingReport> {
    return this.prisma.$transaction(
      async (tx) => {
        const outing = await this.availableOuting(tx, outingId);
        const snapshot = await this.loadSnapshot(tx, outingId, outing);
        return buildReport(snapshot, outing.timeZone);
      },
      { timeout: REPORT_TX_TIMEOUT_MS },
    );
  }

  /** Locks the outing (share) and returns it only while its report is available; else 404. */
  private async availableOuting(tx: Prisma.TransactionClient, outingId: string) {
    await this.group.shareLockOuting(tx, outingId);
    const outing = await tx.outing.findUnique({
      where: { id: outingId },
      include: { entitlement: { select: { id: true } }, organizer: { select: { name: true } } },
    });
    // The clock is read after the lock, so the window check is not stale.
    const state = outing
      ? reportState({ ...outing, hasEntitlement: outing.entitlement !== null }, this.now())
      : 'none';
    if (!outing || !outing.closedAt || state !== 'available') throw new NotFoundException();
    return { ...outing, closedAt: outing.closedAt };
  }

  private async loadSnapshot(
    tx: Prisma.TransactionClient,
    outingId: string,
    outing: Awaited<ReturnType<ReportsService['availableOuting']>>,
  ): Promise<ReportSnapshot> {
    const [members, children, reports, questions, alerts, updates] = await Promise.all([
      tx.member.findMany({
        where: { outingId, status: { in: ['approved', 'left', 'removed'] } },
        orderBy: [{ requestedAt: 'asc' }, { id: 'asc' }],
      }),
      tx.child.findMany({ where: { outingId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }),
      tx.childReport.findMany({ where: { outingId } }),
      tx.whereaboutsQuestion.findMany({
        where: { outingId },
        include: { replies: true, reminders: true },
      }),
      tx.urgentAlert.findMany({ where: { outingId }, include: { responses: true } }),
      tx.groupUpdate.findMany({ where: { outingId }, include: { replies: true } }),
    ]);
    // Members with a pending or declined request are not participants, but a reply or report can
    // only come from one who was approved, so every author is in `members`.
    return {
      outing: {
        name: outing.name,
        timeZone: outing.timeZone,
        startsAt: outing.startsAt,
        endsAt: outing.endsAt,
        endedAt: outing.endedAt,
        closedAt: outing.closedAt,
      },
      organizerName: outing.organizer.name,
      members,
      children,
      reports,
      questions,
      alerts,
      updates,
    };
  }
}
