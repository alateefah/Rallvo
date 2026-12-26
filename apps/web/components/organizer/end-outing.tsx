'use client';

import { useState } from 'react';
import type { OutingResponse } from '@rallvo/shared';
import { Notice } from '@/components/organizer/gallery/notice';
import { DANGER_ACTION } from '@/components/organizer/group/group-styles';
import { InlineConfirm } from '@/components/organizer/group/inline-confirm';
import { ApiError } from '@/lib/api';
import { endErrorMessage, endOuting } from '@/lib/report-api';
import type { ApiCall } from '@/lib/group-api';
import { canEndOutingNow } from '@/lib/outing-state';

const QUESTION =
  "Ending closes the group for everyone now. Open alerts and questions are recorded as unresolved. You can't reopen or extend it.";

/**
 * "End outing now": a row that opens in place. Shown only while the outing is under way with a
 * valid pass. Calls `onEnded` with the updated outing after the API accepts the end.
 */
export function EndOuting({
  outing,
  call,
  onEnded,
  onStale,
}: {
  outing: OutingResponse;
  call: ApiCall;
  onEnded: (outing: OutingResponse) => void;
  /** Called when the API says the outing is no longer active, so the page can refresh. */
  onStale?: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!canEndOutingNow(outing)) return null;

  async function end() {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const ended = await endOuting(call, outing.id);
      setPending(false);
      onEnded(ended);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'outing_not_active') onStale?.();
      setError(endErrorMessage(e));
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      {confirming ? (
        <InlineConfirm
          question={QUESTION}
          confirmLabel="End outing"
          cancelLabel="Cancel"
          pending={pending}
          onConfirm={end}
          returnFocusId="end-outing"
          onCancel={() => setConfirming(false)}
        />
      ) : (
        <button
          id="end-outing"
          type="button"
          className={DANGER_ACTION}
          onClick={() => {
            setError(null);
            setConfirming(true);
          }}
        >
          End outing now
        </button>
      )}
      {error && (
        <Notice role="alert" className="w-full font-medium">
          {error}
        </Notice>
      )}
    </div>
  );
}
