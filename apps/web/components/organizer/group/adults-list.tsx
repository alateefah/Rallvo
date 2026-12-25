'use client';

import { useState } from 'react';
import type { NotifyStatusValue } from '@rallvo/shared';
import { Notice } from '@/components/organizer/gallery/notice';
import { Badge } from '@/components/ui/badge';
import { useGroupAction, type GroupViewProps } from '@/lib/group-api';
import { QUIET_ACTION, ROW, SUBSECTION_TITLE, focusHeading } from './group-styles';
import { InlineConfirm } from './inline-confirm';

const STATUS_LABEL: Record<NotifyStatusValue, string> = {
  ready: 'Ready',
  not_confirmed: 'Not confirmed',
  unavailable: 'Unavailable',
};

function StatusBadge({ status }: { status: NotifyStatusValue }) {
  return <Badge variant={status === 'ready' ? 'success' : 'neutral'}>{STATUS_LABEL[status]}</Badge>;
}

/** Adults: the organizer first, then approved adults, with Remove and co-organizer controls. */
export function AdultsList({
  outingId,
  group,
  call,
  onChanged,
  youLabel = 'You (organizer)',
  selfId,
}: GroupViewProps & { youLabel?: string; selfId?: string }) {
  const { run, pending, error } = useGroupAction(outingId, call, onChanged);
  const [removingId, setRemovingId] = useState<string | null>(null);

  async function remove(memberId: string) {
    if (await run(`/members/${memberId}`, 'DELETE')) {
      setRemovingId(null);
      focusHeading('group-adults-title');
    }
  }

  const statuses = [group.organizerNotifyStatus, ...group.adults.map((a) => a.notifyStatus)];
  const count = (s: NotifyStatusValue) => statuses.filter((x) => x === s).length;

  return (
    <div className="flex flex-col gap-3">
      <h3 id="group-adults-title" tabIndex={-1} className={SUBSECTION_TITLE}>
        Adults
      </h3>
      <div className="flex flex-col gap-1 text-sm text-slate">
        <p>
          Notifications: {count('ready')} ready, {count('not_confirmed')} not confirmed,{' '}
          {count('unavailable')} unavailable.
        </p>
        <p>
          Ready means a test arrived on that person&apos;s device. It doesn&apos;t mean every
          notification will.
        </p>
      </div>
      <ul className="flex flex-col border-t border-rule">
        <li className={`${ROW} py-3 text-[15px] text-ink`}>
          <span className="flex min-w-0 items-center gap-2">
            <span className="break-words">{youLabel}</span>
            <StatusBadge status={group.organizerNotifyStatus} />
          </span>
        </li>
        {group.adults.map((adult) => (
          <li key={adult.id} className={ROW}>
            {removingId === adult.id ? (
              <div className="w-full py-2">
                <InlineConfirm
                  question={`Remove ${adult.displayName} from this group?`}
                  confirmLabel="Remove"
                  cancelLabel="Keep"
                  pending={pending}
                  onConfirm={() => remove(adult.id)}
                  returnFocusId={`remove-adult-${adult.id}`}
                  onCancel={() => setRemovingId(null)}
                />
              </div>
            ) : (
              <>
                <span className="flex min-w-0 items-center gap-2 py-3 text-[15px] text-ink">
                  <span className="break-words">{adult.displayName}</span>
                  {adult.id === selfId && <Badge variant="neutral">You</Badge>}
                  {adult.role === 'co_organizer' && <Badge variant="neutral">Co-organizer</Badge>}
                  <StatusBadge status={adult.notifyStatus} />
                </span>
                {adult.id === selfId ? null : (
                  <span className="flex flex-wrap items-center gap-x-4">
                    {group.canSetCoOrganizer &&
                      (adult.role === 'co_organizer' ? (
                        <button
                          type="button"
                          className={QUIET_ACTION}
                          disabled={pending}
                          aria-label={`Remove ${adult.displayName} as co-organizer`}
                          onClick={() => run('/co-organizer', 'PUT', { memberId: null })}
                        >
                          Remove co-organizer
                        </button>
                      ) : (
                        <button
                          type="button"
                          className={QUIET_ACTION}
                          disabled={pending}
                          aria-label={`Make ${adult.displayName} co-organizer`}
                          onClick={() => run('/co-organizer', 'PUT', { memberId: adult.id })}
                        >
                          Make co-organizer
                        </button>
                      ))}
                    {group.canManage && (
                      <button
                        type="button"
                        className={QUIET_ACTION}
                        disabled={pending}
                        id={`remove-adult-${adult.id}`}
                        aria-label={`Remove ${adult.displayName}`}
                        onClick={() => setRemovingId(adult.id)}
                      >
                        Remove
                      </button>
                    )}
                  </span>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
      {error && (
        <Notice role="alert" className="font-medium">
          {error}
        </Notice>
      )}
    </div>
  );
}
