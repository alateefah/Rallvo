import { Injectable } from '@nestjs/common';
import type { Prisma } from '@rallvo/database';
import {
  ALERT_LIMIT,
  ORGANIZER_PARTICIPANT_ID,
  PLACE_MAX,
  QUESTION_TEXT_MAX,
  STAFF_NOTE_MAX,
} from '@rallvo/shared';
import { randomUUID } from 'node:crypto';
import { AlertLimiter } from './alert-limiter';
import {
  alertClosed,
  cannotCloseAlert,
  notFound,
  notReunitedYet,
  questionClosed,
  tooManyAlerts,
} from './coordination-exceptions';
import { ALERT_WINDOW_MS } from './coordination.constants';
import { CoordinationService } from './coordination.service';
import { canConfirmReunion } from './domain/alert-delivery';
import { isAlertReportKind, reportKindFor } from './domain/alert-report-kind';
import { cleanText } from './domain/clean-text';
import { isManager, participantId } from './domain/participant-id';
import { newReceiptToken } from './domain/receipt-token';
import { participantMap, statementRows } from './domain/statement-rows';
import { observedAt, tapTiming } from './domain/timing';
import type { AlertPush } from './dto/alert-push-kind.dto';
import type { CloseAlertDto } from './dto/close-alert.dto';
import type { CreateAlertResponseDto } from './dto/create-alert-response.dto';
import type { CreateAlertDto } from './dto/create-alert.dto';
import type { Participant } from './dto/participant.dto';
import type { WriteResult } from './dto/write-result.dto';

@Injectable()
export class AlertsService {
  constructor(
    private readonly coordination: CoordinationService,
    private readonly limiter: AlertLimiter,
  ) {}

  /**
   * Order: replay (200) -> an open alert for the child (200, no limiter) -> 20/min alert limiter
   * -> 3 per 15 minutes -> create.
   */
  raise(p: Participant, dto: CreateAlertDto): Promise<WriteResult> {
    return this.coordination.writeTx(
      p,
      dto.clientRef,
      async (tx, now, me) => {
        const child = await tx.child.findFirst({
          where: { id: dto.childId, outingId: p.outingId },
        });
        if (!child) throw notFound();
        if (dto.questionId !== undefined) {
          const question = await tx.whereaboutsQuestion.findFirst({
            where: { id: dto.questionId, outingId: p.outingId, childId: child.id },
          });
          if (!question) throw notFound();
          if (question.status !== 'open') throw questionClosed();
        }
        const who = me.kind === 'organizer' ? null : me.memberId;
        const recent = await tx.urgentAlert.count({
          where: {
            outingId: p.outingId,
            raisedByMemberId: who,
            receivedAt: { gte: new Date(now.getTime() - ALERT_WINDOW_MS) },
          },
        });
        if (recent >= ALERT_LIMIT) throw tooManyAlerts();

        const { tappedAt, late } = tapTiming(now, dto.elapsedMs);
        const alert = await tx.urgentAlert.create({
          data: {
            outingId: p.outingId,
            childId: child.id,
            raisedByMemberId: who,
            note: cleanText(dto.note, QUESTION_TEXT_MAX) as string | null,
            questionId: dto.questionId ?? null,
            tappedAt,
            receivedAt: now,
            late,
          },
        });

        const members = await tx.member.findMany({
          where: { outingId: p.outingId, status: 'approved' },
          select: { id: true },
        });
        const recipients = [ORGANIZER_PARTICIPANT_ID, ...members.map((m) => m.id)].filter(
          (id) => id !== participantId(me),
        );
        await tx.alertRecipient.createMany({
          data: recipients.map((id) => ({
            alertId: alert.id,
            memberId: id === ORGANIZER_PARTICIPANT_ID ? null : id,
          })),
        });
        const memberIds = recipients.filter((id) => id !== ORGANIZER_PARTICIPANT_ID);
        const subs = await tx.pushSubscription.findMany({
          where: {
            outingId: p.outingId,
            OR: [
              ...(recipients.includes(ORGANIZER_PARTICIPANT_ID) ? [{ memberId: null }] : []),
              { memberId: { in: memberIds } },
            ],
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        });
        const deliveries = subs.map((sub) => ({
          id: randomUUID(),
          subscriptionId: sub.id,
          memberId: sub.memberId,
          ...newReceiptToken(),
        }));
        await tx.alertDelivery.createMany({
          data: deliveries.map((d) => ({
            id: d.id,
            alertId: alert.id,
            memberId: d.memberId,
            subscriptionId: d.subscriptionId,
            receiptHash: d.hash,
          })),
        });
        const push: AlertPush = {
          kind: 'alert',
          alertId: alert.id,
          deliveries: deliveries.map((d) => ({
            id: d.id,
            subscriptionId: d.subscriptionId,
            token: d.token,
          })),
        };
        return { status: 201, push, pushRecipients: recipients, log: { event: 'alert.raised' } };
      },
      {
        preCheck: async (tx) => {
          const open = await tx.urgentAlert.findFirst({
            where: { outingId: p.outingId, childId: dto.childId, status: 'open' },
          });
          return open ? { status: 200 } : null;
        },
        pickLimiter: async () => this.limiter,
      },
    );
  }

  respond(p: Participant, alertId: string, dto: CreateAlertResponseDto): Promise<WriteResult> {
    return this.coordination.writeTx(
      p,
      dto.clientRef,
      async (tx, now, me) => {
        const alert = await tx.urgentAlert.findFirst({
          where: { id: alertId, outingId: p.outingId },
        });
        if (!alert) throw notFound();
        if (alert.status !== 'open') throw alertClosed();
        const who = me.kind === 'organizer' ? null : me.memberId;
        const { tappedAt, late } = tapTiming(now, dto.elapsedMs);
        const place = isAlertReportKind(dto.kind)
          ? (cleanText(dto.place, PLACE_MAX) as string | null)
          : null;
        const seen =
          dto.kind === 'saw_earlier' ? observedAt(tappedAt, dto.observedMinutesAgo) : null;
        let reportId: string | null = null;
        if (isAlertReportKind(dto.kind)) {
          const report = await tx.childReport.create({
            data: {
              outingId: p.outingId,
              childId: alert.childId,
              memberId: who,
              kind: reportKindFor(dto.kind),
              place,
              observedAt: seen,
              tappedAt,
              receivedAt: now,
              late,
              alertId: alert.id,
            },
          });
          reportId = report.id;
        }
        await tx.alertResponse.create({
          data: {
            alertId: alert.id,
            memberId: who,
            kind: dto.kind,
            place,
            observedAt: seen,
            note:
              dto.kind === 'staff_contacted'
                ? (cleanText(dto.note, STAFF_NOTE_MAX) as string | null)
                : null,
            reportId,
            tappedAt,
            receivedAt: now,
            late,
          },
        });
        return { status: 201, log: { event: 'alert.response', kind: dto.kind } };
      },
      { pickLimiter: async () => this.limiter },
    );
  }

  close(p: Participant, alertId: string, dto: CloseAlertDto): Promise<WriteResult> {
    return this.coordination.writeTx(
      p,
      dto.clientRef,
      async (tx, now, me) => {
        const alert = await tx.urgentAlert.findFirst({
          where: { id: alertId, outingId: p.outingId },
        });
        if (!alert) throw notFound();
        if (alert.status !== 'open') {
          if (alert.status === dto.outcome) return { status: 200 };
          throw alertClosed();
        }
        const who = me.kind === 'organizer' ? null : me.memberId;
        let reunitedWith: string | null = null;
        if (dto.outcome === 'reunited') {
          const mine = await this.reunionName(
            tx,
            alert.childId,
            alert.outingId,
            me,
            alert.receivedAt,
            alert.tappedAt,
            now,
          );
          if (!mine) throw notReunitedYet();
          reunitedWith = mine;
        } else if (!isManager(me) && alert.raisedByMemberId !== who) {
          throw cannotCloseAlert();
        }
        await tx.urgentAlert.update({
          where: { id: alert.id },
          data: {
            status: dto.outcome,
            closedAt: now,
            closedByMemberId: who,
            closedByOrganizer: who === null,
            reunitedWith,
          },
        });
        const members = await tx.member.findMany({
          where: { outingId: p.outingId, status: 'approved' },
          select: { id: true },
        });
        const recipients = [ORGANIZER_PARTICIPANT_ID, ...members.map((m) => m.id)].filter(
          (id) => id !== participantId(me),
        );
        return {
          status: 200,
          push: { kind: 'alert_closed', alertId: alert.id },
          pushRecipients: recipients,
          log: { event: 'alert.closed', kind: dto.outcome },
        };
      },
      { pickLimiter: async () => this.limiter, allowEnded: true },
    );
  }

  /** The viewer's display name when their own statement allows confirming the reunion, else null. */
  private async reunionName(
    tx: Prisma.TransactionClient,
    childId: string,
    outingId: string,
    me: Participant,
    alertReceivedAt: Date,
    alertTappedAt: Date,
    now: Date,
  ): Promise<string | null> {
    const [outing, members, reports, replies] = await Promise.all([
      tx.outing.findUniqueOrThrow({
        where: { id: outingId },
        include: { organizer: { select: { name: true } } },
      }),
      tx.member.findMany({ where: { outingId, status: { in: ['approved', 'removed', 'left'] } } }),
      tx.childReport.findMany({ where: { childId } }),
      tx.questionReply.findMany({
        where: { question: { childId } },
        include: { question: { select: { childId: true } } },
      }),
    ]);
    const participants = participantMap(outing.organizer.name, members);
    const viewerId = participantId(me);
    const allowed = canConfirmReunion(
      statementRows(reports, replies),
      viewerId,
      alertReceivedAt,
      alertTappedAt,
      now,
      participants,
    );
    return allowed ? (participants.get(viewerId)?.displayName ?? null) : null;
  }
}
