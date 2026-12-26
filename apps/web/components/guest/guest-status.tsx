'use client';

import { useCallback, useEffect, useState } from 'react';
import type { GroupResponse, GuestOutingResponse } from '@rallvo/shared';
import { CARD_CLASS, TITLE_CLASS } from '@/components/organizer/gallery/gallery-classes';
import { GalleryButton } from '@/components/organizer/gallery/gallery-button';
import { Notice } from '@/components/organizer/gallery/notice';
import { InlineConfirm } from '@/components/organizer/group/inline-confirm';
import { ApiError, apiFetch } from '@/lib/api';
import { useGroupState } from '@/lib/use-group-state';
import { usePolling } from '@/lib/use-polling';
import { GuestGroup } from './guest-group';

const PENDING_POLL_MS = 5_000;
const POLL_MS = 10_000;

const NOT_IN_GROUP =
  "You're not in this group on this device. Open the invite link to ask to join.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NONE = { none: true } as const;
type GuestState = GuestOutingResponse | typeof NONE;

const NETWORK = "We couldn't reach Rallvo. Check your connection and try again.";

function Message({ children }: { children: string }) {
  return (
    <div className="px-6 py-10">
      <h1 className={`p-6 text-base font-normal leading-6 text-ink ${CARD_CLASS}`}>{children}</h1>
    </div>
  );
}

/** `/g/<outingId>`: this device's status in the group, then the group once approved. */
export function GuestStatus({ outingId }: { outingId: string }) {
  const fetchGuest = useCallback(async (): Promise<GuestState> => {
    // The id comes from the URL: anything that is not a UUID is not a group on this device.
    if (!UUID.test(outingId)) return NONE;
    try {
      return await apiFetch<GuestOutingResponse>(`/guest/outings/${encodeURIComponent(outingId)}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return NONE;
      throw e;
    }
  }, [outingId]);
  const { group: state, failed, load, onChanged } = useGroupState<GuestState>(fetchGuest);
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  useEffect(() => {
    void load();
  }, [load]);

  const status = state && !('none' in state) ? state.me.status : null;
  const settled =
    state !== null &&
    (state === NONE ||
      ('closedReason' in state && state.closedReason === 'ended') ||
      status === 'declined' ||
      status === 'removed' ||
      status === 'left');
  const noop = useCallback(() => undefined, []);
  usePolling(settled ? noop : load, status === 'pending' ? PENDING_POLL_MS : POLL_MS);

  const onManageChanged = useCallback(
    (manage: GroupResponse) => {
      if (state && !('none' in state)) onChanged({ ...state, manage });
    },
    [state, onChanged],
  );

  async function leave() {
    setLeaving(true);
    setLeaveError(null);
    try {
      await apiFetch<void>(`/guest/outings/${encodeURIComponent(outingId)}/leave`, {
        method: 'POST',
      });
      onChanged(NONE);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) onChanged(NONE);
      else setLeaveError(e instanceof ApiError ? 'Something went wrong. Try again.' : NETWORK);
    } finally {
      setLeaving(false);
    }
  }

  if (!state) {
    return failed ? (
      <div className="px-6 py-10">
        <Notice role="alert" className="font-medium">
          We couldn&apos;t load this page. Refresh to try again.
        </Notice>
      </div>
    ) : (
      <p role="status" className="px-6 py-10 text-base text-slate">
        Loading
      </p>
    );
  }
  if ('none' in state) return <Message>{NOT_IN_GROUP}</Message>;

  if (state.closedReason === 'ended')
    return <Message>This outing has ended. The group is closed.</Message>;
  if (state.closedReason) return <Message>This group isn&apos;t available right now.</Message>;

  switch (state.me.status) {
    case 'pending':
      return (
        <div className="px-6 py-10">
          <section className={`flex flex-col gap-3 p-6 ${CARD_CLASS}`}>
            <h1 className={TITLE_CLASS}>Waiting for {state.organizerName} to approve you</h1>
            <p className="text-base text-slate">You asked as {state.me.displayName}.</p>
            {leaveError && (
              <Notice role="alert" className="font-medium">
                {leaveError}
              </Notice>
            )}
            {confirmingCancel ? (
              <InlineConfirm
                question="Cancel your request to join?"
                confirmLabel="Cancel request"
                cancelLabel="Keep waiting"
                pending={leaving}
                onConfirm={leave}
                returnFocusId="cancel-request"
                onCancel={() => setConfirmingCancel(false)}
              />
            ) : (
              <GalleryButton
                id="cancel-request"
                variant="quiet"
                className="self-start"
                onClick={() => setConfirmingCancel(true)}
              >
                Cancel request
              </GalleryButton>
            )}
          </section>
        </div>
      );
    case 'declined':
      return (
        <Message>
          Your request wasn&apos;t approved. If you think this is a mistake, contact the organizer.
        </Message>
      );
    case 'removed':
      return <Message>You&apos;re no longer in this group.</Message>;
    case 'left':
      return <Message>{NOT_IN_GROUP}</Message>;
    default:
      return (
        <GuestGroup
          outingId={outingId}
          data={state}
          leaving={leaving}
          leaveError={leaveError}
          onLeave={leave}
          onManageChanged={onManageChanged}
          onRefresh={load}
        />
      );
  }
}
