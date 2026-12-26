import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Prisma, PushSubscription } from '@rallvo/database';
import type { NotificationsSelf, NotifyStatusValue } from '@rallvo/shared';
import { CLOCK } from '../common/clock';
import { isOutingOpen } from '../closure/domain/close-outing';
import { toNotificationsSelf } from '../group/domain/to-notifications-self';
import { setupState } from '../group/domain/setup-state';
import { groupClosed, guestNotFound, notAMember } from '../group/group-exceptions';
import { GroupService } from '../group/group.service';
import { GuestSessionsService } from '../group/guest-sessions.service';
import { PUSH_PROVIDER, type PushProvider } from '../integrations/push/push-provider';
import { PrismaService } from '../prisma/prisma.service';
import type { NotifyOwner } from './dto/notify-owner.dto';
import type { PushAttempt, PushOutcome } from './dto/push-outcome.dto';
import type { SaveSubscriptionDto } from './dto/save-subscription.dto';
import { validateSubscription } from './domain/endpoint';
import {
  invalidSubscription,
  noSubscription,
  pushFailed,
  subscriptionGone,
  testNotSent,
  tooManyTests,
} from './notifications-exceptions';
import { TestLimiter } from './test-limiter';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly group: GroupService,
    private readonly sessions: GuestSessionsService,
    private readonly limiter: TestLimiter,
    @Inject(PUSH_PROVIDER) private readonly provider: PushProvider,
    @Inject(CLOCK) private readonly now: () => Date,
  ) {}

  /** 404 unless this organizer owns the outing and it is not canceled. */
  async assertOrganizerOwns(organizerId: string, outingId: string): Promise<void> {
    const owned = await this.prisma.outing.findFirst({
      where: { id: outingId, organizerId, status: { not: 'canceled' } },
      select: { id: true },
    });
    if (!owned) throw new NotFoundException();
  }

  /** The device's member for this outing (404 not_a_member when the cookie does not resolve). */
  async guestOwner(outingId: string, raw: string | null): Promise<NotifyOwner> {
    const resolved = raw === null ? null : await this.sessions.resolve(raw, outingId, this.now());
    // An expired session is no access (as in 2a), even if the organizer later moved the end.
    if (!resolved || resolved.expired) throw guestNotFound();
    return { kind: 'member', outingId, memberId: resolved.member.id };
  }

  async save(owner: NotifyOwner, dto: SaveSubscriptionDto): Promise<void> {
    const target = validateSubscription({
      endpoint: dto.endpoint,
      p256dh: dto.keys?.p256dh,
      auth: dto.keys?.auth,
    });
    if (!target) throw invalidSubscription();
    await this.locked(owner, async (tx) => {
      const existing = await this.findSubscription(tx, owner);
      if (existing && existing.endpoint === target.endpoint) {
        await tx.pushSubscription.update({
          where: { id: existing.id },
          data: { p256dh: target.p256dh, auth: target.auth },
        });
      } else {
        if (existing) {
          await tx.pushSubscription.update({
            where: { id: existing.id },
            data: { ...target, testSentAt: null, createdAt: this.now() },
          });
        } else {
          await tx.pushSubscription.create({
            data: { outingId: owner.outingId, memberId: this.memberId(owner), ...target },
          });
        }
        await this.setStatus(tx, owner, 'not_confirmed', null);
      }
      this.log('push.subscribed', owner);
    });
  }

  async test(owner: NotifyOwner): Promise<void> {
    const sub = await this.locked(owner, async (tx, now) => {
      const found = await this.findSubscription(tx, owner);
      if (!found) throw noSubscription();
      if (!this.limiter.tryConsume(this.limiterKey(owner), now)) throw tooManyTests();
      return found;
    });

    // The push is a network call: it runs with no transaction open and no lock held.
    const url = owner.kind === 'organizer' ? `/outings/${owner.outingId}` : `/g/${owner.outingId}`;
    // Right before the send: an outing that closed since the check above gets nothing.
    const outing = await this.prisma.outing.findUnique({
      where: { id: owner.outingId },
      select: { status: true, closedAt: true, endsAt: true },
    });
    if (!outing || !isOutingOpen(outing, this.now())) throw groupClosed();
    const sent = await this.push(sub, JSON.stringify({ kind: 'test', url }));

    // The person may have been removed, left, or replaced the subscription meanwhile. Only a row
    // that is still the same id and endpoint is touched; otherwise nothing is written.
    let outcome: PushOutcome | null;
    if (sent.outcome === 'gone') {
      outcome = (await this.handleGone(sub)) ? 'gone' : null;
    } else {
      outcome = await this.prisma.$transaction(async (tx) => {
        await this.group.lockOuting(tx, owner.outingId);
        const now = this.now();
        const current = await tx.pushSubscription.findFirst({
          where: { id: sub.id, endpoint: sub.endpoint },
        });
        if (!current) return null;
        if (sent.outcome === 'sent') {
          await tx.pushSubscription.update({
            where: { id: current.id },
            data: { testSentAt: now },
          });
          this.log('push.test_sent', owner);
        } else {
          this.log('push.test_failed', owner, { statusCode: sent.statusCode });
        }
        return sent.outcome;
      });
    }
    if (outcome === 'gone') throw subscriptionGone();
    if (outcome === 'failed') throw pushFailed();
  }

  /**
   * A send came back "gone": under the outing lock, if the row is still the same id and endpoint,
   * delete it and reset that person to not_confirmed. Returns whether anything was removed.
   */
  async handleGone(sub: PushSubscription): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      await this.group.lockOuting(tx, sub.outingId);
      const current = await tx.pushSubscription.findFirst({
        where: { id: sub.id, endpoint: sub.endpoint },
      });
      if (!current) return false;
      await tx.pushSubscription.delete({ where: { id: current.id } });
      const owner: NotifyOwner =
        current.memberId === null
          ? { kind: 'organizer', outingId: current.outingId }
          : { kind: 'member', outingId: current.outingId, memberId: current.memberId };
      await this.setStatus(tx, owner, 'not_confirmed', null);
      this.log('push.gone', owner);
      return true;
    });
  }

  async confirm(owner: NotifyOwner): Promise<void> {
    await this.locked(owner, async (tx, now) => {
      const sub = await this.findSubscription(tx, owner);
      if (!sub?.testSentAt) throw testNotSent();
      await this.setStatus(tx, owner, 'ready', now);
      this.log('notify.confirmed', owner);
    });
  }

  async unavailable(owner: NotifyOwner): Promise<void> {
    await this.locked(owner, async (tx) => {
      await tx.pushSubscription.deleteMany({
        where: { outingId: owner.outingId, memberId: this.memberId(owner) },
      });
      await this.setStatus(tx, owner, 'unavailable', null);
      this.log('notify.unavailable', owner);
    });
  }

  /** The person's own readiness, as the card needs it. */
  async self(tx: Prisma.TransactionClient, owner: NotifyOwner): Promise<NotificationsSelf> {
    const subscription = await this.findSubscription(tx, owner);
    const row =
      owner.kind === 'organizer'
        ? await tx.outing.findUniqueOrThrow({
            where: { id: owner.outingId },
            select: { organizerNotifyStatus: true, organizerNotifyConfirmedAt: true },
          })
        : await tx.member.findUniqueOrThrow({
            where: { id: owner.memberId },
            select: { notifyStatus: true, notifyConfirmedAt: true },
          });
    const [status, confirmedAt] =
      'organizerNotifyStatus' in row
        ? [row.organizerNotifyStatus, row.organizerNotifyConfirmedAt]
        : [row.notifyStatus, row.notifyConfirmedAt];
    return toNotificationsSelf({ status, confirmedAt, subscription }, this.provider.publicKey());
  }

  /**
   * One readiness write: lock the outing, read the clock, re-check the outing is live and setup is
   * open (else 409 group_closed), and for a member that they are still approved (else 403).
   */
  private locked<T>(
    owner: NotifyOwner,
    act: (tx: Prisma.TransactionClient, now: Date) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await this.group.lockOuting(tx, owner.outingId);
      const now = this.now();
      const outing = await tx.outing.findUnique({
        where: { id: owner.outingId },
        include: { entitlement: true },
      });
      if (!outing || outing.status === 'canceled') throw new NotFoundException();
      const state = setupState(
        {
          outingStatus: outing.status,
          closedAt: outing.closedAt,
          endsAt: outing.endsAt,
          entitlement: outing.entitlement,
        },
        now,
      );
      if (!state.open) throw groupClosed();
      if (owner.kind === 'member') {
        const member = await tx.member.findUnique({ where: { id: owner.memberId } });
        if (!member || member.outingId !== owner.outingId || member.status !== 'approved') {
          throw notAMember();
        }
      }
      return act(tx, now);
    });
  }

  private async push(sub: PushSubscription, payload: string): Promise<PushAttempt> {
    try {
      const result = await this.provider.send(
        { endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth },
        payload,
      );
      if (result.kind === 'failed') return { outcome: 'failed', statusCode: result.statusCode };
      return { outcome: result.kind, statusCode: null };
    } catch {
      return { outcome: 'failed', statusCode: null };
    }
  }

  private memberId(owner: NotifyOwner): string | null {
    return owner.kind === 'member' ? owner.memberId : null;
  }

  private limiterKey(owner: NotifyOwner): string {
    return `${owner.outingId}:${owner.kind === 'member' ? owner.memberId : 'organizer'}`;
  }

  private findSubscription(tx: Prisma.TransactionClient, owner: NotifyOwner) {
    return tx.pushSubscription.findFirst({
      where: { outingId: owner.outingId, memberId: this.memberId(owner) },
    });
  }

  private async setStatus(
    tx: Prisma.TransactionClient,
    owner: NotifyOwner,
    status: NotifyStatusValue,
    confirmedAt: Date | null,
  ): Promise<void> {
    if (owner.kind === 'organizer') {
      await tx.outing.update({
        where: { id: owner.outingId },
        data: { organizerNotifyStatus: status, organizerNotifyConfirmedAt: confirmedAt },
      });
    } else {
      await tx.member.update({
        where: { id: owner.memberId },
        data: { notifyStatus: status, notifyConfirmedAt: confirmedAt },
      });
    }
  }

  private log(event: string, owner: NotifyOwner, extra: object = {}): void {
    this.logger.log({
      event,
      outingId: owner.outingId,
      memberId: owner.kind === 'member' ? owner.memberId : 'organizer',
      ...extra,
    });
  }
}
