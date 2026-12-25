'use client';

import { useState } from 'react';
import type { ChildStatus, ReportKindValue } from '@rallvo/shared';
import { BADGE } from '@/components/demo/demo-badges';
import { ClockIcon } from '@/components/icons';
import { GalleryButton } from '@/components/organizer/gallery/gallery-button';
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
import { ActionButton } from './action-button';
import type { CoordinationCtx } from './coordination-context';
import { ReportSheet, type SheetValues } from './report-sheet';

const BADGE_BASE = 'inline-block rounded px-2 py-1 font-home-sans text-xs font-medium';
const SHEET_KINDS = ['with_me', 'can_see', 'saw_earlier'] as const;

type Sheet = (typeof SHEET_KINDS)[number] | 'question' | null;

export function ChildCard({ child, ctx }: { child: ChildStatus; ctx: CoordinationCtx }) {
  const [more, setMore] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);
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
  const detailsId = `child-more-${child.id}`;

  async function report(kind: ReportKindValue, values: SheetValues, tap: Tap) {
    const r = await postReport(ctx.call, ctx.outingId, { childId: child.id, kind, ...values }, tap);
    setSheet(null);
    ctx.apply(r, `Update sent for ${child.name}.`);
  }

  async function ask(values: SheetValues, tap: Tap) {
    const r = await postQuestion(ctx.call, ctx.outingId, { childId: child.id, ...values }, tap);
    setSheet(null);
    ctx.apply(r, `Question sent about ${child.name}.`);
    const opened = r.children.find((c) => c.id === child.id)?.openQuestionId;
    if (opened) ctx.openQuestion(opened);
  }

  return (
    <li
      data-testid={`child-${child.id}`}
      className={
        stale
          ? 'mt-2 flex flex-col gap-2 rounded border border-dashed border-stale-border bg-stale-tint p-3'
          : 'flex flex-col gap-2 border-b border-rule py-4 last:border-b-0'
      }
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="break-words font-home-display text-3xl font-light leading-tight text-ink">
          {child.name}
        </span>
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

      {ctx.canAct && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            {SHEET_KINDS.map((kind) => (
              <GalleryButton
                key={kind}
                variant="quiet"
                className="min-h-11 px-4 text-sm"
                onClick={() => setSheet(sheet === kind ? null : kind)}
              >
                {REPORT_LABELS[kind]}
              </GalleryButton>
            ))}
            {child.viewerCanEndClaim && (
              <ActionButton
                label={REPORT_LABELS.no_longer}
                onAct={async (tap) => {
                  const r = await postReport(
                    ctx.call,
                    ctx.outingId,
                    { childId: child.id, kind: 'no_longer' },
                    tap,
                  );
                  ctx.apply(r, `Update sent for ${child.name}.`);
                }}
              />
            )}
            {child.openQuestionId ? (
              <GalleryButton
                variant="quiet"
                className="min-h-11 px-4 text-sm"
                onClick={() => ctx.openQuestion(child.openQuestionId as string)}
              >
                Where is {child.name}?
              </GalleryButton>
            ) : (
              <GalleryButton
                variant="quiet"
                className="min-h-11 px-4 text-sm"
                onClick={() => setSheet(sheet === 'question' ? null : 'question')}
              >
                Where is {child.name}?
              </GalleryButton>
            )}
          </div>
          {sheet === 'question' && (
            <ReportSheet
              variant="question"
              heading={`Where is ${child.name}?`}
              onSend={ask}
              onCancel={() => setSheet(null)}
            />
          )}
          {sheet && sheet !== 'question' && (
            <ReportSheet
              key={sheet}
              variant={sheet === 'saw_earlier' ? 'saw_earlier' : 'place'}
              heading={REPORT_LABELS[sheet]}
              onSend={(values, tap) => report(sheet, values, tap)}
              onCancel={() => setSheet(null)}
            />
          )}
        </div>
      )}

      <GalleryButton
        variant="quiet"
        className="min-h-11 self-start px-4 text-sm"
        aria-expanded={more}
        aria-controls={detailsId}
        onClick={() => setMore((m) => !m)}
      >
        More
      </GalleryButton>

      {more && (
        <div id={detailsId} className="flex flex-col gap-1">
          <h4 className="text-sm font-medium text-ink">Recent reports</h4>
          {child.recent.length === 0 ? (
            <p className="text-sm text-muted">No reports yet.</p>
          ) : (
            child.recent.map((s) => (
              <p key={s.id} className="break-words text-sm text-ink-soft">
                {statementLine(s, child.name, ctx.viewerId, ctx.now)}
              </p>
            ))
          )}
        </div>
      )}
    </li>
  );
}
