'use client';

import { useState } from 'react';
import { AGE_RANGES } from '@rallvo/shared';
import type { GroupResponse, GuestOutingResponse } from '@rallvo/shared';
import { CoordinationDashboard } from '@/components/coordination/coordination-dashboard';
import { NotificationsCard } from '@/components/notifications/notifications-card';
import { CARD_CLASS, TITLE_CLASS } from '@/components/organizer/gallery/gallery-classes';
import { GalleryButton } from '@/components/organizer/gallery/gallery-button';
import { Notice } from '@/components/organizer/gallery/notice';
import { AdultsList } from '@/components/organizer/group/adults-list';
import { SUBSECTION_TITLE } from '@/components/organizer/group/group-styles';
import { InlineConfirm } from '@/components/organizer/group/inline-confirm';
import { InviteLinkCard } from '@/components/organizer/group/invite-link-card';
import { RequestsList } from '@/components/organizer/group/requests-list';
import { Badge } from '@/components/ui/badge';
import { Fold } from '@/components/ui/fold';
import { ApiError, apiFetch } from '@/lib/api';
import type { ApiCall } from '@/lib/group-api';
import { formatRange, timeZoneLabel } from '@/lib/outing-format';

/**
 * A co-organizer's calls. A guest has no organizer session, so a 401 must not read as
 * "signed out": it becomes a plain failure and the generic message shows.
 */
const guestCall: ApiCall = async (path, init) => {
  try {
    return await apiFetch(path, init);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      throw new ApiError(500, e.message, e.code, e.field);
    }
    throw e;
  }
};

interface GuestGroupProps {
  outingId: string;
  data: GuestOutingResponse;
  leaving: boolean;
  leaveError: string | null;
  onLeave: () => void;
  /** Takes the fresh management group a co-organizer's write returned. */
  onManageChanged: (group: GroupResponse) => void;
  /** Refetches this page's data (used after a notification set-up step). */
  onRefresh: () => void;
}

/** The approved guest's view: the outing, the adults, the children, and Leave group. */
export function GuestGroup({
  outingId,
  data,
  leaving,
  leaveError,
  onLeave,
  onManageChanged,
  onRefresh,
}: GuestGroupProps) {
  const [confirming, setConfirming] = useState(false);
  const { outing, manage } = data;
  if (!outing) return null;
  const adults = data.adults ?? [];
  const children = data.children ?? [];
  const adultCount = adults.length + 1; // the organizer is in the group too
  const props = manage
    ? { outingId, group: manage, call: guestCall, onChanged: onManageChanged }
    : null;

  return (
    <div className="flex flex-col gap-6 px-6 py-10">
      <section
        aria-labelledby="guest-outing-title"
        className={`flex flex-col gap-2 p-6 ${CARD_CLASS}`}
      >
        <h1 id="guest-outing-title" className={TITLE_CLASS}>
          {outing.name}
        </h1>
        <p className="font-home-mono text-[13px] text-slate">
          {formatRange(outing.startsAt, outing.endsAt, outing.timeZone)} ·{' '}
          {timeZoneLabel(outing.timeZone)}
        </p>
      </section>

      {props && <RequestsList {...props} />}

      {/* Right after the outing title (h1 first). */}
      <CoordinationDashboard
        call={apiFetch}
        outingId={outingId}
        hideWhenClosed
        closing={{ endsAt: outing.endsAt, timeZone: outing.timeZone }}
      />

      {data.notifications && (
        <NotificationsCard
          who="guest"
          outingId={outingId}
          self={data.notifications}
          onChanged={onRefresh}
          fold
        />
      )}

      <section aria-label="Group">
        <Fold
          title="Group"
          headingId="group-title"
          summary={`${adultCount} ${adultCount === 1 ? 'adult' : 'adults'} · ${children.length} ${children.length === 1 ? 'child' : 'children'}${props ? ' · invite link' : ''}`}
          defaultOpen={children.length === 0}
        >
          {props ? (
            <>
              <InviteLinkCard {...props} />
              <AdultsList
                {...props}
                selfId={data.me.memberId}
                youLabel={`${data.organizerName} (organizer)`}
              />
            </>
          ) : (
            <div className="flex flex-col gap-3">
              <h3 className={SUBSECTION_TITLE}>Adults</h3>
              <ul className="flex flex-col border-t border-rule">
                <li className="border-b border-rule py-3 text-[15px] text-ink">
                  {data.organizerName} (organizer)
                </li>
                {adults.map((adult) => (
                  <li
                    key={adult.id}
                    className="flex flex-wrap items-center gap-2 border-b border-rule py-3 text-[15px] text-ink"
                  >
                    <span className="break-words">{adult.displayName}</span>
                    {adult.id === data.me.memberId && <Badge variant="neutral">You</Badge>}
                    {adult.role === 'co_organizer' && <Badge variant="neutral">Co-organizer</Badge>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-col gap-3">
            <h3 className={SUBSECTION_TITLE}>Children</h3>
            {children.length === 0 ? (
              <p className="text-sm text-slate">No children added yet.</p>
            ) : (
              <ul className="flex flex-col border-t border-rule">
                {children.map((child) => (
                  <li
                    key={child.id}
                    className="flex flex-wrap items-center gap-2 border-b border-rule py-3"
                  >
                    <span className="break-words font-home-display text-lg font-light text-ink">
                      {child.name}
                    </span>
                    {child.ageRange && (
                      <span className="rounded bg-teal-tint px-2 py-0.5 font-home-mono text-[13px] text-teal-deep">
                        {AGE_RANGES.find((r) => r.value === child.ageRange)?.label}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {leaveError && (
            <Notice role="alert" className="font-medium">
              {leaveError}
            </Notice>
          )}
          {confirming ? (
            <InlineConfirm
              question="Leave this group?"
              confirmLabel="Leave"
              cancelLabel="Stay"
              pending={leaving}
              onConfirm={onLeave}
              returnFocusId="leave-group"
              onCancel={() => setConfirming(false)}
            />
          ) : (
            <GalleryButton
              id="leave-group"
              variant="quiet"
              className="self-start"
              onClick={() => setConfirming(true)}
            >
              Leave group
            </GalleryButton>
          )}
        </Fold>
      </section>
    </div>
  );
}
