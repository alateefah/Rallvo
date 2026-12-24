import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@rallvo/database';
import { CONTACT_RETENTION_MONTHS } from '@rallvo/shared';
import { EMAIL_PROVIDER, type EmailProvider } from '../integrations/email/email-provider';
import { PrismaService } from '../prisma/prisma.service';
import { reportContactNotifyFailed } from './contact-alerts';
import { contactNotificationEmail } from './contact-emails';
import { CONTACT_NOTIFY_TIMEOUT_MS } from './contact.constants';
import { isReplyToUsable } from './domain/is-reply-to-usable';
import { retentionCutoff } from './domain/retention-cutoff';
import type { CreateContactRequestDto } from './dto/create-contact-request.dto';

@Injectable()
export class ContactService {
  // Logs carry ids and event names only: never name, email, organisation or message.
  private readonly logger = new Logger(ContactService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    @Inject(EMAIL_PROVIDER) private readonly email: EmailProvider,
  ) {}

  /** Stores the enquiry and tries to notify the team. A notification problem never throws. */
  async submit(dto: CreateContactRequestDto): Promise<void> {
    const row = await this.prisma.contactRequest.create({
      data: {
        name: dto.name,
        email: dto.email,
        organisation: dto.organisation,
        message: dto.message ?? null,
      },
    });
    const contactRequestId = row.id;
    this.logger.log({ event: 'contact_request_received', contactRequestId });

    const notifyTo = this.config.get<string | undefined>('contactNotifyTo');
    if (!notifyTo) {
      this.notifyFailed(contactRequestId);
      return;
    }

    // Handlers are attached to the send itself, so a late result is still recorded after the
    // request has answered. They never rethrow.
    const outcome = (async () => {
      try {
        await this.email.send({
          to: notifyTo,
          // Only a plain address goes in the header; any other stays in the body.
          ...(isReplyToUsable(dto.email) && { replyTo: dto.email }),
          ...contactNotificationEmail(row),
        });
      } catch {
        this.notifyFailed(contactRequestId);
        return;
      }
      try {
        await this.prisma.contactRequest.update({
          where: { id: contactRequestId },
          data: { notifiedAt: new Date() },
        });
      } catch {
        this.logger.error({ event: 'contact_notified_mark_failed', contactRequestId });
      }
    })();

    let timer: NodeJS.Timeout | undefined;
    const timedOut = new Promise<'slow'>((resolve) => {
      timer = setTimeout(() => resolve('slow'), CONTACT_NOTIFY_TIMEOUT_MS);
    });
    try {
      if ((await Promise.race([outcome, timedOut])) === 'slow') {
        this.logger.warn({ event: 'contact_notify_slow', contactRequestId });
      }
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Deletes enquiries strictly older than the retention period (a row exactly at the cutoff is
   * kept). Returns the count; 0 without a query while retention is not set. Pass `db` to run the
   * delete on a transaction client (the cleanup sweep does, so it shares the lock's connection).
   */
  async deleteExpired(
    now: Date,
    months: number = CONTACT_RETENTION_MONTHS,
    db: Pick<Prisma.TransactionClient, 'contactRequest'> = this.prisma,
  ): Promise<number> {
    const cutoff = retentionCutoff(now, months);
    if (!cutoff) {
      this.logger.warn({ event: 'contact_cleanup_skipped', reason: 'retention_not_set' });
      return 0;
    }
    const { count } = await db.contactRequest.deleteMany({
      where: { createdAt: { lt: cutoff } },
    });
    return count;
  }

  private notifyFailed(contactRequestId: string): void {
    this.logger.error({ event: 'contact_notify_failed', contactRequestId });
    reportContactNotifyFailed(contactRequestId);
  }
}
