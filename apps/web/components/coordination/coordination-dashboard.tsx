'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CoordinationResponse } from '@rallvo/shared';
import { Notice } from '@/components/organizer/gallery/notice';
import { CARD_CLASS } from '@/components/organizer/gallery/gallery-classes';
import type { ActivityEntry } from '@rallvo/shared';
import { getActivityPage, type ApiCall } from '@/lib/coordination-api';
import { useActivity, useCoordination } from '@/lib/use-coordination';
import { useOutbox } from '@/lib/use-outbox';
import { AlertCard } from './alert-card';
import { ChildPanel } from './child-panel';
import { ChildPills } from './child-pills';
import { ActivityList } from './activity-list';
import { ClosingBanner } from './closing-banner';
import type { CoordinationCtx } from './coordination-context';
import { ConnectionBanner } from './connection-banner';
import { OutboxList } from './outbox-list';
import { PeopleList } from './people-list';
import { PostUpdateRow } from './post-update-row';
import { QuestionCard } from './question-card';
import { RightNowTabs, type RightNowTab } from './right-now-tabs';
import { UpdateCard } from './update-card';

const TITLE_PREFIX = 'Urgent alert · ';
const HEADING = 'border-b border-ink pb-3 font-home-display text-[1.375rem] font-light text-ink';
const SUBHEADING = 'text-base font-medium text-ink';

interface CoordinationDashboardProps {
  call: ApiCall;
  outingId: string;
  /** The guest page shows nothing once the outing is closed; the organizer page shows it read-only. */
  hideWhenClosed?: boolean;
  /** The outing's end and time zone. In the last 30 minutes a closing banner shows above the board. */
  closing?: { endsAt: string; timeZone: string };
}

const NO_ACTIVITY: ActivityEntry[] = [];

const isUsable = (d: CoordinationResponse | null): d is CoordinationResponse =>
  !!d && !!d.viewer && Array.isArray(d.children) && Array.isArray(d.questions);

function openAlertIdFor(r: CoordinationResponse, childId: string): string | null {
  return (
    r.alerts?.find((a) => a.childId === childId && a.status === 'open')?.id ??
    r.children.find((c) => c.id === childId)?.openAlertId ??
    null
  );
}

const hasOpenAlert = (r: CoordinationResponse | null, childId: string) =>
  r !== null && openAlertIdFor(r, childId) !== null;

/** "Right now": where each child was last reported, and the questions about them. */
export function CoordinationDashboard({
  call,
  outingId,
  hideWhenClosed = false,
  closing,
}: CoordinationDashboardProps) {
  const { data, connected, closed, offline, lastUpdated, now, apply, onRead } = useCoordination(
    call,
    outingId,
  );
  // The newest response, from a read or a write. The waiting list asks it whether a child has an
  // open alert, and it is set before the list is flushed, so a fresh alert is always seen.
  const latest = useRef<CoordinationResponse | null>(null);
  const applyLatest = useCallback(
    (r: CoordinationResponse) => {
      latest.current = r;
      apply(r);
    },
    [apply],
  );
  const outbox = useOutbox(call, outingId, {
    apply: applyLatest,
    isUrgentChild: (childId) => hasOpenAlert(latest.current, childId),
  });
  const flushRef = useRef(outbox.flush);
  flushRef.current = outbox.flush;
  const [reads, setReads] = useState(0);
  // The waiting list is sent only after a read was accepted (never on mount, timers or writes).
  useEffect(
    () =>
      onRead((r) => {
        latest.current = r;
        setReads((n) => n + 1);
        flushRef.current();
      }),
    [onRead],
  );
  const [alertFocus, setAlertFocus] = useState<{ id: string; n: number } | null>(null);
  const [seenAlerts] = useState(() => new Set<string>());
  // `n` counts announcements: the region is keyed on it, so an identical text is announced again.
  const [alertAnnouncement, setAlertAnnouncement] = useState({ text: '', n: 0 });
  const anyAlertOpen = data?.alerts?.some((a) => a.status === 'open') ?? false;

  useEffect(() => {
    if (!anyAlertOpen) return;
    const original = document.title;
    if (original.startsWith(TITLE_PREFIX)) return;
    document.title = TITLE_PREFIX + original;
    return () => {
      document.title = original;
    };
  }, [anyAlertOpen]);

  useEffect(() => {
    const fresh = (data?.alerts ?? []).filter((a) => a.status === 'open' && !seenAlerts.has(a.id));
    if (fresh.length === 0) return;
    fresh.forEach((a) => seenAlerts.add(a.id));
    setAlertAnnouncement((prev) => ({
      text: fresh.map((a) => `Urgent alert: ${a.childName}.`).join(' '),
      n: prev.n + 1,
    }));
  }, [data, seenAlerts]);

  useEffect(() => {
    if (!alertFocus) return;
    document.getElementById(`alert-${alertFocus.id}`)?.scrollIntoView?.({ block: 'start' });
    document.getElementById(`alert-title-${alertFocus.id}`)?.focus();
  }, [alertFocus]);
  // A read answered group_closed / not_a_member closes the board even though `data` still says open.
  const open = isUsable(data) && data.open && !closed;
  const [announcement, setAnnouncement] = useState('');
  // The tab survives refreshes (the dashboard stays mounted), not reloads.
  const [tab, setTab] = useState<RightNowTab>('now');
  const activity = useActivity(
    data?.activity ?? NO_ACTIVITY,
    data?.activityCursor ?? null,
    (cursor) => getActivityPage(call, outingId, cursor),
  );
  // Older pages loaded with "Show earlier" are kept only until the person leaves the Activity tab.
  const resetActivity = activity.reset;
  useEffect(() => {
    if (tab !== 'activity') resetActivity();
  }, [tab, resetActivity]);
  // `n` changes on every "Where is …?" press, so pressing it again for the same question re-opens it.
  // The selected child, by id. It survives refreshes; if it disappears the first child shows.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ id: string; n: number } | null>(null);

  const ctx = useMemo<CoordinationCtx | null>(
    () =>
      isUsable(data)
        ? {
            call,
            outingId,
            viewerId: data.viewer.participantId,
            now,
            reads,
            canAct: open,
            apply(response, message) {
              applyLatest(response);
              setAnnouncement(message);
            },
            openQuestion: (id) => setFocus((f) => ({ id, n: (f?.n ?? 0) + 1 })),
            alertsEnabled: data.alertsEnabled === true,
            offline,
            openAlertId: (childId) => openAlertIdFor(data, childId),
            hasOpenAlertNow: (childId) => hasOpenAlert(latest.current, childId),
            goToAlert: (id) => setAlertFocus((f) => ({ id, n: (f?.n ?? 0) + 1 })),
            enqueue: outbox.enqueue,
          }
        : null,
    [data, open, call, outingId, now, reads, applyLatest, offline, outbox.enqueue],
  );

  if (!isUsable(data) || !ctx) return null;
  if (hideWhenClosed && !open) return null;

  const openQuestions = data.questions.filter((q) => q.status === 'open');
  const selected = data.children.find((c) => c.id === selectedId) ?? data.children[0];
  const closedQuestions = data.questions.filter((q) => q.status !== 'open');
  const alerts = data.alerts ?? [];
  const openAlerts = alerts.filter((a) => a.status === 'open');
  const closedAlerts = alerts.filter((a) => a.status !== 'open');

  return (
    <>
      {open && closing && <ClosingBanner {...closing} now={now} />}
      <section
        aria-labelledby="right-now-title"
        className={`flex flex-col gap-4 p-6 ${CARD_CLASS}`}
      >
        <h2 id="right-now-title" className={HEADING}>
          Right now
        </h2>
        <ConnectionBanner offline={offline} connected={connected} lastUpdated={lastUpdated} />
        <OutboxList outbox={outbox} />
        {!open && (
          <Notice role="note">Reporting is closed. You can still read what was reported.</Notice>
        )}
        <p role="status" className="sr-only">
          {announcement}
        </p>

        {alertAnnouncement.text && (
          <p key={alertAnnouncement.n} role="alert" className="sr-only">
            {alertAnnouncement.text}
          </p>
        )}

        {openAlerts.length > 0 && (
          <ul aria-label="Urgent alerts" className="flex flex-col gap-3">
            {openAlerts.map((a) => (
              <AlertCard key={a.id} alert={a} ctx={ctx} />
            ))}
          </ul>
        )}

        <RightNowTabs
          tab={tab}
          onTab={setTab}
          now={
            <>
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

              {data.update && (
                <ul className="flex flex-col gap-3">
                  <UpdateCard
                    key={data.update.id}
                    update={data.update}
                    ctx={ctx}
                    hasChildren={data.children.length > 0}
                  />
                </ul>
              )}

              <div className="flex flex-col gap-3">
                {!selected ? (
                  <>
                    <h3 className={SUBHEADING}>Children</h3>
                    <p className="text-sm text-muted">No children added yet.</p>
                  </>
                ) : !open ? (
                  // Read-only (ended or closed): every child's card, stacked, as before.
                  <>
                    <h3 className={SUBHEADING}>Children</h3>
                    {data.children.map((c) => (
                      <ChildPanel key={c.id} child={c} ctx={ctx} />
                    ))}
                  </>
                ) : (
                  <>
                    <ChildPills
                      items={data.children}
                      selectedId={selected.id}
                      viewerId={ctx.viewerId}
                      now={ctx.now}
                      onSelect={setSelectedId}
                    />
                    <ChildPanel key={selected.id} child={selected} ctx={ctx} />
                  </>
                )}
              </div>

              {data.children.length === 0 && (
                <PeopleList
                  people={data.people ?? []}
                  viewerId={ctx.viewerId}
                  postedAt={data.update?.at ?? null}
                />
              )}

              <PostUpdateRow ctx={ctx} />

              {closedAlerts.length > 0 && (
                <div className="flex flex-col gap-2">
                  <h3 className={SUBHEADING}>Earlier alerts</h3>
                  <ul className="flex flex-col gap-3">
                    {closedAlerts.map((a) => (
                      <AlertCard key={a.id} alert={a} ctx={ctx} />
                    ))}
                  </ul>
                </div>
              )}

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
            </>
          }
          activity={
            <ActivityList
              entries={activity.entries}
              viewerId={ctx.viewerId}
              cursor={activity.cursor}
              loading={activity.loading}
              error={activity.error}
              loadMore={activity.loadMore}
            />
          }
        />
      </section>
    </>
  );
}
