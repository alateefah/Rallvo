'use client';

import { useState } from 'react';
import { Notice } from '@/components/organizer/gallery/notice';
import { DANGER_ACTION } from '@/components/organizer/group/group-styles';
import { InlineConfirm } from '@/components/organizer/group/inline-confirm';
import type { ApiCall } from '@/lib/group-api';
import { deleteReport, reportActionErrorMessage } from '@/lib/report-api';

const QUESTION =
  "This deletes the report and the outing's group details now. Downloaded copies aren't affected.";

/** "Delete report now": a row that opens in place, then deletes and calls `onDeleted`. */
export function DeleteReportRow({
  outingId,
  call,
  onDeleted,
}: {
  outingId: string;
  call: ApiCall;
  onDeleted: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      await deleteReport(call, outingId);
      onDeleted();
    } catch (e) {
      setError(reportActionErrorMessage(e));
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      {confirming ? (
        <InlineConfirm
          question={QUESTION}
          confirmLabel="Delete now"
          cancelLabel="Cancel"
          pending={pending}
          onConfirm={remove}
          returnFocusId="delete-report"
          onCancel={() => setConfirming(false)}
        />
      ) : (
        <button
          id="delete-report"
          type="button"
          className={DANGER_ACTION}
          onClick={() => {
            setError(null);
            setConfirming(true);
          }}
        >
          Delete report now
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
