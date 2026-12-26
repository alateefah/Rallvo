import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@rallvo/database';
import { REPORT_WINDOW_HOURS } from '@rallvo/shared';
import { CLOCK } from '../common/clock';
import { setupState } from '../group/domain/setup-state';
import { GroupService } from '../group/group.service';
import { computeOutingStatus } from '../outings/domain/compute-outing-status';
import type { OutingResponse } from '../outings/dto/outing-response.dto';
import { outingNotActive } from '../outings/outing-exceptions';
import { OutingsService } from '../outings/outings.service';
import type { SendEmail } from '../integrations/email/dto/send-email.dto';
import { EMAIL_PROVIDER, type EmailProvider } from '../integrations/email/email-provider';
import { PrismaService } from '../prisma/prisma.service';
import { reportReadyEmail } from './closure-email';
import { CLOSURE_TX_TIMEOUT_MS, REPORT_EMAIL_TIMEOUT_MS } from './closure.constants';
import { closureTime } from './domain/close-outing';

@Injectable()
export class ClosureService {
  private readonly logger = new Logger(ClosureService.name);
  private readonly pending = new Set<Promise<void>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly group: GroupService,
    private readonly outings: OutingsService,
    private readonly config: ConfigService,
    @Inject(EMAIL_PROVIDER) private readonly email: EmailProvider,
    @Inject(CLOCK) private readonly now: () => Date,
  ) {}

  /**
   * The organizer's manual end. Under the outing lock: a completed outing replays as 200; an
   * outing that is not running (not paid, pass suspended or revoked, not started, past its end)
   * is 409 outing_not_active; otherwise it is completed and closed in the same transaction.
   */
  async endNow(organizerId: string, outingId: string): Promise<OutingResponse> {
    const closed = await this.prisma.$transaction(
      async (tx) => {
        const owned = await tx.outing.findFirst({
          where: { id: outingId, organizerId, status: { not: 'canceled' } },
          select: { id: true },
        });
        if (!owned) throw new NotFoundException();
        await this.group.lockOuting(tx, outingId);
        // Re-read under the lock, and only then read the clock.
        const outing = await tx.outing.findUnique({
          where: { id: outingId },
          include: { entitlement: true },
        });
        if (!outing || outing.status === 'canceled') throw new NotFoundException();
        if (outing.status === 'completed') return false;
        const now = this.now();
        const state = setupState(
          {
            outingStatus: outing.status,
            closedAt: outing.closedAt,
            endsAt: outing.endsAt,
            entitlement: outing.entitlement,
          },
          now,
        );
        if (computeOutingStatus(outing, now) !== 'active' || !state.open) throw outingNotActive();
        await tx.outing.update({
          where: { id: outingId },
          data: { status: 'completed', endedAt: now },
        });
        return this.closeOuting(tx, outingId, now);
      },
      { timeout: CLOSURE_TX_TIMEOUT_MS },
    );
    // Not awaited: a stalled email provider must never hold up the organizer's response.
    if (closed) this.track(this.afterClose(outingId));
    return this.outings.get(organizerId, outingId);
  }

  /**
   * Closes the outing: spec closure steps 1 to 5. Takes the outing lock itself (taking it again
   * inside a caller that already holds it is harmless), then re-reads the outing under it, so two
   * callers racing close it once: the first returns true, the next finds `closedAt` set and returns
   * false without changing anything. Returns false too when the outing has not ended yet.
   * `now` only gates the time-based end; `closedAt` is `endedAt ?? endsAt`, never `now`.
   */
  async closeOuting(tx: Prisma.TransactionClient, outingId: string, now: Date): Promise<boolean> {
    await this.group.lockOuting(tx, outingId);
    const outing = await tx.outing.findUnique({ where: { id: outingId } });
    if (!outing || outing.status === 'canceled' || outing.closedAt) return false;
    if (!outing.endedAt && now.getTime() < outing.endsAt.getTime()) return false;
    const at = closureTime(outing);

    await tx.outing.update({ where: { id: outingId }, data: { closedAt: at } });
    await tx.invitation.updateMany({
      where: { outingId, revokedAt: null },
      data: { revokedAt: at },
    });
    // An ended session resolves as expired: the guest API then answers closedReason 'ended'.
    await tx.guestSession.updateMany({
      where: { member: { outingId }, expiresAt: { gt: at } },
      data: { expiresAt: at },
    });
    await tx.member.updateMany({
      where: { outingId, status: 'pending' },
      data: { status: 'declined', decidedAt: at },
    });
    // Closed by Rallvo at the end: unresolved, closedByMemberId null, closedByOrganizer false.
    const closing = {
      status: 'unresolved' as const,
      closedAt: at,
      closedByMemberId: null,
      closedByOrganizer: false,
    };
    await tx.urgentAlert.updateMany({ where: { outingId, status: 'open' }, data: closing });
    await tx.whereaboutsQuestion.updateMany({ where: { outingId, status: 'open' }, data: closing });
    this.logger.log({ event: 'outing.closed', outingId });
    return true;
  }

  /**
   * A full closure in its own transaction (with the closure timeout), then the report email for
   * the call that closed it. Used by the sweep; a failure here leaves that outing for the next tick.
   */
  async closeInOwnTransaction(outingId: string, now: Date): Promise<boolean> {
    const closed = await this.prisma.$transaction((tx) => this.closeOuting(tx, outingId, now), {
      timeout: CLOSURE_TX_TIMEOUT_MS,
    });
    // Not awaited: a stalled email must never hold up the sweep's next steps.
    if (closed) this.track(this.afterClose(outingId));
    return closed;
  }

  private track(work: Promise<void>): void {
    const run: Promise<void> = work.finally(() => this.pending.delete(run)).catch(() => undefined);
    this.pending.add(run);
  }

  /** Test hook: resolves when every report email started in the background has finished. */
  async idle(): Promise<void> {
    while (this.pending.size > 0) await Promise.all([...this.pending]);
  }

  /**
   * Runs after the closing transaction commits, only for the call that closed it. Sends the
   * "report ready" email to the organizer, and only while the report window is still open (a late
   * sweep after a deploy must not email for an outing that ended long ago). Best effort: never
   * throws, never retried. Logs carry the outing id only.
   */
  async afterClose(outingId: string): Promise<void> {
    try {
      const outing = await this.prisma.outing.findUnique({
        where: { id: outingId },
        select: {
          closedAt: true,
          purgedAt: true,
          reportDeletedEarly: true,
          organizer: { select: { email: true } },
        },
      });
      if (!outing?.closedAt) return;
      // Deleted (early or by the sweep) while this email was waiting: say nothing.
      if (outing.purgedAt || outing.reportDeletedEarly) return;
      const windowEnd = outing.closedAt.getTime() + REPORT_WINDOW_HOURS * 60 * 60 * 1000;
      if (this.now().getTime() >= windowEnd) return;
      const link = `${this.config.getOrThrow<string>('webUrl')}/outings`;
      await this.sendWithTimeout({ to: outing.organizer.email, ...reportReadyEmail(link) });
      this.logger.log({ event: 'outing.report_email_sent', outingId });
    } catch (error) {
      this.logger.error({
        event: 'outing.report_email_failed',
        outingId,
        error: (error as Error).name,
      });
    }
  }

  /** A hung provider must not leave work pending forever. */
  private async sendWithTimeout(msg: SendEmail): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('EmailTimeout')), REPORT_EMAIL_TIMEOUT_MS);
      timer.unref();
    });
    try {
      await Promise.race([this.email.send(msg), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }
}
