'use client';

import { useState } from 'react';
import { GalleryButton } from '@/components/organizer/gallery/gallery-button';
import { Notice } from '@/components/organizer/gallery/notice';
import { useGroupAction, type GroupViewProps } from '@/lib/group-api';
import { formatAsked } from '@/lib/relative-time';
import { QUIET_ACTION, ROW, SUBSECTION_TITLE, focusHeading } from './group-styles';
import { InlineConfirm } from './inline-confirm';

/** Waiting for approval: each request with Approve and Decline, and Decline all for two or more. */
export function RequestsList({ outingId, group, call, onChanged }: GroupViewProps) {
  const { run, pending, error } = useGroupAction(outingId, call, onChanged);
  const [confirmingAll, setConfirmingAll] = useState(false);

  if (!group.open || !group.canManage || group.requests.length === 0) return null;
  const now = Date.now();

  async function declineAll() {
    if (await run('/requests/decline-all', 'POST')) {
      setConfirmingAll(false);
      focusHeading('group-requests-title');
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <h3 id="group-requests-title" tabIndex={-1} className={SUBSECTION_TITLE}>
        Waiting for approval
      </h3>
      <p className="text-sm text-slate">
        Only approve people you recognise. If you&apos;re not sure, check with them outside Rallvo.
      </p>
      <ul className="flex flex-col border-t border-rule">
        {group.requests.map((request) => (
          <li key={request.id} className={ROW}>
            <div className="flex min-w-0 flex-col py-2">
              <span className="break-words text-[15px] text-ink">{request.displayName}</span>
              <span className="font-home-mono text-[13px] text-muted">
                {formatAsked(request.requestedAt, now)}
              </span>
              {request.sameNameAsOther && (
                <span className="text-[13px] text-coral-deep">Another adult uses this name</span>
              )}
            </div>
            <div className="flex items-center gap-x-4">
              <GalleryButton
                className="min-h-11 px-4"
                disabled={pending}
                aria-label={`Approve ${request.displayName}`}
                onClick={async () => {
                  if (await run(`/members/${request.id}/approve`, 'POST'))
                    focusHeading('group-requests-title');
                }}
              >
                Approve
              </GalleryButton>
              <button
                type="button"
                className={QUIET_ACTION}
                disabled={pending}
                aria-label={`Decline ${request.displayName}`}
                onClick={async () => {
                  if (await run(`/members/${request.id}/decline`, 'POST'))
                    focusHeading('group-requests-title');
                }}
              >
                Decline
              </button>
            </div>
          </li>
        ))}
      </ul>
      {group.requests.length >= 2 &&
        (confirmingAll ? (
          <InlineConfirm
            question="Decline all waiting requests?"
            confirmLabel="Decline all"
            cancelLabel="Keep them waiting"
            pending={pending}
            onConfirm={declineAll}
            returnFocusId="decline-all"
            onCancel={() => setConfirmingAll(false)}
          />
        ) : (
          <button
            type="button"
            id="decline-all"
            className={`${QUIET_ACTION} self-start`}
            disabled={pending}
            onClick={() => setConfirmingAll(true)}
          >
            Decline all
          </button>
        ))}
      {error && (
        <Notice role="alert" className="font-medium">
          {error}
        </Notice>
      )}
    </div>
  );
}
