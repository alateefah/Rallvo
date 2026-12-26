import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@rallvo/database';
import {
  ORGANIZER_PARTICIPANT_ID,
  NOTE_MAX,
  PLACE_MAX,
  QUESTION_TEXT_MAX,
  UPDATE_TEXT_MAX,
  type ActivityPage,
  type CoordinationResponse,
} from '@rallvo/shared';
import { CLOCK } from '../common/clock';
import { setupState } from '../group/domain/setup-state';
import { groupClosed, notAMember } from '../group/group-exceptions';
import { GroupService } from '../group/group.service';
import { PrismaService } from '../prisma/prisma.service';
import { ActionLimiter } from './action-limiter';
import { AlertLimiter } from './alert-limiter';
import {
  ACTIVITY_FIRST_SIZE,
  ACTIVITY_PAGE_SIZE,
  CLOSED_ALERT_VISIBLE_MS,
  CLOSED_QUESTION_VISIBLE_MS,
  QUESTION_LIMIT,
  QUESTION_WINDOW_MS,
  UPDATE_LIMIT,
  UPDATE_PUSH_GAP_MS,
  UPDATE_WINDOW_MS,
} from './coordination.constants';
import {
  cannotClose,
  cannotCloseUpdate,
  invalidCursor,
  notFound,
  notSortedYet,
  notWithChild,
  ownUpdate,
  questionClosed,
  reminderLimit,
  tooManyActions,
  tooManyQuestions,
  tooManyUpdates,
  updateClosed,
} from './coordination-exceptions';
import { activityFeed } from './domain/activity-feed';
import { decodeCursor, pageAfter, type KeyedEntry } from './domain/activity-cursor';
import { alertOrder, alertView } from './domain/alert-view';
import { childStatus, currentWithNow, newestFirst, participantRef } from './domain/child-status';
import { isManager, participantId } from './domain/participant-id';
import { isPlaceKind } from './domain/place-kind';
import { cleanText } from './domain/clean-text';
import { questionView, remindGate } from './domain/question-view';
import { peopleStatus } from './domain/people';
import { observedAt, tapTiming } from './domain/timing';
import { updateView } from './domain/update-view';
import { participantMap, sortedMembers, statementRows } from './domain/statement-rows';
import type { ParticipantInfo } from './domain/statement';
import type { CloseQuestionDto } from './dto/close-question.dto';
import type { CloseUpdateDto } from './dto/close-update.dto';
import type { CreateQuestionDto } from './dto/create-question.dto';
import type { CreateReminderDto } from './dto/create-reminder.dto';
import type { CreateReplyDto } from './dto/create-reply.dto';
import type { CreateReportDto } from './dto/create-report.dto';
import type { CreateUpdateReplyDto } from './dto/create-update-reply.dto';
import type { CreateUpdateDto } from './dto/create-update.dto';
import type { Participant } from './dto/participant.dto';
import type { Limiter, WriteOptions, WriteOutcome, WriteResult } from './dto/write-result.dto';

@Injectable()
export class CoordinationService {
  private readonly logger = new Logger(CoordinationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly group: GroupService,
    @Inject(CLOCK) private readonly now: () => Date,
    private readonly limiter: ActionLimiter,
    private readonly alertLimiter: AlertLimiter,
    private readonly config: ConfigService,
  ) {}

  /** Shared lock, then the same re-checks as every write, so a read cannot outlive a removal. */
  read(p: Participant): Promise<CoordinationResponse> {
    return this.prisma.$transaction(async (tx) => {
      await this.group.shareLockOuting(tx, p.outingId);
      const now = this.now();
      const current = await this.assertStillParticipant(tx, p);
      return this.loadWithin(tx, current, now);
    });
  }

  /** The next page of the activity feed; same participant and open checks as the read. */
  activityPage(p: Participant, cursor: string): Promise<ActivityPage> {
    const key = decodeCursor(cursor);
    if (!key) throw invalidCursor();
    return this.prisma.$transaction(async (tx) => {
      await this.group.shareLockOuting(tx, p.outingId);
      const now = this.now();
      const current = await this.assertStillParticipant(tx, p);
      const outing = await tx.outing.findUnique({
        where: { id: p.outingId },
        include: { organizer: { select: { name: true } }, entitlement: true },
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
      if (current.kind === 'member' && !state.open) throw groupClosed();
      const [children, memberRows] = await Promise.all([
        tx.child.findMany({ where: { outingId: p.outingId } }),
        tx.member.findMany({
          where: { outingId: p.outingId, status: { in: ['approved', 'removed', 'left'] } },
        }),
      ]);
      const participants = participantMap(outing.organizer.name, sortedMembers(memberRows));
      const feed = await this.loadActivity(tx, p.outingId, participants, children);
      return pageAfter(feed, key, ACTIVITY_PAGE_SIZE);
    });
  }

  report(p: Participant, dto: CreateReportDto): Promise<WriteResult> {
    return this.writeTx(
      p,
      dto.clientRef,
      async (tx, now, me) => {
        const child = await tx.child.findFirst({
          where: { id: dto.childId, outingId: p.outingId },
        });
        if (!child) throw notFound();
        const who = me.kind === 'organizer' ? null : me.memberId;
        if (dto.kind === 'no_longer') {
          const current = await this.currentKind(tx, child.id, who);
          if (current !== 'with_me') throw notWithChild();
        }
        const { tappedAt, late } = tapTiming(now, dto.elapsedMs);
        await tx.childReport.create({
          data: {
            outingId: p.outingId,
            childId: child.id,
            memberId: who,
            kind: dto.kind,
            place: cleanText(dto.place, PLACE_MAX) as string | null,
            observedAt: observedAt(tappedAt, dto.observedMinutesAgo),
            tappedAt,
            receivedAt: now,
            late,
          },
        });
        return { status: 201, log: { event: 'coordination.report', kind: dto.kind } };
      },
      {
        pickLimiter: async (tx, me) => this.urgentAware(tx, me.outingId, dto.childId),
      },
    );
  }

  ask(p: Participant, dto: CreateQuestionDto): Promise<WriteResult> {
    return this.writeTx(p, dto.clientRef, async (tx, now, me) => {
      const child = await tx.child.findFirst({ where: { id: dto.childId, outingId: p.outingId } });
      if (!child) throw notFound();
      const open = await tx.whereaboutsQuestion.findFirst({
        where: { childId: child.id, status: 'open' },
      });
      if (open) return { status: 200 };
      const askedBy = me.kind === 'organizer' ? null : me.memberId;
      const recent = await tx.whereaboutsQuestion.count({
        where: {
          outingId: p.outingId,
          askedByMemberId: askedBy,
          createdAt: { gte: new Date(now.getTime() - QUESTION_WINDOW_MS) },
        },
      });
      if (recent >= QUESTION_LIMIT) throw tooManyQuestions();
      await tx.whereaboutsQuestion.create({
        data: {
          outingId: p.outingId,
          childId: child.id,
          askedByMemberId: askedBy,
          text: cleanText(dto.text, QUESTION_TEXT_MAX) as string | null,
          createdAt: now,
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
        status: 201,
        pushRecipients: recipients,
        log: { event: 'coordination.question' },
      };
    });
  }

  reply(p: Participant, questionId: string, dto: CreateReplyDto): Promise<WriteResult> {
    return this.writeTx(
      p,
      dto.clientRef,
      async (tx, now, me) => {
        const question = await tx.whereaboutsQuestion.findFirst({
          where: { id: questionId, outingId: p.outingId },
        });
        if (!question) throw notFound();
        if (question.status !== 'open') throw questionClosed();
        const who = me.kind === 'organizer' ? null : me.memberId;
        const { tappedAt, late } = tapTiming(now, dto.elapsedMs);
        let reportId: string | null = null;
        if (isPlaceKind(dto.kind)) {
          const report = await tx.childReport.create({
            data: {
              outingId: p.outingId,
              childId: question.childId,
              memberId: who,
              kind: dto.kind,
              place: cleanText(dto.place, PLACE_MAX) as string | null,
              observedAt: observedAt(tappedAt, dto.observedMinutesAgo),
              tappedAt,
              receivedAt: now,
              late,
              questionId: question.id,
            },
          });
          reportId = report.id;
        }
        await tx.questionReply.create({
          data: {
            questionId: question.id,
            memberId: who,
            kind: dto.kind,
            note: cleanText(dto.note, NOTE_MAX) as string | null,
            reportId,
            tappedAt,
            receivedAt: now,
            late,
          },
        });
        return { status: 201, log: { event: 'coordination.reply', kind: dto.kind } };
      },
      {
        pickLimiter: async (tx, me) => {
          const question = await tx.whereaboutsQuestion.findFirst({
            where: { id: questionId, outingId: me.outingId },
            select: { childId: true },
          });
          return this.urgentAware(tx, me.outingId, question?.childId);
        },
      },
    );
  }

  remind(p: Participant, questionId: string, dto: CreateReminderDto): Promise<WriteResult> {
    return this.writeTx(p, dto.clientRef, async (tx, now, me) => {
      const question = await tx.whereaboutsQuestion.findFirst({
        where: { id: questionId, outingId: p.outingId },
      });
      if (!question) throw notFound();
      if (question.status !== 'open') throw questionClosed();
      const earlier = await tx.questionReminder.findMany({
        where: { questionId: question.id },
        select: { sentAt: true },
      });
      const gate = remindGate(
        earlier.map((r) => r.sentAt),
        now,
      );
      if (!gate.ok) throw reminderLimit(gate.retryAfterSeconds);

      const [members, replies] = await Promise.all([
        tx.member.findMany({
          where: { outingId: p.outingId, status: 'approved' },
          select: { id: true },
        }),
        tx.questionReply.findMany({
          where: { questionId: question.id },
          select: { memberId: true },
        }),
      ]);
      const replied = new Set(replies.map((r) => r.memberId ?? ORGANIZER_PARTICIPANT_ID));
      const asker = question.askedByMemberId ?? ORGANIZER_PARTICIPANT_ID;
      const sender = participantId(me);
      // The sender never reminds themselves: with nobody else left, nothing is recorded or sent.
      const recipients = [ORGANIZER_PARTICIPANT_ID, ...members.map((m) => m.id)].filter(
        (id) => id !== asker && id !== sender && !replied.has(id),
      );
      if (recipients.length === 0) return { status: 200 };
      await tx.questionReminder.create({
        data: {
          questionId: question.id,
          sentByMemberId: me.kind === 'organizer' ? null : me.memberId,
          sentAt: now,
          recipientCount: recipients.length,
        },
      });
      return {
        status: 201,
        pushRecipients: recipients,
        log: { event: 'coordination.reminder' },
      };
    });
  }

  close(p: Participant, questionId: string, dto: CloseQuestionDto): Promise<WriteResult> {
    return this.writeTx(p, dto.clientRef, async (tx, now, me) => {
      const question = await tx.whereaboutsQuestion.findFirst({
        where: { id: questionId, outingId: p.outingId },
      });
      if (!question) throw notFound();
      if (question.status !== 'open') {
        if (question.status === dto.outcome) return { status: 200 };
        throw questionClosed();
      }
      const who = me.kind === 'organizer' ? null : me.memberId;
      let sortedWith: string | null = null;
      if (dto.outcome === 'resolved') {
        const names = await this.withNowNames(tx, p.outingId, question.childId, now);
        if (names.length === 0) throw notSortedYet();
        sortedWith = names.join(', ');
      } else if (!isManager(me) && question.askedByMemberId !== who) {
        throw cannotClose();
      }
      await tx.whereaboutsQuestion.update({
        where: { id: question.id },
        data: {
          status: dto.outcome,
          closedAt: now,
          closedByMemberId: who,
          closedByOrganizer: who === null,
          sortedWith,
        },
      });
      return { status: 200, log: { event: 'coordination.closed', kind: dto.outcome } };
    });
  }

  postUpdate(p: Participant, dto: CreateUpdateDto): Promise<WriteResult> {
    return this.writeTx(p, dto.clientRef, async (tx, now, me) => {
      const who = me.kind === 'organizer' ? null : me.memberId;
      const recent = await tx.groupUpdate.count({
        where: {
          outingId: p.outingId,
          postedByMemberId: who,
          receivedAt: { gte: new Date(now.getTime() - UPDATE_WINDOW_MS) },
        },
      });
      if (recent >= UPDATE_LIMIT) throw tooManyUpdates();

      const recentPush = await tx.groupUpdate.findFirst({
        where: {
          outingId: p.outingId,
          pushedAt: { gt: new Date(now.getTime() - UPDATE_PUSH_GAP_MS) },
        },
        select: { id: true },
      });
      const members = await tx.member.findMany({
        where: { outingId: p.outingId, status: 'approved' },
        select: { id: true },
      });
      const recipients = [ORGANIZER_PARTICIPANT_ID, ...members.map((m) => m.id)].filter(
        (id) => id !== participantId(me),
      );
      const push = !recentPush && recipients.length > 0;

      await tx.groupUpdate.updateMany({
        where: { outingId: p.outingId, status: 'open' },
        data: { status: 'replaced' },
      });
      const { tappedAt, late } = tapTiming(now, dto.elapsedMs);
      await tx.groupUpdate.create({
        data: {
          outingId: p.outingId,
          postedByMemberId: who,
          text: cleanText(dto.text, UPDATE_TEXT_MAX) as string,
          tappedAt,
          receivedAt: now,
          late,
          pushedAt: push ? now : null,
        },
      });
      return {
        status: 201,
        ...(push ? { pushRecipients: recipients } : {}),
        log: { event: 'coordination.update' },
      };
    });
  }

  replyToUpdate(p: Participant, updateId: string, dto: CreateUpdateReplyDto): Promise<WriteResult> {
    return this.writeTx(p, dto.clientRef, async (tx, now, me) => {
      const update = await tx.groupUpdate.findFirst({
        where: { id: updateId, outingId: p.outingId },
      });
      if (!update) throw notFound();
      if (update.status !== 'open') throw updateClosed();
      const who = me.kind === 'organizer' ? null : me.memberId;
      if (update.postedByMemberId === who) throw ownUpdate();
      const { tappedAt, late } = tapTiming(now, dto.elapsedMs);
      await tx.updateReply.create({
        data: {
          updateId: update.id,
          memberId: who,
          kind: dto.kind,
          note: cleanText(dto.note, NOTE_MAX) as string | null,
          tappedAt,
          receivedAt: now,
          late,
        },
      });
      return { status: 201, log: { event: 'coordination.update_reply', kind: dto.kind } };
    });
  }

  closeUpdate(p: Participant, updateId: string, dto: CloseUpdateDto): Promise<WriteResult> {
    return this.writeTx(p, dto.clientRef, async (tx, now, me) => {
      const update = await tx.groupUpdate.findFirst({
        where: { id: updateId, outingId: p.outingId },
      });
      if (!update) throw notFound();
      if (update.status === 'closed') return { status: 200 };
      if (update.status !== 'open') throw updateClosed();
      const who = me.kind === 'organizer' ? null : me.memberId;
      if (!isManager(me) && update.postedByMemberId !== who) throw cannotCloseUpdate();
      await tx.groupUpdate.update({
        where: { id: update.id },
        data: {
          status: 'closed',
          closedAt: now,
          closedByMemberId: who,
          closedByOrganizer: who === null,
        },
      });
      return { status: 200, log: { event: 'coordination.update_closed' } };
    });
  }

  /**
   * lock -> now -> re-check participant -> open check -> replay lookup -> preCheck -> limiter ->
   * record the tap -> write -> state. A replay (or a preCheck answer) changes nothing and does not
   * use the limiter. After the commit, a write that recorded something logs one line.
   */
  async writeTx(
    p: Participant,
    clientRef: string,
    fn: (tx: Prisma.TransactionClient, now: Date, me: Participant) => Promise<WriteOutcome>,
    options: WriteOptions = {},
  ): Promise<WriteResult> {
    const { log, ...result } = await this.prisma.$transaction(async (tx) => {
      await this.group.lockOuting(tx, p.outingId);
      const now = this.now();
      const me = await this.assertStillParticipant(tx, p);
      const outing = await tx.outing.findUnique({
        where: { id: p.outingId },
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

      const seen = await tx.clientTap.findUnique({
        where: { outingId_clientRef: { outingId: p.outingId, clientRef } },
      });
      if (seen) return { status: 200 as const, body: await this.loadWithin(tx, me, now) };

      if (options.preCheck) {
        const early = await options.preCheck(tx, now, me);
        if (early) return { ...early, body: await this.loadWithin(tx, me, now) };
      }

      const limiter = options.pickLimiter ? await options.pickLimiter(tx, me) : this.limiter;
      if (!limiter.tryConsume(`${p.outingId}:${participantId(me)}`, now)) {
        throw tooManyActions();
      }
      await tx.clientTap.create({ data: { outingId: p.outingId, clientRef, createdAt: now } });
      const outcome = await fn(tx, now, me);
      const body = await this.loadWithin(tx, me, now);
      return { ...outcome, body };
    });
    if (log) {
      const kind = log.kind === undefined ? {} : { kind: log.kind };
      this.logger.log({ event: log.event, outingId: p.outingId, ...kind });
    }
    return result;
  }

  /**
   * Reports and replies about a child with an open alert are urgent: they use the alert limiter.
   * Only while urgent alerts are on; with the flag off the Phase 3 limiter applies.
   */
  private async urgentAware(
    tx: Prisma.TransactionClient,
    outingId: string,
    childId: string | undefined,
  ): Promise<Limiter> {
    if (!childId || this.config.get<boolean>('urgentAlertsEnabled') !== true) return this.limiter;
    const open = await tx.urgentAlert.count({ where: { outingId, childId, status: 'open' } });
    return open > 0 ? this.alertLimiter : this.limiter;
  }

  /** The participant's newest statement kind about a child (reports and report-less replies). */
  private async currentKind(
    tx: Prisma.TransactionClient,
    childId: string,
    memberId: string | null,
  ): Promise<string | null> {
    const [report, reply] = await Promise.all([
      tx.childReport.findFirst({
        where: { childId, memberId },
        orderBy: [{ receivedAt: 'desc' }, { seq: 'desc' }],
      }),
      tx.questionReply.findFirst({
        where: { memberId, reportId: null, question: { childId } },
        orderBy: [{ receivedAt: 'desc' }, { seq: 'desc' }],
      }),
    ]);
    if (!report) return reply?.kind ?? null;
    if (!reply) return report.kind;
    return newestFirst(reply, report) < 0 ? reply.kind : report.kind;
  }

  /** Names of the current participants whose newest statement about the child is a fresh with_me. */
  private async withNowNames(
    tx: Prisma.TransactionClient,
    outingId: string,
    childId: string,
    now: Date,
  ): Promise<string[]> {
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
    return currentWithNow(statementRows(reports, replies), participants, now).map(
      (id) => participantRef(participants, id).displayName,
    );
  }

  /** The guard checked this outside the lock; the participant must still be one inside it. */
  async assertStillParticipant(tx: Prisma.TransactionClient, p: Participant): Promise<Participant> {
    if (p.kind === 'organizer') return p;
    const member = await tx.member.findUnique({ where: { id: p.memberId } });
    if (!member || member.outingId !== p.outingId || member.status !== 'approved') {
      throw notAMember();
    }
    return { kind: 'member', memberId: member.id, role: member.role, outingId: p.outingId };
  }

  /** The dashboard as `p` sees it. Call inside a transaction holding the outing lock. */
  async loadWithin(
    tx: Prisma.TransactionClient,
    p: Participant,
    now: Date,
  ): Promise<CoordinationResponse> {
    const outingId = p.outingId;
    const outing = await tx.outing.findUnique({
      where: { id: outingId },
      include: { organizer: { select: { name: true } }, entitlement: true },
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
    if (p.kind === 'member' && !state.open) throw groupClosed();

    const viewerId = participantId(p);
    const viewerIsManager = isManager(p);
    const [children, memberRows, reports, replies, questions, openUpdate] = await Promise.all([
      tx.child.findMany({ where: { outingId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }),
      tx.member.findMany({ where: { outingId, status: { in: ['approved', 'removed', 'left'] } } }),
      tx.childReport.findMany({ where: { outingId } }),
      tx.questionReply.findMany({
        where: { question: { outingId } },
        include: { question: { select: { childId: true } } },
      }),
      tx.whereaboutsQuestion.findMany({
        where: {
          outingId,
          OR: [
            { status: 'open' },
            { closedAt: { gte: new Date(now.getTime() - CLOSED_QUESTION_VISIBLE_MS) } },
          ],
        },
      }),
      tx.groupUpdate.findFirst({
        where: { outingId, status: 'open' },
        include: { replies: true },
      }),
    ]);
    const reminders = await tx.questionReminder.findMany({
      where: { questionId: { in: questions.map((q) => q.id) } },
    });

    const alertsEnabled = this.config.get<boolean>('urgentAlertsEnabled') === true;
    const alertRows = alertsEnabled
      ? await tx.urgentAlert.findMany({
          where: {
            outingId,
            OR: [
              { status: 'open' },
              { closedAt: { gte: new Date(now.getTime() - CLOSED_ALERT_VISIBLE_MS) } },
            ],
          },
          include: { responses: true, recipients: true, deliveries: true },
        })
      : [];

    // Organizer first, then members by approval time: the Map's order drives `asked` and `people`.
    const members = sortedMembers(memberRows);
    const participants = participantMap(outing.organizer.name, members);
    const approved = members.filter((m) => m.status === 'approved');

    const statements = statementRows(reports, replies);
    const reportById = new Map(reports.map((r) => [r.id, r]));

    const openByChild = new Map<string, string>();
    for (const q of questions) if (q.status === 'open') openByChild.set(q.childId, q.id);
    const childName = new Map(children.map((c) => [c.id, c.name]));

    const questionViews = [...questions]
      .sort((a, b) => {
        if ((a.status === 'open') !== (b.status === 'open')) return a.status === 'open' ? -1 : 1;
        if (a.status === 'open') return b.createdAt.getTime() - a.createdAt.getTime();
        return (b.closedAt?.getTime() ?? 0) - (a.closedAt?.getTime() ?? 0);
      })
      .map((q) => {
        const childStatements = statements.filter((s) => s.childId === q.childId);
        const withNowNames = currentWithNow(childStatements, participants, now).map(
          (id) => participantRef(participants, id).displayName,
        );
        return questionView({
          question: {
            id: q.id,
            childId: q.childId,
            askedById: q.askedByMemberId ?? ORGANIZER_PARTICIPANT_ID,
            text: q.text,
            status: q.status,
            createdAt: q.createdAt,
            closedAt: q.closedAt,
            closedById:
              q.closedByMemberId ?? (q.closedByOrganizer ? ORGANIZER_PARTICIPANT_ID : null),
            sortedWith: q.sortedWith,
          },
          replies: replies
            .filter((r) => r.questionId === q.id)
            .map((r) => {
              const linked = r.reportId ? reportById.get(r.reportId) : undefined;
              return {
                id: r.id,
                seq: r.seq,
                participantId: r.memberId ?? ORGANIZER_PARTICIPANT_ID,
                kind: r.kind,
                place: linked?.place ?? null,
                observedAt: linked?.observedAt ?? null,
                tappedAt: r.tappedAt,
                receivedAt: r.receivedAt,
                late: r.late,
                reportId: r.reportId,
                note: r.note,
              };
            }),
          reminders: reminders
            .filter((r) => r.questionId === q.id)
            .map((r) => ({
              participantId: r.sentByMemberId ?? ORGANIZER_PARTICIPANT_ID,
              sentAt: r.sentAt,
              recipientCount: r.recipientCount,
            })),
          childName: childName.get(q.childId) ?? '',
          participants,
          viewerId,
          viewerIsManager,
          withNowNames,
          now,
        });
      });

    const openAlertByChild = new Map<string, string>();
    for (const a of alertRows) if (a.status === 'open') openAlertByChild.set(a.childId, a.id);
    const alerts = [...alertRows].sort(alertOrder).map((a) =>
      alertView(
        {
          alert: a,
          childName: childName.get(a.childId) ?? '',
          responses: a.responses,
          recipients: a.recipients,
          // Deliveries are written with the alert, so its receive time is their creation time.
          deliveries: a.deliveries.map((d) => ({ ...d, createdAt: a.receivedAt })),
          statements: statements.filter((s) => s.childId === a.childId),
          participants,
          viewerId,
          viewerIsManager,
        },
        now,
      ),
    );

    const update = openUpdate
      ? updateView({
          update: {
            id: openUpdate.id,
            seq: openUpdate.seq,
            postedById: openUpdate.postedByMemberId ?? ORGANIZER_PARTICIPANT_ID,
            text: openUpdate.text,
            tappedAt: openUpdate.tappedAt,
            receivedAt: openUpdate.receivedAt,
            late: openUpdate.late,
            status: openUpdate.status,
            closedAt: openUpdate.closedAt,
            closedById:
              openUpdate.closedByMemberId ??
              (openUpdate.closedByOrganizer ? ORGANIZER_PARTICIPANT_ID : null),
          },
          replies: openUpdate.replies.map((r) => ({
            id: r.id,
            seq: r.seq,
            updateId: r.updateId,
            participantId: r.memberId ?? ORGANIZER_PARTICIPANT_ID,
            kind: r.kind,
            note: r.note,
            tappedAt: r.tappedAt,
            receivedAt: r.receivedAt,
            late: r.late,
          })),
          participants,
          viewerId,
          viewerIsManager,
          open: state.open,
        })
      : null;

    return {
      serverNow: now.toISOString(),
      open: state.open,
      closedReason: state.closedReason,
      viewer: {
        participantId: viewerId,
        displayName: participants.get(viewerId)?.displayName ?? 'Someone',
        canCancelAny: viewerIsManager,
      },
      participants: [
        { id: ORGANIZER_PARTICIPANT_ID, displayName: outing.organizer.name, role: 'organizer' },
        ...approved.map((m) => ({ id: m.id, displayName: m.displayName, role: m.role })),
      ],
      children: children.map((c) =>
        childStatus({
          child: { id: c.id, name: c.name, ageRange: c.ageRange },
          statements: statements.filter((s) => s.childId === c.id),
          participants,
          viewerId,
          openQuestionId: openByChild.get(c.id) ?? null,
          openAlertId: openAlertByChild.get(c.id) ?? null,
          now,
        }),
      ),
      questions: questionViews,
      alertsEnabled,
      alerts,
      update,
      people: peopleStatus({
        update,
        participants,
        order: [ORGANIZER_PARTICIPANT_ID, ...approved.map((m) => m.id)],
      }),
      ...(await this.firstActivity(tx, outingId, participants, children)),
    };
  }

  private async firstActivity(
    tx: Prisma.TransactionClient,
    outingId: string,
    participants: Map<string, ParticipantInfo>,
    children: { id: string; name: string }[],
  ): Promise<Pick<CoordinationResponse, 'activity' | 'activityCursor'>> {
    const feed = await this.loadActivity(tx, outingId, participants, children);
    const page = pageAfter(feed, null, ACTIVITY_FIRST_SIZE);
    return { activity: page.entries, activityCursor: page.cursor };
  }

  /**
   * The whole feed, newest first. Its own unwindowed queries: every question, reminder, alert,
   * alert response, update and update reply of the outing, whatever the dashboard shows.
   */
  private async loadActivity(
    tx: Prisma.TransactionClient,
    outingId: string,
    participants: Map<string, ParticipantInfo>,
    children: { id: string; name: string }[],
  ): Promise<KeyedEntry[]> {
    const alertsEnabled = this.config.get<boolean>('urgentAlertsEnabled') === true;
    const [reports, questionReplies, questions, reminders, updates, updateReplies] =
      await Promise.all([
        tx.childReport.findMany({ where: { outingId } }),
        tx.questionReply.findMany({ where: { question: { outingId } } }),
        tx.whereaboutsQuestion.findMany({ where: { outingId } }),
        tx.questionReminder.findMany({ where: { question: { outingId } } }),
        tx.groupUpdate.findMany({ where: { outingId } }),
        tx.updateReply.findMany({ where: { update: { outingId } } }),
      ]);
    const [alerts, alertResponses] = alertsEnabled
      ? await Promise.all([
          tx.urgentAlert.findMany({ where: { outingId } }),
          tx.alertResponse.findMany({ where: { alert: { outingId } } }),
        ])
      : [[], []];
    const org = ORGANIZER_PARTICIPANT_ID;
    const closer = (memberId: string | null, byOrganizer: boolean) =>
      memberId ?? (byOrganizer ? org : null);
    return activityFeed({
      reports: reports.map((r) => ({
        id: r.id,
        seq: r.seq,
        participantId: r.memberId ?? org,
        childId: r.childId,
        kind: r.kind,
        place: r.place,
        observedAt: r.observedAt,
        tappedAt: r.tappedAt,
        receivedAt: r.receivedAt,
        late: r.late,
      })),
      questionReplies: questionReplies.map((r) => ({
        id: r.id,
        seq: r.seq,
        questionId: r.questionId,
        participantId: r.memberId ?? org,
        kind: r.kind,
        note: r.note,
        reportId: r.reportId,
        tappedAt: r.tappedAt,
        receivedAt: r.receivedAt,
        late: r.late,
      })),
      questions: questions.map((q) => ({
        id: q.id,
        childId: q.childId,
        askedById: q.askedByMemberId ?? org,
        text: q.text,
        status: q.status,
        createdAt: q.createdAt,
        closedAt: q.closedAt,
        closedById: closer(q.closedByMemberId, q.closedByOrganizer),
        sortedWith: q.sortedWith,
      })),
      reminders: reminders.map((r) => ({
        id: r.id,
        questionId: r.questionId,
        participantId: r.sentByMemberId ?? org,
        sentAt: r.sentAt,
        recipientCount: r.recipientCount,
      })),
      ...(alertsEnabled
        ? {
            alerts: alerts.map((a) => ({
              id: a.id,
              childId: a.childId,
              raisedById: a.raisedByMemberId ?? org,
              note: a.note,
              status: a.status,
              tappedAt: a.tappedAt,
              receivedAt: a.receivedAt,
              late: a.late,
              closedAt: a.closedAt,
              closedById: closer(a.closedByMemberId, a.closedByOrganizer),
            })),
            alertResponses: alertResponses.map((r) => ({
              id: r.id,
              seq: r.seq,
              alertId: r.alertId,
              participantId: r.memberId ?? org,
              kind: r.kind,
              note: r.note,
              reportId: r.reportId,
              tappedAt: r.tappedAt,
              receivedAt: r.receivedAt,
              late: r.late,
            })),
          }
        : {}),
      updates: updates.map((u) => ({
        id: u.id,
        seq: u.seq,
        postedById: u.postedByMemberId ?? org,
        text: u.text,
        tappedAt: u.tappedAt,
        receivedAt: u.receivedAt,
        late: u.late,
        status: u.status,
        closedAt: u.closedAt,
        closedById: closer(u.closedByMemberId, u.closedByOrganizer),
      })),
      updateReplies: updateReplies.map((r) => ({
        id: r.id,
        seq: r.seq,
        updateId: r.updateId,
        participantId: r.memberId ?? org,
        kind: r.kind,
        note: r.note,
        tappedAt: r.tappedAt,
        receivedAt: r.receivedAt,
        late: r.late,
      })),
      participants,
      childNames: new Map(children.map((c) => [c.id, c.name])),
    });
  }
}
