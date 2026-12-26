import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ORGANIZER_PARTICIPANT_ID } from '@rallvo/shared';
import { CLOCK } from '../common/clock';
import { CoordinationPushService } from '../coordination/coordination-push.service';
import { runLimited } from '../coordination/domain/run-limited';
import { GroupService } from '../group/group.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  CLOSURE_SWEEP_INTERVAL_MS,
  CLOSURE_SWEEP_STARTUP_DELAY_MS,
  CLOSURE_TX_TIMEOUT_MS,
  PURGE_RUNNER,
  WARNING_PUSH_CONCURRENCY,
} from './closure.constants';
import { ClosureService } from './closure.service';
import {
  dueForClosure,
  dueForPurge,
  dueForWarning,
  feedbackCommentCutoff,
  isWarningDue,
} from './domain/select-due';
import type { PurgeRunner } from './dto/purge-runner.dto';

/**
 * The closure sweep, every minute: the 15-minute warning, closing outings that have ended,
 * cleanup, and clearing old feedback comments. Candidates come from plain queries; each outing is
 * handled in its own transaction under the outing lock with a re-check, so API instances racing
 * (or a manual end) act once and one failing outing never stops the others. Off unless
 * `closure.enabled`. Never throws. Logs carry ids and counts only.
 */
@Injectable()
export class OutingClosureTimer implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutingClosureTimer.name);
  private startup: NodeJS.Timeout | null = null;
  private interval: NodeJS.Timeout | null = null;
  private running = false;
  private readonly pending = new Set<Promise<void>>();

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly group: GroupService,
    private readonly closure: ClosureService,
    private readonly push: CoordinationPushService,
    @Inject(PURGE_RUNNER) private readonly purge: PurgeRunner,
    @Inject(CLOCK) private readonly now: () => Date,
  ) {}

  onModuleInit(): void {
    if (this.config.get<boolean>('closure.enabled') !== true) {
      this.logger.warn(
        'OUTING_CLOSURE_ENABLED is off: ended outings will not close or be purged automatically.',
      );
      return;
    }
    this.startup = setTimeout(() => void this.tick(), CLOSURE_SWEEP_STARTUP_DELAY_MS);
    this.startup.unref();
    this.interval = setInterval(() => void this.tick(), CLOSURE_SWEEP_INTERVAL_MS);
    this.interval.unref();
  }

  onModuleDestroy(): void {
    if (this.startup) clearTimeout(this.startup);
    if (this.interval) clearInterval(this.interval);
    this.startup = null;
    this.interval = null;
  }

  /** One sweep. Never throws: each step is isolated and a failure is logged for the next tick. */
  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.step('close', () => this.closeDue());
      await this.step('purge', () => this.purgeDue());
      await this.step('feedback', () => this.clearOldFeedbackComments());
      // Last, and in the background: slow pushes never hold up closing or cleanup.
      await this.step('warn', () => this.warnDue());
    } finally {
      this.running = false;
    }
  }

  /** Test hook: resolves when every warning push started by the sweep has finished. */
  async idle(): Promise<void> {
    while (this.pending.size > 0) await Promise.all([...this.pending]);
  }

  private async step(name: string, run: () => Promise<void>): Promise<void> {
    try {
      await run();
    } catch (error) {
      this.logger.error({
        event: 'closure_sweep_failed',
        step: name,
        error: (error as Error).name,
      });
    }
  }

  private async warnDue(): Promise<void> {
    const q = dueForWarning(this.now());
    const rows = await this.prisma.outing.findMany({ ...q, select: { id: true } });
    if (rows.length === 0) return;
    const run: Promise<void> = runLimited(rows, WARNING_PUSH_CONCURRENCY, ({ id }) =>
      this.warnOne(id),
    )
      .catch(() => undefined)
      .finally(() => this.pending.delete(run));
    this.pending.add(run);
  }

  /** Claim first (never sent twice), then send; never throws. */
  private async warnOne(id: string): Promise<void> {
    try {
      if (await this.claimWarning(id)) await this.sendWarning(id);
    } catch (error) {
      this.logger.error({
        event: 'closing_warning_failed',
        outingId: id,
        error: (error as Error).name,
      });
    }
  }

  /** Claims the one warning under the lock; true only for the call that set `closingWarnedAt`. */
  private async claimWarning(outingId: string): Promise<boolean> {
    return this.prisma.$transaction(
      async (tx) => {
        await this.group.lockOuting(tx, outingId);
        const now = this.now();
        const outing = await tx.outing.findUnique({
          where: { id: outingId },
          include: { entitlement: true },
        });
        if (!outing || !isWarningDue(outing, now)) return false;
        const claimed = await tx.outing.updateMany({
          where: { id: outingId, closingWarnedAt: null },
          data: { closingWarnedAt: now },
        });
        return claimed.count === 1;
      },
      { timeout: CLOSURE_TX_TIMEOUT_MS },
    );
  }

  /** Same recipients as a question push: ready approved members, plus the organizer if ready. */
  private async sendWarning(outingId: string): Promise<void> {
    const outing = await this.prisma.outing.findUnique({
      where: { id: outingId },
      select: {
        organizerNotifyStatus: true,
        members: {
          where: { status: 'approved', notifyStatus: 'ready' },
          select: { id: true },
        },
      },
    });
    if (!outing) return;
    const recipients = [
      ...(outing.organizerNotifyStatus === 'ready' ? [ORGANIZER_PARTICIPANT_ID] : []),
      ...outing.members.map((m) => m.id),
    ];
    if (recipients.length === 0) return;
    await this.push.notify(outingId, 'closing', recipients);
  }

  private async closeDue(): Promise<void> {
    const rows = await this.prisma.outing.findMany({
      ...dueForClosure(this.now()),
      select: { id: true },
    });
    let closed = 0;
    for (const { id } of rows) {
      try {
        if (await this.closure.closeInOwnTransaction(id, this.now())) closed += 1;
        await this.clearSweepFailure(id);
      } catch (error) {
        this.logger.error({ event: 'closure_failed', outingId: id, error: (error as Error).name });
        await this.markSweepFailed(id);
      }
    }
    if (closed > 0) this.logger.log({ event: 'closure_sweep', closed });
  }

  private async purgeDue(): Promise<void> {
    const rows = await this.prisma.outing.findMany({
      ...dueForPurge(this.now()),
      select: { id: true },
    });
    for (const { id } of rows) {
      try {
        const outcome = await this.purge.purgeOuting(id, this.now(), { early: false });
        if (outcome === 'incomplete') await this.markSweepFailed(id);
        else await this.clearSweepFailure(id);
      } catch (error) {
        this.logger.error({ event: 'purge_failed', outingId: id, error: (error as Error).name });
        await this.markSweepFailed(id);
      }
    }
  }

  /**
   * Back-off: a failed close or purge (or an incomplete purge) is stamped outside the failed
   * transaction so the due queries put it behind healthy outings. Never throws.
   */
  private async markSweepFailed(id: string): Promise<void> {
    try {
      await this.prisma.outing.updateMany({ where: { id }, data: { sweepFailedAt: this.now() } });
    } catch {
      // The failure is already logged; the outing keeps its place and retries next tick.
    }
  }

  private async clearSweepFailure(id: string): Promise<void> {
    try {
      await this.prisma.outing.updateMany({
        where: { id, sweepFailedAt: { not: null } },
        data: { sweepFailedAt: null },
      });
    } catch {
      // A stale stamp only delays this outing's turn; never fail the sweep over it.
    }
  }

  private async clearOldFeedbackComments(): Promise<void> {
    const cleared = await this.prisma.organizerFeedback.updateMany({
      where: {
        comment: { not: null },
        commentWrittenAt: { lt: feedbackCommentCutoff(this.now()) },
      },
      data: { comment: null, commentWrittenAt: null },
    });
    if (cleared.count > 0)
      this.logger.log({ event: 'feedback_comments_cleared', count: cleared.count });
  }
}
