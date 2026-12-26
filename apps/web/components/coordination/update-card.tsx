'use client';

import { useState } from 'react';
import type { UpdateReplyKindValue, UpdateView } from '@rallvo/shared';
import { GalleryButton } from '@/components/organizer/gallery/gallery-button';
import { UPDATE_REPLY_LABELS } from '@/lib/activity-words';
import { postUpdateClose, postUpdateReply, type Tap } from '@/lib/coordination-api';
import type { OutboxItem } from '@/lib/outbox';
import { formatClock } from '@/lib/whereabouts';
import { ActionRows, type RowSpec } from './action-rows';
import type { CoordinationCtx } from './coordination-context';
import { ReportSheet, type SheetValues } from './report-sheet';
import { sendOrQueue } from './send-or-queue';

const REPLY_KINDS: UpdateReplyKindValue[] = ['in', 'not_me', 'on_my_way', 'at_meeting_point'];

interface UpdateCardProps {
  update: UpdateView;
  ctx: CoordinationCtx;
  /** With children the card lists who was asked; without, the people cards do. */
  hasChildren: boolean;
}

/** The current group update as a compact card; Reply (Open for the poster) opens its rows. */
export function UpdateCard({ update: u, ctx, hasChildren }: UpdateCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [row, setRow] = useState<string | null>(null);
  const bodyId = `update-body-${u.id}`;
  const canReply = ctx.canAct && u.viewerCanReply;
  const canClose = ctx.canAct && u.viewerCanClose;

  async function reply(kind: UpdateReplyKindValue, values: SheetValues, tap: Tap) {
    const body = { kind, ...(values.note ? { note: values.note } : {}) };
    const item: OutboxItem = {
      id: tap.clientRef,
      kind: 'update_reply',
      childId: null,
      questionId: null,
      updateId: u.id,
      body,
      tap,
      label: `${UPDATE_REPLY_LABELS[kind]} · tapped ${formatClock(tap.wall)}`,
    };
    const r = await sendOrQueue(ctx, false, item, () =>
      postUpdateReply(ctx.call, ctx.outingId, u.id, body, tap),
    );
    setRow(null);
    if (r) ctx.apply(r, 'Reply sent.');
  }

  const rows: RowSpec[] = [];
  if (canReply) {
    for (const kind of REPLY_KINDS) {
      rows.push({
        kind: 'open',
        id: kind,
        label: UPDATE_REPLY_LABELS[kind],
        content: (
          <ReportSheet
            variant="plain"
            withNote
            heading={UPDATE_REPLY_LABELS[kind]}
            onSend={(values, tap) => reply(kind, values, tap)}
            onCancel={() => setRow(null)}
          />
        ),
      });
    }
  }
  if (canClose) {
    rows.push({
      kind: 'act',
      id: 'close',
      label: 'Close update',
      onAct: async (tap) => {
        ctx.apply(await postUpdateClose(ctx.call, ctx.outingId, u.id, tap), 'Update closed.');
      },
    });
  }

  const poster = u.postedBy.participantId === ctx.viewerId ? 'You' : u.postedBy.displayName;
  const details = `${poster} · ${formatClock(Date.parse(u.at))}${u.late ? ' · Sent late' : ''} · ${u.repliedCount} of ${u.askedCount} replied`;
  const toggle = !ctx.canAct ? 'Details' : u.viewerCanReply ? 'Reply' : 'Open';

  return (
    <li
      data-testid={`update-${u.id}`}
      className="flex list-none flex-col gap-3 rounded border border-ink bg-card p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <p className="break-words text-[15px] font-medium text-ink">{u.text}</p>
          <p className="break-words text-sm text-muted">{details}</p>
        </div>
        <GalleryButton
          variant="quiet"
          className="min-h-11 px-4 text-sm"
          aria-expanded={expanded}
          aria-controls={bodyId}
          onClick={() => setExpanded((e) => !e)}
        >
          {toggle}
        </GalleryButton>
      </div>
      {expanded && (
        <div id={bodyId} className="flex flex-col gap-3">
          {hasChildren && (
            <ul className="flex flex-col gap-1.5">
              {u.asked.map((a) => (
                <li key={a.by.participantId} className="break-words text-sm text-ink-soft">
                  <span className="font-medium text-ink">
                    {a.by.participantId === ctx.viewerId ? 'You' : a.by.displayName}
                  </span>
                  {': '}
                  {a.latest ? (
                    <>
                      {UPDATE_REPLY_LABELS[a.latest.kind]} · {formatClock(Date.parse(a.latest.at))}
                      {a.latest.note && <q className="block text-muted">{a.latest.note}</q>}
                    </>
                  ) : (
                    <em className="text-slate">No reply yet</em>
                  )}
                </li>
              ))}
            </ul>
          )}
          {rows.length > 0 && (
            <ActionRows rows={rows} open={row} onOpen={setRow} idPrefix={`update-${u.id}`} />
          )}
        </div>
      )}
    </li>
  );
}
