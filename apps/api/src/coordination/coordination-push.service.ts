import { Inject, Injectable, Logger } from '@nestjs/common';
import type { PushSubscription } from '@rallvo/database';
import { ORGANIZER_PARTICIPANT_ID } from '@rallvo/shared';
import { CLOCK } from '../common/clock';
import { PUSH_PROVIDER, type PushProvider } from '../integrations/push/push-provider';
import { NotificationsService } from '../notifications/notifications.service';
import { isOutingOpen } from '../closure/domain/close-outing';
import { PrismaService } from '../prisma/prisma.service';
import { runLimited } from './domain/run-limited';
import type { AlertPush } from './dto/alert-push-kind.dto';
import type { CoordinationPushKind, NotifyKind, PushCounts } from './dto/push-kind.dto';

/** Most alert sends in flight at once. */
const ALERT_PUSH_CONCURRENCY = 10;

const urlFor = (outingId: string, memberId: string | null) =>
  memberId === null ? `/outings/${outingId}` : `/g/${outingId}`;

/** Best-effort push for questions, reminders and alerts. Sends run outside any transaction. */
@Injectable()
export class CoordinationPushService {
  private readonly logger = new Logger(CoordinationPushService.name);
  private readonly pending = new Set<Promise<void>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    @Inject(PUSH_PROVIDER) private readonly provider: PushProvider,
    @Inject(CLOCK) private readonly now: () => Date,
  ) {}

  /** Fire and forget: never throws, never awaited by the request. */
  dispatch(outingId: string, kind: CoordinationPushKind, recipients: string[]): void {
    this.track(this.notify(outingId, kind, recipients));
  }

  /** Fire and forget, for an alert raise (with its delivery rows) or an alert close. */
  dispatchAlert(outingId: string, push: AlertPush, recipients: string[]): void {
    this.track(
      push.kind === 'alert'
        ? this.notifyAlert(outingId, push)
        : this.notify(outingId, 'alert_closed', recipients, push.alertId),
    );
  }

  private track(work: Promise<void>): void {
    const run: Promise<void> = work
      .finally(() => this.pending.delete(run))
      // Last resort: nothing here may ever become an unhandled rejection.
      .catch(() => undefined);
    this.pending.add(run);
  }

  /** Test hook: resolves when every dispatched push has finished. */
  async idle(): Promise<void> {
    while (this.pending.size > 0) await Promise.all([...this.pending]);
  }

  async notify(
    outingId: string,
    kind: NotifyKind,
    recipients: string[],
    alertId?: string,
  ): Promise<void> {
    const counts: PushCounts = { sent: 0, gone: 0, failed: 0, skipped: 0 };
    try {
      const organizer = recipients.includes(ORGANIZER_PARTICIPANT_ID);
      const memberIds = recipients.filter((id) => id !== ORGANIZER_PARTICIPANT_ID);
      const subs = await this.prisma.pushSubscription.findMany({
        where: {
          outingId,
          OR: [...(organizer ? [{ memberId: null }] : []), { memberId: { in: memberIds } }],
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      for (const sub of subs) {
        try {
          if (!(await this.isOpen(outingId)) || !(await this.isCurrent(outingId, sub.memberId))) {
            counts.skipped += 1;
            continue;
          }
          const body =
            alertId === undefined
              ? { kind, url: urlFor(outingId, sub.memberId) }
              : { kind, url: urlFor(outingId, sub.memberId), alertId };
          await this.sendTo(sub, body, counts);
        } catch {
          counts.failed += 1;
        }
      }
    } catch {
      counts.failed += 1;
    }
    this.log(outingId, kind, counts);
  }

  /** One send per delivery row written in the raise transaction; tokens only travel in memory. */
  private async notifyAlert(outingId: string, push: AlertPush): Promise<void> {
    const counts: PushCounts = { sent: 0, gone: 0, failed: 0, skipped: 0 };
    try {
      const tokens = new Map((push.deliveries ?? []).map((d) => [d.id, d.token]));
      const rows = await this.prisma.alertDelivery.findMany({
        where: { id: { in: [...tokens.keys()] } },
        include: { subscription: true },
        orderBy: { id: 'asc' },
      });
      await runLimited(rows, ALERT_PUSH_CONCURRENCY, async (row) => {
        try {
          const sub = row.subscription;
          if (!sub) {
            await this.settle(row.id, 'failed');
            counts.failed += 1;
          } else if (
            !(await this.isOpen(outingId)) ||
            !(await this.isCurrent(outingId, row.memberId)) ||
            !(await this.isAlertOpen(push.alertId))
          ) {
            await this.settle(row.id, 'failed');
            counts.skipped += 1;
          } else {
            const outcome = await this.sendTo(
              sub,
              {
                kind: 'alert',
                url: urlFor(outingId, row.memberId),
                alertId: push.alertId,
                receipt: tokens.get(row.id),
              },
              counts,
            );
            await this.settle(row.id, outcome === 'sent' ? 'sent' : 'failed');
          }
        } catch {
          counts.failed += 1;
          await this.settle(row.id, 'failed').catch(() => undefined);
        }
      });
    } catch {
      counts.failed += 1;
    }
    this.log(outingId, 'alert', counts);
  }

  private async settle(id: string, state: 'sent' | 'failed'): Promise<void> {
    await this.prisma.alertDelivery.updateMany({
      where: { id, state: 'pending' },
      data: state === 'sent' ? { state, sentAt: this.now() } : { state },
    });
  }

  /** Sends one payload, counting the outcome; `gone` also drops the subscription. */
  private async sendTo(
    sub: PushSubscription,
    payload: object,
    counts: PushCounts,
  ): Promise<'sent' | 'gone' | 'failed'> {
    const result = await this.provider.send(
      { endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth },
      JSON.stringify(payload),
    );
    if (result.kind === 'sent') {
      counts.sent += 1;
      return 'sent';
    }
    if (result.kind === 'gone') {
      counts.gone += 1;
      await this.notifications.handleGone(sub);
      return 'gone';
    }
    counts.failed += 1;
    return 'failed';
  }

  /** Re-read right before each send: nothing is sent once the outing has closed or ended. */
  private async isOpen(outingId: string): Promise<boolean> {
    const outing = await this.prisma.outing.findUnique({
      where: { id: outingId },
      select: { status: true, closedAt: true, endsAt: true },
    });
    return outing !== null && isOutingOpen(outing, this.now());
  }

  /** Re-read just before sending: the organizer is always current; a member must still be approved. */
  private async isCurrent(outingId: string, memberId: string | null): Promise<boolean> {
    if (memberId === null) return true;
    const member = await this.prisma.member.findFirst({
      where: { id: memberId, outingId, status: 'approved' },
      select: { id: true },
    });
    return member !== null;
  }

  /** Re-read before each raise send: a closed alert must not be followed by a late raise push. */
  private async isAlertOpen(alertId: string): Promise<boolean> {
    const alert = await this.prisma.urgentAlert.findFirst({
      where: { id: alertId, closedAt: null },
      select: { id: true },
    });
    return alert !== null;
  }

  private log(outingId: string, kind: NotifyKind | 'alert', counts: PushCounts): void {
    const event = kind === 'alert' || kind === 'alert_closed' ? 'alert.push' : 'coordination.push';
    this.logger.log({ event, outingId, kind, ...counts });
  }
}
