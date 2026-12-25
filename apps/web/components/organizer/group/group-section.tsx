'use client';

import { useCallback, useEffect, useRef } from 'react';
import type { GroupResponse } from '@rallvo/shared';
import { NotificationsCard } from '@/components/notifications/notifications-card';
import { Notice } from '@/components/organizer/gallery/notice';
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

/** The organizer's Group section on the outing page. Loads and refreshes the group. */
export function GroupSection({ outingId }: { outingId: string }) {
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
