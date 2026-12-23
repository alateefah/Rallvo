import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { Inject } from '@nestjs/common';
import { EMAIL_PROVIDER, type EmailProvider } from '../integrations/email/email-provider';
import { signInEmail } from '../integrations/email/email-templates';
import { PrismaService } from '../prisma/prisma.service';
import { EXPIRED_LINK_MESSAGE } from './auth.constants';
import { normalizeEmail } from './domain/normalize-email';
import {
  SESSION_LIFETIME_MS,
  SIGN_IN_TOKEN_LIFETIME_MS,
  shouldRefreshSession,
} from './domain/session-refresh';
import { hashToken, newToken } from './domain/tokens';
import type { OrganizerSummary } from './dto/me-response.dto';
import type { VerifyOutcome } from './dto/verify-response.dto';

@Injectable()
export class AuthService {
  // Logs carry ids and event types only: never tokens, cookies, emails or links.
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    @Inject(EMAIL_PROVIDER) private readonly email: EmailProvider,
  ) {}

  /** Emails a sign-in link. Behaves identically whether or not the account exists. */
  async requestSignIn(rawEmail: string): Promise<void> {
    let email: string;
    try {
      email = normalizeEmail(rawEmail);
    } catch {
      throw new BadRequestException('Invalid email');
    }
    const { raw, hash } = newToken();
    const row = await this.prisma.signInToken.create({
      data: {
        tokenHash: hash,
        email,
        expiresAt: new Date(Date.now() + SIGN_IN_TOKEN_LIFETIME_MS),
      },
      select: { id: true },
    });
    // In the fragment, so the token never reaches server logs or Referer headers.
    const link = `${this.config.getOrThrow<string>('webUrl')}/sign-in/verify#token=${raw}`;
    try {
      await this.email.send({ to: email, ...signInEmail(link) });
    } catch {
      // Provider errors often embed the recipient address: log and throw nothing from them.
      this.logger.error({ event: 'sign_in_email_failed', signInTokenId: row.id });
      throw new ServiceUnavailableException(
        'We could not send the sign-in email. Try again in a minute.',
      );
    }
    this.logger.log({ event: 'sign_in_link_sent', signInTokenId: row.id });
  }

  async verify(rawToken: string, name?: string): Promise<VerifyOutcome> {
    const tokenHash = hashToken(rawToken);
    const now = new Date();
    const token = await this.prisma.signInToken.findUnique({ where: { tokenHash } });
    if (!token || token.consumedAt || token.expiresAt <= now) {
      throw new BadRequestException(EXPIRED_LINK_MESSAGE);
    }

    const existing = await this.prisma.organizer.findUnique({ where: { email: token.email } });
    if (!existing && name === undefined) {
      // Only the holder of the emailed link learns the account is new; the token stays usable.
      return { body: { nameRequired: true } };
    }

    const session = newToken();
    let created = false;
    const organizer = await this.prisma.$transaction(async (tx) => {
      // Atomic single use: only one concurrent request can flip consumedAt.
      const consumed = await tx.signInToken.updateMany({
        where: { tokenHash, consumedAt: null, expiresAt: { gt: now } },
        data: { consumedAt: now },
      });
      if (consumed.count !== 1) throw new BadRequestException(EXPIRED_LINK_MESSAGE);

      let found = existing;
      if (!found) {
        // Two tabs can verify two links for one new email. A failed INSERT would abort the whole
        // transaction, so the loser does nothing on conflict, then signs in as the winner's row
        // (its own name is ignored; its token is already consumed).
        const inserted = await tx.$executeRaw`
          INSERT INTO "Organizer" ("id", "email", "name", "emailVerifiedAt")
          VALUES (${randomUUID()}, ${token.email}, ${name as string}, ${now})
          ON CONFLICT ("email") DO NOTHING`;
        created = inserted === 1;
        found = await tx.organizer.findUniqueOrThrow({ where: { email: token.email } });
      }
      if (!found.emailVerifiedAt) {
        await tx.organizer.update({ where: { id: found.id }, data: { emailVerifiedAt: now } });
      }
      await tx.session.create({
        data: {
          tokenHash: session.hash,
          organizerId: found.id,
          expiresAt: new Date(now.getTime() + SESSION_LIFETIME_MS),
          lastSeenAt: now,
        },
      });
      return found;
    });

    this.logger.log({
      event: created ? 'organizer_created' : 'sign_in',
      organizerId: organizer.id,
    });
    return {
      body: { organizer: { id: organizer.id, name: organizer.name, email: organizer.email } },
      sessionToken: session.raw,
    };
  }

  /** The organizer for a raw session cookie value, or null. Slides the expiry at most hourly. */
  async authenticate(
    rawSession: string,
  ): Promise<{ organizer: OrganizerSummary; refreshed: boolean } | null> {
    const tokenHash = hashToken(rawSession);
    const now = new Date();
    const session = await this.prisma.session.findUnique({
      where: { tokenHash },
      include: { organizer: true },
    });
    if (!session || session.expiresAt <= now) return null;
    const refreshed = shouldRefreshSession(session.lastSeenAt, now);
    if (refreshed) {
      await this.prisma.session.update({
        where: { id: session.id },
        data: { lastSeenAt: now, expiresAt: new Date(now.getTime() + SESSION_LIFETIME_MS) },
      });
    }
    const { id, name, email } = session.organizer;
    return { organizer: { id, name, email }, refreshed };
  }

  async signOut(rawSession: string): Promise<void> {
    const { count } = await this.prisma.session.deleteMany({
      where: { tokenHash: hashToken(rawSession) },
    });
    if (count > 0) this.logger.log({ event: 'sign_out' });
  }
}
