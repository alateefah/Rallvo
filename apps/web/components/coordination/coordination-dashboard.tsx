'use client';

import { useMemo, useState } from 'react';
import type { CoordinationResponse } from '@rallvo/shared';
import { Notice } from '@/components/organizer/gallery/notice';
import { CARD_CLASS } from '@/components/organizer/gallery/gallery-classes';
import type { ApiCall } from '@/lib/coordination-api';
import { useCoordination } from '@/lib/use-coordination';
import { formatClock } from '@/lib/whereabouts';
import { ChildCard } from './child-card';
import type { CoordinationCtx } from './coordination-context';
import { QuestionCard } from './question-card';

const HEADING = 'border-b border-ink pb-3 font-home-display text-[1.375rem] font-light text-ink';
const SUBHEADING = 'text-base font-medium text-ink';

interface CoordinationDashboardProps {
  call: ApiCall;
  outingId: string;
  /** The guest page shows nothing once the outing is closed; the organizer page shows it read-only. */
  hideWhenClosed?: boolean;
}

const isUsable = (d: CoordinationResponse | null): d is CoordinationResponse =>
  !!d && !!d.viewer && Array.isArray(d.children) && Array.isArray(d.questions);

/** "Right now": where each child was last reported, and the questions about them. */
export function CoordinationDashboard({
  call,
  outingId,
  hideWhenClosed = false,
}: CoordinationDashboardProps) {
  const { data, connected, closed, lastUpdated, now, apply } = useCoordination(call, outingId);
  // A read answered group_closed / not_a_member closes the board even though `data` still says open.
  const open = isUsable(data) && data.open && !closed;
  const [announcement, setAnnouncement] = useState('');
  // `n` changes on every "Where is …?" press, so pressing it again for the same question re-opens it.
  const [focus, setFocus] = useState<{ id: string; n: number } | null>(null);

  const ctx = useMemo<CoordinationCtx | null>(
    () =>
      isUsable(data)
        ? {
            call,
            outingId,
            viewerId: data.viewer.participantId,
            now,
            canAct: open,
            apply(response, message) {
              apply(response);
              setAnnouncement(message);
            },
            openQuestion: (id) => setFocus((f) => ({ id, n: (f?.n ?? 0) + 1 })),
          }
        : null,
    [data, open, call, outingId, now, apply],
  );

  if (!isUsable(data) || !ctx) return null;
  if (hideWhenClosed && !open) return null;

  const openQuestions = data.questions.filter((q) => q.status === 'open');
  const closedQuestions = data.questions.filter((q) => q.status !== 'open');

  return (
    <section aria-labelledby="right-now-title" className={`flex flex-col gap-4 p-6 ${CARD_CLASS}`}>
      <h2 id="right-now-title" className={HEADING}>
        Right now
      </h2>
      {!connected && (
        <p role="status" className="text-sm font-medium text-coral-deep">
          No connection. {lastUpdated !== null ? `Last updated ${formatClock(lastUpdated)}.` : ''}
        </p>
      )}
      {!open && (
        <Notice role="note">Reporting is closed. You can still read what was reported.</Notice>
      )}
      <p role="status" className="sr-only">
        {announcement}
      </p>

      {openQuestions.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className={SUBHEADING}>Open questions</h3>
          <ul className="flex flex-col gap-3">
            {openQuestions.map((q) => (
              <QuestionCard
                key={q.id}
                question={q}
                ctx={ctx}
                focused={focus?.id === q.id}
                focusNonce={focus?.id === q.id ? focus.n : 0}
              />
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-col gap-1">
        <h3 className={SUBHEADING}>Children</h3>
        {data.children.length === 0 ? (
          <p className="text-sm text-muted">No children added yet.</p>
        ) : (
          <ul>
            {data.children.map((c) => (
              <ChildCard key={c.id} child={c} ctx={ctx} />
            ))}
          </ul>
        )}
        {data.children.length > 0 && (
          <p className="text-xs text-muted">Updates older than 15 min are marked out of date.</p>
        )}
      </div>

      {closedQuestions.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className={SUBHEADING}>Earlier questions</h3>
          <ul className="flex flex-col gap-3">
            {closedQuestions.map((q) => (
              <QuestionCard
                key={q.id}
                question={q}
                ctx={ctx}
                focused={focus?.id === q.id}
                focusNonce={focus?.id === q.id ? focus.n : 0}
              />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
