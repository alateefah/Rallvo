'use client';

import { useState } from 'react';
import type { ChildStatus, ReportKindValue } from '@rallvo/shared';
import { BADGE } from '@/components/demo/demo-badges';
import { ClockIcon } from '@/components/icons';
import {
  REPORT_LABELS,
  alsoStatements,
  badgeStatement,
  badgeText,
  displayState,
  statementLine,
  tone,
} from '@/lib/coordination';
import { postQuestion, postReport, type Tap } from '@/lib/coordination-api';
import type { OutboxItem } from '@/lib/outbox';
import { formatClock } from '@/lib/whereabouts';
import { ActionRows, type RowSpec } from './action-rows';
import type { CoordinationCtx } from './coordination-context';
import { RaiseAlertForm } from './raise-alert-form';
import { ReportSheet, type SheetValues } from './report-sheet';
import { sendOrQueue } from './send-or-queue';

const BADGE_BASE = 'inline-block rounded px-2 py-1 font-home-sans text-xs font-medium';
const RECENT_MAX = 10;

/** The selected child's card: badge, report line, "Also" lines, then the actions as rows. */
export function ChildPanel({ child, ctx }: { child: ChildStatus; ctx: CoordinationCtx }) {
  const [open, setOpen] = useState<string | null>(null);
  const state = displayState(child, ctx.now);
  const stale = state === 'stale';
  const badge = badgeText(child, ctx.viewerId, ctx.now);
  // The line describes the same statement as the badge. Unclaimed with no statement means only
  // adults who left reported: no line then (Recent reports still lists them).
  const about = badgeStatement(child, ctx.now);
  const line = about
    ? statementLine(about, child.name, ctx.viewerId, ctx.now)
    : state === 'none'
      ? `Nobody has reported on ${child.name} yet`
      : null;
  const also = alsoStatements(child, about);
  const alsoLines = also.first ? [also.first, ...also.others] : also.others;
  const prefix = `child-${child.id}`;
  const alertId = ctx.openAlertId(child.id);
  // A report about a child with an open alert is urgent: it is never put on the waiting list.
  const urgent = alertId !== null;

  async function report(kind: ReportKindValue, values: SheetValues, tap: Tap) {
    const body = { childId: child.id, kind, ...values };
    const item: OutboxItem = {
      id: tap.clientRef,
      kind: 'report',
      childId: child.id,
      questionId: null,
      body,
      tap,
      label: `${REPORT_LABELS[kind]} · ${child.name} · tapped ${formatClock(tap.wall)}`,
    };
    const r = await sendOrQueue(ctx, urgent, item, () =>
      postReport(ctx.call, ctx.outingId, body, tap),
    );
    setOpen(null);
    if (r) ctx.apply(r, `Update sent for ${child.name}.`);
  }

  async function ask(values: SheetValues, tap: Tap) {
    const r = await postQuestion(ctx.call, ctx.outingId, { childId: child.id, ...values }, tap);
    setOpen(null);
    ctx.apply(r, `Question sent about ${child.name}.`);
    const opened = r.children.find((c) => c.id === child.id)?.openQuestionId;
    if (opened) ctx.openQuestion(opened);
  }

  const reportRow = (kind: 'with_me' | 'can_see' | 'saw_earlier', note?: string): RowSpec => ({
    kind: 'open',
    id: kind,
    label: REPORT_LABELS[kind],
    content: (
      <ReportSheet
        variant={kind === 'saw_earlier' ? 'saw_earlier' : 'place'}
        heading={REPORT_LABELS[kind]}
        note={note}
        urgent={urgent}
        onSend={(values, tap) => report(kind, values, tap)}
        onCancel={() => setOpen(null)}
      />
    ),
  });

  const recentRow: RowSpec = {
    kind: 'open',
    id: 'recent',
    label: 'Recent reports',
    content: (
      <div className="flex flex-col gap-1 px-3 pb-4 pt-1">
        <h4 className="text-sm font-medium text-ink">Recent reports</h4>
        {child.recent.length === 0 ? (
          <p className="text-sm text-muted">No reports yet.</p>
        ) : (
          child.recent.slice(0, RECENT_MAX).map((s) => (
            <p key={s.id} className="break-words text-sm text-ink-soft">
              {statementLine(s, child.name, ctx.viewerId, ctx.now)}
            </p>
          ))
        )}
      </div>
    ),
  };

  const alertRow: RowSpec[] = alertId
    ? [
        {
          kind: 'go',
          id: 'alert',
          label: 'Go to the urgent alert',
          urgent: true,
          onGo: () => ctx.goToAlert(alertId),
        },
      ]
    : ctx.alertsEnabled
      ? [
          {
            kind: 'open',
            id: 'urgent',
            label: 'Urgent alert',
            urgent: true,
            content: (
              <RaiseAlertForm
                childId={child.id}
                childName={child.name}
                ctx={ctx}
                onCancel={() => setOpen(null)}
                onDone={() => setOpen(null)}
              />
            ),
          },
        ]
      : [];

  const askLabel = `Ask: where is ${child.name}?`;
  const rows: RowSpec[] = ctx.canAct
    ? [
        reportRow('with_me', 'It goes out of date after 15 minutes.'),
        reportRow('can_see'),
        reportRow('saw_earlier'),
        ...(child.viewerCanEndClaim
          ? [
              {
                kind: 'open' as const,
                id: 'no_longer',
                label: REPORT_LABELS.no_longer,
                content: (
                  <ReportSheet
                    variant="plain"
                    heading={REPORT_LABELS.no_longer}
                    urgent={urgent}
                    onSend={(values, tap) => report('no_longer', values, tap)}
                    onCancel={() => setOpen(null)}
                  />
                ),
              },
            ]
          : []),
        child.openQuestionId
          ? {
              kind: 'go' as const,
              id: 'ask',
              label: askLabel,
              onGo: () => ctx.openQuestion(child.openQuestionId as string),
            }
          : {
              kind: 'open' as const,
              id: 'ask',
              label: askLabel,
              content: (
                <ReportSheet
                  variant="question"
                  heading={`Where is ${child.name}?`}
                  note="Everyone else in the group is asked and gets a notification."
                  onSend={ask}
                  onCancel={() => setOpen(null)}
                />
              ),
            },
        recentRow,
        ...alertRow,
      ]
    : [recentRow];

  return (
    <div
      data-testid={`child-${child.id}`}
      className={
        stale
          ? 'flex flex-col gap-2 rounded border border-dashed border-stale-border bg-stale-tint p-4'
          : 'flex flex-col gap-2 rounded border border-rule bg-sand/40 p-4'
      }
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="break-words font-home-display text-3xl font-light leading-tight text-ink">
          {child.name}
        </h3>
        {stale ? (
          <span
            data-testid={`status-${child.id}`}
            className={`inline-flex items-center gap-1 font-home-mono text-[0.8125rem] ${BADGE.stale}`}
          >
            <ClockIcon aria-hidden="true" className="h-4 w-4" />
            <span aria-hidden="true">{badge}</span>
            <span className="sr-only">Out of date</span>
          </span>
        ) : (
          <span
            data-testid={`status-${child.id}`}
            className={`${BADGE_BASE} ${BADGE[tone(state)]}`}
          >
            {badge}
          </span>
        )}
      </div>
      {line !== null && (
        <p className={`break-words text-sm ${stale ? 'text-stale' : 'text-ink-soft'}`}>
          {line}
          {stale && ' Ask for an update.'}
        </p>
      )}
      {alsoLines.map((s) => (
        <p key={s.id} className="break-words text-sm text-muted">
          Also: {statementLine(s, child.name, ctx.viewerId, ctx.now)}
        </p>
      ))}
      {also.more > 0 && <p className="text-sm text-muted">and {also.more} more</p>}
      <ActionRows rows={rows} open={open} onOpen={setOpen} idPrefix={prefix} />
    </div>
  );
}
