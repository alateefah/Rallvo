import { Inject, Injectable, Logger } from '@nestjs/common';
import { CLOCK } from '../common/clock';
import { PrismaService } from '../prisma/prisma.service';
import { hashReceiptToken, isReceiptToken } from './domain/receipt-token';
import { ReceiptLimiter } from './receipt-limiter';

@Injectable()
export class PushReceiptsService {
  private readonly logger = new Logger(PushReceiptsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly limiter: ReceiptLimiter,
    @Inject(CLOCK) private readonly now: () => Date,
  ) {}

  /** Marks a delivery as shown on the device, once. Never throws and never reveals why. */
  async record(body: unknown): Promise<void> {
    const token =
      typeof body === 'object' && body !== null ? (body as { token?: unknown }).token : null;
    if (!isReceiptToken(token)) return;
    const at = this.now();
    if (!this.limiter.tryConsume(at)) return;
    try {
      const row = await this.prisma.alertDelivery.findUnique({
        where: { receiptHash: hashReceiptToken(token) },
        select: { id: true, alert: { select: { outingId: true } } },
      });
      if (!row) return;
      // Once the outing has closed nothing is written (closedAt is checked in the same statement).
      const { count } = await this.prisma.alertDelivery.updateMany({
        where: { id: row.id, deviceAt: null, alert: { outing: { closedAt: null } } },
        data: { deviceAt: at },
      });
      if (count > 0) this.logger.log({ event: 'alert.receipt', outingId: row.alert.outingId });
    } catch {
      // A receipt is best effort: the caller always gets 204. Never log the token.
      this.logger.error({ event: 'alert.receipt_error' });
    }
  }
}
