'use client';

import { useEffect, useRef, useState } from 'react';
import type { QuestionView, ReplyKindValue, TimelineEntry } from '@rallvo/shared';
import { GalleryButton } from '@/components/organizer/gallery/gallery-button';
import { REPLY_LABELS, outcomeText, questionSummary, statementLine } from '@/lib/coordination';
import { postClose, postReminder, postReply, type Tap } from '@/lib/coordination-api';
import type { OutboxItem } from '@/lib/outbox';
import { formatAgo, formatClock } from '@/lib/whereabouts';
import { ActionRows, type RowSpec } from './action-rows';
import type { CoordinationCtx } from './coordination-context';
import { RaiseAlertForm } from './raise-alert-form';
import { ReportSheet, type SheetValues } from './report-sheet';
import { sendOrQueue } from './send-or-queue';

const SHEET_REPLIES = ['with_me', 'can_see', 'saw_earlier'] as const;
const DIRECT_REPLIES = ['not_with_me', 'checking', 'unable'] as const;
const NOT_SORTED_HINT = 'Someone needs to tap With me now first.';

function timelineText(entry: TimelineEntry, q: QuestionView, ctx: CoordinationCtx): string {
  const who = entry.by.participantId === ctx.viewerId ? 'You' : entry.by.displayName;
  switch (entry.kind) {
    case 'asked':
      return entry.text ? `${who} asked: “${entry.text}”` : `${who} asked`;
    case 'reply':
      return statementLine(entry.reply, q.childName, ctx.viewerId, ctx.now);
    case 'reminder':
      return `${who} sent a reminder to ${entry.recipientCount}`;
    case 'closed':
      return `${outcomeText(entry)} · ${who}`;
  }
}

function Timeline({ q, ctx }: { q: QuestionView; ctx: CoordinationCtx }) {
  return (
    <ol className="flex flex-col gap-1">
      {q.timeline.map((entry, i) => (
        <li key={i} className="break-words text-sm text-ink-soft">
          {timelineText(entry, q, ctx)}
          {/* A reply's statement line already carries its age. */}
          {entry.kind !== 'reply' && ` · ${formatAgo(Date.parse(entry.at), ctx.now)}`}
        </li>
      ))}
    </ol>
  );
}

interface QuestionCardProps {
  question: QuestionView;
  ctx: CoordinationCtx;
  /** Open the card and its timeline and bring it into view (set by "Ask: where is …?"). */
  focused: boolean;
  /** Changes on every press, so a repeat press for the same question acts again. */
  focusNonce?: number;
}

/** A compact card; Reply (Open for the asker) opens its actions as list rows under it. */
export function QuestionCard({ question: q, ctx, focused, focusNonce = 0 }: QuestionCardProps) {
  const [expanded, setExpanded] = useState(focused);
  const [row, setRow] = useState<string | null>(focused ? 'timeline' : null);
  // The one-tap reply last sent from this card; shown as "Sent: … · just now" until the next refresh.
  const [sentKind, setSentKind] = useState<string | null>(null);
  const ref = useRef<HTMLLIElement>(null);
  const open = q.status === 'open';
  const closed = q.timeline.find(
    (e): e is Extract<TimelineEntry, { kind: 'closed' }> => e.kind === 'closed',
  );
  const isAsker = q.askedBy.participantId === ctx.viewerId;
  const bodyId = `question-body-${q.id}`;

  // The next refresh shows the reply in the counts, so the "Sent" line goes.
  useEffect(() => setSentKind(null), [ctx.reads]);

  useEffect(() => {
    if (!focused) return;
    setExpanded(true);
    setRow('timeline');
    ref.current?.scrollIntoView?.({ block: 'nearest' });
  }, [focused, focusNonce]);

  // A reply about a child with an open alert is urgent: it is never put on the waiting list.
  const urgent = ctx.openAlertId(q.childId) !== null;
  // Set when the last one-tap reply was queued, so the row does not claim it was sent.
  const queued = useRef(false);

  /** Sends a reply, or queues it when it failed without an answer. Resolves true if sent. */
  async function sendReply(kind: ReplyKindValue, values: SheetValues, tap: Tap): Promise<boolean> {
    const body = { kind, ...values };
    const item: OutboxItem = {
      id: tap.clientRef,
      kind: 'reply',
      childId: q.childId,
      questionId: q.id,
      body,
      tap,
      label: `${REPLY_LABELS[kind]} · ${q.childName} · tapped ${formatClock(tap.wall)}`,
    };
    const r = await sendOrQueue(ctx, urgent, item, () =>
      postReply(ctx.call, ctx.outingId, q.id, body, tap),
    );
    if (r) ctx.apply(r, `Reply sent about ${q.childName}.`);
    return r !== null;
  }
  async function reply(kind: ReplyKindValue, values: SheetValues, tap: Tap) {
    await sendReply(kind, values, tap);
    setRow(null);
  }
  const close =
    (outcome: 'resolved' | 'unresolved' | 'canceled', message: string) => async (tap: Tap) => {
      ctx.apply(await postClose(ctx.call, ctx.outingId, q.id, outcome, tap), message);
    };

  const retrySeconds = q.remindRetryAfterSeconds ?? 0;
  const showRemind = open && q.remindableCount > 0 && q.remindersLeft > 0;
  const remindLabel = `Remind the ${q.remindableCount} who haven't replied`;

  const sheetRow = (kind: (typeof SHEET_REPLIES)[number]): RowSpec => ({
    kind: 'open',
    id: kind,
    label: REPLY_LABELS[kind],
    content: (
      <ReportSheet
        variant={kind === 'saw_earlier' ? 'saw_earlier' : 'place'}
        heading={REPLY_LABELS[kind]}
        urgent={urgent}
        onSend={(values, tap) => reply(kind, values, tap)}
        onCancel={() => setRow(null)}
      />
    ),
  });

  const timelineRow: RowSpec = {
    kind: 'open',
    id: 'timeline',
    label: 'Timeline',
    content: (
      <div id={`timeline-${q.id}`} className="px-3 pb-4 pt-1">
        <Timeline q={q} ctx={ctx} />
      </div>
    ),
  };

  const rows: RowSpec[] = [];
  if (open && ctx.canAct) {
    rows.push(...SHEET_REPLIES.map(sheetRow));
    for (const kind of DIRECT_REPLIES) {
      rows.push({
        kind: 'act',
        id: kind,
        label: REPLY_LABELS[kind],
        urgent,
        sent: sentKind === kind,
        onDone: () => {
          if (!queued.current) setSentKind(kind);
        },
        onAct: async (tap) => {
          queued.current = !(await sendReply(kind, {}, tap));
        },
      });
    }
    if (showRemind) {
      rows.push({
        kind: 'act',
        id: 'remind',
        label: remindLabel,
        disabled: retrySeconds > 0,
        hint:
          retrySeconds > 0
            ? `You can remind again in ${Math.max(1, Math.ceil(retrySeconds / 60))} min`
            : undefined,
        onAct: async (tap) => {
          ctx.apply(await postReminder(ctx.call, ctx.outingId, q.id, tap), 'Reminder sent.');
        },
      });
    }
    rows.push({
      kind: 'act',
      id: 'sorted',
      label: 'Mark as sorted',
      disabled: !q.canMarkSorted,
      hint: q.canMarkSorted ? undefined : NOT_SORTED_HINT,
      onAct: close('resolved', 'Question marked as sorted.'),
    });
    if (ctx.alertsEnabled && !urgent) {
      rows.push({
        kind: 'open',
        id: 'urgent',
        label: 'Make this urgent',
        urgent: true,
        content: (
          <RaiseAlertForm
            childId={q.childId}
            childName={q.childName}
            questionId={q.id}
            ctx={ctx}
            onCancel={() => setRow(null)}
            onDone={() => setRow(null)}
          />
        ),
      });
    }
    if (q.viewerCanCancel) {
      rows.push(
        {
          kind: 'act',
          id: 'unresolved',
          label: 'Close without an answer',
          onAct: close('unresolved', 'Question closed without an answer.'),
        },
        {
          kind: 'act',
          id: 'canceled',
          label: 'Cancel question',
          onAct: close('canceled', 'Question cancelled.'),
        },
      );
    }
  }
  rows.push(timelineRow);

  return (
    <li
      ref={ref}
      id={`question-${q.id}`}
      data-testid={`question-${q.id}`}
      className={`flex flex-col gap-3 rounded border p-4 ${
        open ? 'border-ink bg-card' : 'border-rule bg-sand'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <p className="min-w-0 break-words text-[15px] font-medium text-ink">{questionSummary(q)}</p>
        {open && (
          <GalleryButton
            variant="quiet"
            className="min-h-11 px-4 text-sm"
            aria-expanded={expanded}
            aria-controls={bodyId}
            onClick={() => setExpanded((e) => !e)}
          >
            {!ctx.canAct ? 'Details' : isAsker ? 'Open' : 'Reply'}
          </GalleryButton>
        )}
      </div>
      {q.text && (
        <blockquote className="break-words border-l-2 border-rule pl-3 text-[15px] text-ink-soft">
          {q.text}
        </blockquote>
      )}

      {!open && closed && <p className="text-sm font-medium text-ink">{outcomeText(closed)}</p>}

      {(expanded || !open) && (
        <div id={bodyId} className="flex flex-col gap-3">
          {open && (
            <ul className="flex flex-col gap-1.5">
              {q.asked.map((a) => (
                <li key={a.by.participantId} className="break-words text-sm text-ink-soft">
                  <span className="font-medium text-ink">
                    {a.by.participantId === ctx.viewerId ? 'You' : a.by.displayName}
                  </span>
                  {': '}
                  {a.latest ? (
                    statementLine(a.latest, q.childName, ctx.viewerId, ctx.now)
                  ) : (
                    <em className="text-slate">No reply yet</em>
                  )}
                </li>
              ))}
            </ul>
          )}
          <ActionRows rows={rows} open={row} onOpen={setRow} idPrefix={`question-${q.id}`} />
        </div>
      )}
    </li>
  );
}
