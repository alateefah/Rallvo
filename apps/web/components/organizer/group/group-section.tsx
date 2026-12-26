'use client';

import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import type { GroupResponse } from '@rallvo/shared';
import { NotificationsCard } from '@/components/notifications/notifications-card';
import { Notice } from '@/components/organizer/gallery/notice';
import { Fold } from '@/components/ui/fold';
import { useGroupState } from '@/lib/use-group-state';
import { usePolling } from '@/lib/use-polling';
import { useAuthedApi } from '@/lib/use-authed-api';
import { AdultsList } from './adults-list';
import { ChildrenSection } from './children-section';
import { InviteLinkCard } from './invite-link-card';
import { RequestsList } from './requests-list';

const POLL_MS = 10_000;

const CLOSED_LINE = {
  ended: 'This outing has ended.',
  pass_inactive: "Group setup is paused while we check this outing's payment.",
} as const;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "1 ready · 1 not confirmed": the organizer's and every adult's notification status. */
function notifyCounts(group: GroupResponse): string {
  const all = [group.organizerNotifyStatus, ...group.adults.map((a) => a.notifyStatus)];
  const n = (status: string) => all.filter((x) => x === status).length;
  return [
    [n('ready'), 'ready'],
    [n('not_confirmed'), 'not confirmed'],
    [n('unavailable'), 'unavailable'],
  ]
    .filter(([count]) => (count as number) > 0)
    .map(([count, label]) => `${count} ${label}`)
    .join(' · ');
}

interface GroupSectionProps {
  outingId: string;
  /**
   * The calmer layout while coordination is open: join requests, then `children` (the
   * dashboard), then a Notifications fold and a Group fold. Without it the section renders
   * as before.
   */
  folded?: boolean;
  children?: ReactNode;
}

/** The organizer's Group section on the outing page. Loads and refreshes the group. */
export function GroupSection({ outingId, folded = false, children }: GroupSectionProps) {
  const call = useAuthedApi();
  const fetchGroup = useCallback(
    () => call<GroupResponse>(`/outings/${outingId}/group`),
    [call, outingId],
  );
  const { group, failed, load, onChanged } = useGroupState(fetchGroup);

  useEffect(() => {
    void load();
  }, [load]);
  const closedForGood = group?.closedReason === 'unpaid' || group?.closedReason === 'ended';
  const noop = useCallback(() => undefined, []);
  usePolling(closedForGood ? noop : load, POLL_MS);

  // Arriving on "#group" (after payment, or from a link): once the group has loaded and the
  // page has its final height, bring the section into view and move focus to its heading.
  const landed = useRef(false);
  const loaded = group !== null;
  useEffect(() => {
    if (!loaded || landed.current) return;
    landed.current = true;
    if (window.location.hash !== '#group') return;
    const heading = document.getElementById('group-title');
    heading?.closest('section')?.scrollIntoView();
    heading?.focus();
  }, [loaded]);

  const props = { outingId, call, onChanged };

  if (folded) {
    const ready = group && group.closedReason !== 'unpaid';
    const adultCount = group ? group.adults.length + 1 : 0;
    const summary = group
      ? `${plural(adultCount, 'adult', 'adults')} · ${plural(group.children.length, 'child', 'children')} · invite link`
      : undefined;
    return (
      <>
        {failed && !group && (
          <Notice role="alert" className="font-medium">
            We couldn&apos;t load the group. Refresh the page to try again.
          </Notice>
        )}
        {ready && <RequestsList {...props} group={group} />}
        {children}
        {ready && group.self && group.closedReason === null && (
          <NotificationsCard
            who="organizer"
            outingId={outingId}
            self={group.self}
            onChanged={load}
            fold
            foldSummaryExtra={notifyCounts(group)}
          />
        )}
        {ready && (
          <section id="group" aria-label="Group" className="flex flex-col">
            <Fold
              title="Group"
              headingId="group-title"
              summary={summary}
              defaultOpen={group.children.length === 0 || group.adults.length === 0}
            >
              {group.closedReason && group.closedReason !== 'unpaid' && (
                <p className="text-[15px] text-slate">{CLOSED_LINE[group.closedReason]}</p>
              )}
              <InviteLinkCard {...props} group={group} />
              <AdultsList {...props} group={group} />
              <ChildrenSection {...props} group={group} />
            </Fold>
          </section>
        )}
      </>
    );
  }

  return (
    <section id="group" aria-labelledby="group-title" className="flex flex-col gap-5">
      <h2 id="group-title" tabIndex={-1} className="text-base font-medium text-ink">
        Group
      </h2>
      {failed && !group && (
        <Notice role="alert" className="font-medium">
          We couldn&apos;t load the group. Refresh the page to try again.
        </Notice>
      )}
      {group?.closedReason === 'unpaid' && (
        <p className="text-[15px] text-slate">Pay to invite adults and add children.</p>
      )}
      {group && group.closedReason !== 'unpaid' && (
        <>
          {group.closedReason && (
            <p className="text-[15px] text-slate">{CLOSED_LINE[group.closedReason]}</p>
          )}
          <InviteLinkCard {...props} group={group} />
          <RequestsList {...props} group={group} />
          {group.self && group.closedReason === null && (
            <NotificationsCard
              who="organizer"
              outingId={outingId}
              self={group.self}
              onChanged={load}
            />
          )}
          <AdultsList {...props} group={group} />
          <ChildrenSection {...props} group={group} />
        </>
      )}
    </section>
  );
}
