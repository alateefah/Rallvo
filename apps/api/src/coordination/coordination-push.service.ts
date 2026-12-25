import { Inject, Injectable, Logger } from '@nestjs/common';
import { ORGANIZER_PARTICIPANT_ID } from '@rallvo/shared';
import { PUSH_PROVIDER, type PushProvider } from '../integrations/push/push-provider';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import type { CoordinationPushKind } from './dto/push-kind.dto';

/** Best-effort push for new questions and reminders. Sends run outside any transaction. */
@Injectable()
export class CoordinationPushService {
  private readonly logger = new Logger(CoordinationPushService.name);
  private readonly pending = new Set<Promise<void>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    @Inject(PUSH_PROVIDER) private readonly provider: PushProvider,
  ) {}

  /** Fire and forget: never throws, never awaited by the request. */
  dispatch(outingId: string, kind: CoordinationPushKind, recipients: string[]): void {
    const run: Promise<void> = this.notify(outingId, kind, recipients)
      .finally(() => this.pending.delete(run))
      // Last resort: nothing here may ever become an unhandled rejection.
      .catch(() => undefined);
    this.pending.add(run);
  }

  /** Test hook: resolves when every dispatched push has finished. */
  async idle(): Promise<void> {
    while (this.pending.size > 0) await Promise.all([...this.pending]);
  }

  async notify(outingId: string, kind: CoordinationPushKind, recipients: string[]): Promise<void> {
    const counts = { sent: 0, gone: 0, failed: 0 };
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
        const url = sub.memberId === null ? `/outings/${outingId}` : `/g/${outingId}`;
        try {
          const result = await this.provider.send(
            { endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth },
            JSON.stringify({ kind, url }),
          );
          if (result.kind === 'sent') counts.sent += 1;
          else if (result.kind === 'gone') {
            counts.gone += 1;
            await this.notifications.handleGone(sub);
          } else counts.failed += 1;
        } catch {
          counts.failed += 1;
        }
      }
    } catch {
      counts.failed += 1;
    }
    this.logger.log({ event: 'coordination.push', outingId, kind, ...counts });
  }
}
