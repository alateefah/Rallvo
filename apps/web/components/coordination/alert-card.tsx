'use client';

import { useEffect, useState } from 'react';
import type { AlertResponseKindValue, AlertTimelineEntry, AlertView } from '@rallvo/shared';
import { GalleryButton } from '@/components/organizer/gallery/gallery-button';
import {
  ALERT_RESPONSE_LABELS,
  alertCountsLine,
  alertOutcomeLine,
  alertPersonLine,
  lastSeenLine,
  notificationLabel,
} from '@/lib/coordination';
import { postAlertClose, postAlertResponse, type Tap } from '@/lib/coordination-api';
import { formatAgo, formatClock } from '@/lib/whereabouts';
import { ActionRows, type RowSpec } from './action-rows';
import type { CoordinationCtx } from './coordination-context';
import { ReportSheet, type SheetValues } from './report-sheet';
import { UrgentHelp } from './urgent-help';

const REUNION_HINT = "Tap I'm with them when the child is with you.";
const DIRECT = ['acknowledge', 'checking'] as const;
const SHEETS = ['can_see', 'saw_earlier', 'with_child'] as const;

function timelineText(entry: AlertTimelineEntry, ctx: CoordinationCtx): string {
  const who = entry.by.participantId === ctx.viewerId ? 'You' : entry.by.displayName;
  const ago = formatAgo(Date.parse(entry.at), ctx.now);
  switch (entry.kind) {
    case 'raised':
      return `${who} raised the alert${entry.note ? `: “${entry.note}”` : ''} · ${ago}`;
    case 'response':
      // The person line already ends with its age.
      return alertPersonLine(
        { by: entry.by, latest: entry.response, notification: null },
        ctx.viewerId,
        ctx.now,
      );
    case 'closed':
      return `${alertOutcomeLine({ status: entry.outcome, reunitedWith: entry.reunitedWith })} · ${who} · ${ago}`;
  }
}

function raisedLine(a: AlertView, ctx: CoordinationCtx): string {
  const who = a.raisedBy.participantId === ctx.viewerId ? 'you' : a.raisedBy.displayName;
  let line = `Raised by ${who} · ${formatClock(Date.parse(a.at))}`;
  if (a.late) {
    line += ` · Sent late: tapped ${formatClock(Date.parse(a.at))}, arrived ${formatClock(Date.parse(a.receivedAt))}`;
  }
  return line;
}

/** An urgent alert: the high-contrast card for an open one, a collapsed line once closed. */
export function AlertCard({ alert: a, ctx }: { alert: AlertView; ctx: CoordinationCtx }) {
  const open = a.status === 'open';
  const [expanded, setExpanded] = useState(false);
  const [row, setRow] = useState<string | null>(null);
  const [sentKind, setSentKind] = useState<string | null>(null);
  const prefix = `alert-${a.id}`;

  // The next refresh shows the response in the counts, so the "Sent" line goes.
  useEffect(() => setSentKind(null), [ctx.reads]);

  async function respond(kind: AlertResponseKindValue, values: SheetValues, tap: Tap) {
    const r = await postAlertResponse(ctx.call, ctx.outingId, a.id, { kind, ...values }, tap);
    setRow(null);
    ctx.apply(r, `Response sent about ${a.childName}.`);
  }
  const close =
    (outcome: 'reunited' | 'mistaken' | 'unresolved', message: string) => async (tap: Tap) => {
      ctx.apply(await postAlertClose(ctx.call, ctx.outingId, a.id, outcome, tap), message);
    };

  const sheetRow = (kind: (typeof SHEETS)[number]): RowSpec => ({
    kind: 'open',
    id: kind,
    label: ALERT_RESPONSE_LABELS[kind],
    content: (
      <ReportSheet
        variant={kind === 'saw_earlier' ? 'saw_earlier' : 'place'}
        heading={ALERT_RESPONSE_LABELS[kind]}
        urgent
        onSend={(values, tap) => respond(kind, values, tap)}
        onCancel={() => setRow(null)}
      />
    ),
  });

  const rows: RowSpec[] = [];
  if (open && ctx.canAct) {
    for (const kind of DIRECT) {
      rows.push({
        kind: 'act',
        id: kind,
        label: ALERT_RESPONSE_LABELS[kind],
        urgent: true,
        sent: sentKind === kind,
        onDone: () => setSentKind(kind),
        onAct: async (tap) => {
          ctx.apply(
            await postAlertResponse(ctx.call, ctx.outingId, a.id, { kind }, tap),
            `Response sent about ${a.childName}.`,
          );
        },
      });
    }
    rows.push(...SHEETS.map(sheetRow));
    rows.push({
      kind: 'open',
      id: 'staff_contacted',
      label: ALERT_RESPONSE_LABELS.staff_contacted,
      content: (
        <ReportSheet
          variant="staff"
          heading={ALERT_RESPONSE_LABELS.staff_contacted}
          urgent
          onSend={(values, tap) => respond('staff_contacted', values, tap)}
          onCancel={() => setRow(null)}
        />
      ),
    });
  }
  // Closing stays available on a read-only board (the outing has ended): an open alert is never stuck.
  if (open && ctx.canCloseAlerts) {
    rows.push({
      kind: 'act',
      id: 'reunited',
      label: 'Confirm in-person reunion',
      urgent: true,
      disabled: !a.canConfirmReunion,
      hint: a.canConfirmReunion || !ctx.canAct ? undefined : REUNION_HINT,
      onAct: close('reunited', `Reunion confirmed for ${a.childName}.`),
    });
    if (a.viewerCanClose) {
      rows.push(
        {
          kind: 'act',
          id: 'mistaken',
          label: 'Close: raised by mistake',
          urgent: true,
          onAct: close('mistaken', 'Alert closed: raised by mistake.'),
        },
        {
          kind: 'act',
          id: 'unresolved',
          label: 'Close without resolving',
          urgent: true,
          onAct: close('unresolved', 'Alert closed without resolving.'),
        },
      );
    }
  }
  rows.push({
    kind: 'open',
    id: 'timeline',
    label: 'Timeline',
    content: (
      <ol className="flex flex-col gap-1 px-3 pb-4 pt-1">
        {a.timeline.map((entry, i) => (
          <li key={i} className="break-words text-sm text-ink-soft">
            {timelineText(entry, ctx)}
          </li>
        ))}
      </ol>
    ),
  });

  const details = (
    <>
      <p className="text-sm text-ink-soft">{alertCountsLine(a)}</p>
      <ul className="flex flex-col gap-1.5">
        {a.people.map((p) => (
          <li key={p.by.participantId} className="break-words text-sm text-ink-soft">
            {alertPersonLine(p, ctx.viewerId, ctx.now)}
            {p.notification && (
              <span className="block text-muted">
                {notificationLabel(p.notification.state, p.notification.at)}
              </span>
            )}
          </li>
        ))}
      </ul>
    </>
  );

  return (
    <li
      id={`alert-${a.id}`}
      data-testid={`alert-${a.id}`}
      aria-labelledby={`alert-title-${a.id}`}
      className={`flex flex-col gap-3 rounded p-4 ${
        open ? 'border-2 border-coral-ink bg-card' : 'border border-rule bg-sand'
      }`}
    >
      <h3
        id={`alert-title-${a.id}`}
        tabIndex={-1}
        className={`break-words font-home-display text-2xl font-light leading-tight ${
          open ? 'text-coral-deep' : 'text-ink'
        }`}
      >
        Urgent alert: {a.childName}
      </h3>
      {open ? (
        <>
          <p className="text-sm text-ink-soft">{raisedLine(a, ctx)}</p>
          {a.note && (
            <blockquote className="break-words border-l-2 border-rule pl-3 text-[15px] text-ink-soft">
              {a.note}
            </blockquote>
          )}
          <p className="text-sm text-ink">{lastSeenLine(a.lastSeen, ctx.now)}</p>
          <UrgentHelp />
          {details}
          <ActionRows rows={rows} open={row} onOpen={setRow} idPrefix={prefix} />
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <p className="text-sm font-medium text-ink">{alertOutcomeLine(a)}</p>
            <GalleryButton
              variant="quiet"
              className="min-h-11 px-4 text-sm"
              aria-expanded={expanded}
              aria-controls={`${prefix}-details`}
              onClick={() => setExpanded((e) => !e)}
            >
              Details
            </GalleryButton>
          </div>
          {expanded && (
            <div id={`${prefix}-details`} className="flex flex-col gap-3">
              <p className="text-sm text-ink-soft">{raisedLine(a, ctx)}</p>
              {a.note && <p className="break-words text-sm text-ink-soft">{a.note}</p>}
              {details}
              <ActionRows rows={rows} open={row} onOpen={setRow} idPrefix={prefix} />
            </div>
          )}
        </>
      )}
    </li>
  );
}
