'use client';

import { useEffect, useRef, useState } from 'react';
import type { QuestionView, ReplyKindValue, TimelineEntry } from '@rallvo/shared';
import { GalleryButton } from '@/components/organizer/gallery/gallery-button';
import { REPLY_LABELS, outcomeText, questionSummary, statementLine } from '@/lib/coordination';
import { postClose, postReminder, postReply, type Tap } from '@/lib/coordination-api';
import { formatAgo } from '@/lib/whereabouts';
import { ActionButton } from './action-button';
import type { CoordinationCtx } from './coordination-context';
import { ReportSheet, type SheetValues } from './report-sheet';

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
  /** Open the timeline and bring the card into view (set by "Where is …?"). */
  focused: boolean;
  /** Changes on every "Where is …?" press, so a repeat press for the same question acts again. */
  focusNonce?: number;
}

export function QuestionCard({ question: q, ctx, focused, focusNonce = 0 }: QuestionCardProps) {
  const [timeline, setTimeline] = useState(focused);
  const [sheet, setSheet] = useState<(typeof SHEET_REPLIES)[number] | null>(null);
  const ref = useRef<HTMLLIElement>(null);
  const open = q.status === 'open';
  const closed = q.timeline.find(
    (e): e is Extract<TimelineEntry, { kind: 'closed' }> => e.kind === 'closed',
  );

  useEffect(() => {
    if (!focused) return;
    setTimeline(true);
    ref.current?.scrollIntoView?.({ block: 'nearest' });
  }, [focused, focusNonce]);

  async function reply(kind: ReplyKindValue, values: SheetValues, tap: Tap) {
    const r = await postReply(ctx.call, ctx.outingId, q.id, { kind, ...values }, tap);
    setSheet(null);
    ctx.apply(r, `Reply sent about ${q.childName}.`);
  }
  const close =
    (outcome: 'resolved' | 'unresolved' | 'canceled', message: string) => async (tap: Tap) => {
      ctx.apply(await postClose(ctx.call, ctx.outingId, q.id, outcome, tap), message);
    };

  const retrySeconds = q.remindRetryAfterSeconds ?? 0;
  const showRemind = open && q.remindableCount > 0 && q.remindersLeft > 0;

  return (
    <li
      ref={ref}
      id={`question-${q.id}`}
      data-testid={`question-${q.id}`}
      className={`flex flex-col gap-3 rounded border p-4 ${
        open ? 'border-ink bg-card' : 'border-rule bg-sand'
      }`}
    >
      <p className="break-words text-[15px] font-medium text-ink">{questionSummary(q)}</p>
      {q.text && (
        <blockquote className="break-words border-l-2 border-rule pl-3 text-[15px] text-ink-soft">
          {q.text}
        </blockquote>
      )}

      {!open && closed && <p className="text-sm font-medium text-ink">{outcomeText(closed)}</p>}

      {open && (
        <>
          {ctx.canAct && (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap gap-2">
                {SHEET_REPLIES.map((kind) => (
                  <GalleryButton
                    key={kind}
                    variant="quiet"
                    className="min-h-11 px-4 text-sm"
                    onClick={() => setSheet(sheet === kind ? null : kind)}
                  >
                    {REPLY_LABELS[kind]}
                  </GalleryButton>
                ))}
                {DIRECT_REPLIES.map((kind) => (
                  <ActionButton
                    key={kind}
                    label={REPLY_LABELS[kind]}
                    onAct={async (tap) => {
                      ctx.apply(
                        await postReply(ctx.call, ctx.outingId, q.id, { kind }, tap),
                        `Reply sent about ${q.childName}.`,
                      );
                    }}
                  />
                ))}
              </div>
              {sheet && (
                <ReportSheet
                  key={sheet}
                  variant={sheet === 'saw_earlier' ? 'saw_earlier' : 'place'}
                  heading={REPLY_LABELS[sheet]}
                  onSend={(values, tap) => reply(sheet, values, tap)}
                  onCancel={() => setSheet(null)}
                />
              )}
            </div>
          )}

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

          {ctx.canAct && (
            <div className="flex flex-col gap-2">
              {showRemind &&
                (retrySeconds > 0 ? (
                  <div className="flex flex-col gap-1">
                    <GalleryButton
                      variant="quiet"
                      className="min-h-11 px-4 text-sm"
                      disabled
                      aria-describedby={`remind-hint-${q.id}`}
                    >
                      {`Remind the ${q.remindableCount} who haven't replied`}
                    </GalleryButton>
                    <p id={`remind-hint-${q.id}`} className="text-sm text-muted">
                      You can remind again in {Math.max(1, Math.ceil(retrySeconds / 60))} min
                    </p>
                  </div>
                ) : (
                  <ActionButton
                    label={`Remind the ${q.remindableCount} who haven't replied`}
                    onAct={async (tap) => {
                      ctx.apply(
                        await postReminder(ctx.call, ctx.outingId, q.id, tap),
                        'Reminder sent.',
                      );
                    }}
                  />
                ))}
              <div className="flex flex-col gap-1">
                <ActionButton
                  label="Mark as sorted"
                  disabled={!q.canMarkSorted}
                  describedBy={q.canMarkSorted ? undefined : `sorted-hint-${q.id}`}
                  onAct={close('resolved', 'Question marked as sorted.')}
                />
                {!q.canMarkSorted && (
                  <p id={`sorted-hint-${q.id}`} className="text-sm text-muted">
                    {NOT_SORTED_HINT}
                  </p>
                )}
              </div>
              {q.viewerCanCancel && (
                <div className="flex flex-wrap gap-2">
                  <ActionButton
                    label="Close without an answer"
                    onAct={close('unresolved', 'Question closed without an answer.')}
                  />
                  <ActionButton
                    label="Cancel question"
                    onAct={close('canceled', 'Question cancelled.')}
                  />
                </div>
              )}
            </div>
          )}
        </>
      )}

      <GalleryButton
        variant="quiet"
        className="min-h-11 self-start px-4 text-sm"
        aria-expanded={timeline}
        aria-controls={`timeline-${q.id}`}
        onClick={() => setTimeline((t) => !t)}
      >
        Timeline
      </GalleryButton>
      {timeline && (
        <div id={`timeline-${q.id}`}>
          <Timeline q={q} ctx={ctx} />
        </div>
      )}
    </li>
  );
}
