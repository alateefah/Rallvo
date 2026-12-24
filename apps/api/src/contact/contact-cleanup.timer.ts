import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CONTACT_RETENTION_MONTHS } from '@rallvo/shared';
import { CLOCK } from '../common/clock';
import { PrismaService } from '../prisma/prisma.service';
import {
  CONTACT_CLEANUP_INTERVAL_MS,
  CONTACT_CLEANUP_LOCK_KEY,
  CONTACT_CLEANUP_STARTUP_DELAY_MS,
} from './contact.constants';
import { ContactService } from './contact.service';

/** A large first delete can outlast Prisma's 5 s default; the lock lives as long as the transaction. */
const SWEEP_TIMEOUT_MS = 4 * 60_000;

/**
 * Deletes old enquiries once shortly after boot, then hourly, one instance at a time. Off unless
 * `contact.cleanupEnabled` is set (it defaults to off under test). The delete is idempotent, so
 * frequent runs are harmless. Logs carry counts only.
 */
@Injectable()
export class ContactCleanupTimer implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ContactCleanupTimer.name);
  private startup: NodeJS.Timeout | null = null;
  private interval: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly contact: ContactService,
    @Inject(CLOCK) private readonly now: () => Date,
  ) {}

  onModuleInit(): void {
    if (this.config.get<boolean>('contact.cleanupEnabled') !== true) return;
    this.startup = setTimeout(() => void this.tick(), CONTACT_CLEANUP_STARTUP_DELAY_MS);
    this.startup.unref();
    this.interval = setInterval(() => void this.tick(), CONTACT_CLEANUP_INTERVAL_MS);
    this.interval.unref();
  }

  onModuleDestroy(): void {
    if (this.startup) clearTimeout(this.startup);
    if (this.interval) clearInterval(this.interval);
    this.startup = null;
    this.interval = null;
  }

  /** One sweep. Never throws: a failed sweep is logged and tried again at the next tick. */
  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      // A transaction-scoped advisory lock is released with the transaction, whichever pooled
      // connection ran it. The delete runs on the same transaction client, so the lock really
      // covers it.
      await this.prisma.$transaction(
        async (tx) => {
          const rows = await tx.$queryRaw<
            Array<{ locked: boolean }>
          >`SELECT pg_try_advisory_xact_lock(${CONTACT_CLEANUP_LOCK_KEY}::bigint) AS locked`;
          if (rows[0]?.locked !== true) return;
          const deleted = await this.contact.deleteExpired(
            this.now(),
            CONTACT_RETENTION_MONTHS,
            tx,
          );
          this.logger.log({ event: 'contact_cleanup', deleted });
        },
        { timeout: SWEEP_TIMEOUT_MS, maxWait: 5_000 },
      );
    } catch (error) {
      this.logger.error({ event: 'contact_cleanup_failed', error: (error as Error).name });
    } finally {
      this.running = false;
    }
  }
}
