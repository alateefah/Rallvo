import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CLOCK } from '../common/clock';
import { PrismaService } from '../prisma/prisma.service';
import { CheckoutService } from './checkout.service';

export const RECONCILE_INTERVAL_MS = 5 * 60_000;
/** Arbitrary key shared by every API instance; only one at a time holds it. */
export const RECONCILE_LOCK_KEY = 872_141_903;
/** The sweep can wait on several Stripe calls, so the lock-holding transaction gets a long timeout. */
const SWEEP_TIMEOUT_MS = 4 * 60_000;
/** The sweep stops this long before the transaction (and so the lock) can expire. */
export const SWEEP_DEADLINE_MARGIN_MS = 30_000;

/**
 * Runs `CheckoutService.reconcile` every 5 minutes, one instance at a time. Off unless
 * `payments.reconcileEnabled` is set (it defaults to off under test, which calls reconcile directly).
 */
@Injectable()
export class ReconcileTimer implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReconcileTimer.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly checkout: CheckoutService,
    @Inject(CLOCK) private readonly now: () => Date,
  ) {}

  onModuleInit(): void {
    if (this.config.get<boolean>('payments.reconcileEnabled') !== true) return;
    this.timer = setInterval(() => void this.tick(), RECONCILE_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** One sweep. Never throws: a failed sweep is logged and tried again at the next tick. */
  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      // A transaction-scoped advisory lock is released with the transaction, whichever pooled
      // connection ran it, so it cannot leak. The sweep's own queries use other connections.
      await this.prisma.$transaction(
        async (tx) => {
          const rows = await tx.$queryRaw<
            Array<{ locked: boolean }>
          >`SELECT pg_try_advisory_xact_lock(${RECONCILE_LOCK_KEY}::bigint) AS locked`;
          if (rows[0]?.locked !== true) return;
          // Past the transaction timeout the lock is gone but the work could still be running,
          // so the sweep stops early and the next tick continues.
          const start = this.now();
          const deadline = new Date(start.getTime() + SWEEP_TIMEOUT_MS - SWEEP_DEADLINE_MARGIN_MS);
          await this.checkout.reconcile(start, deadline);
        },
        { timeout: SWEEP_TIMEOUT_MS, maxWait: 5_000 },
      );
    } catch (error) {
      this.logger.error(`reconcile.failed ${(error as Error).name}`);
    } finally {
      this.running = false;
    }
  }
}
