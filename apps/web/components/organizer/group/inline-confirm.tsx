'use client';

import { useEffect, useId, useRef } from 'react';
import { DANGER_ACTION, QUIET_ACTION } from './group-styles';

interface InlineConfirmProps {
  question: string;
  confirmLabel: string;
  cancelLabel: string;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  /** Id of the control that opened this confirm; it gets focus back on cancel. */
  returnFocusId?: string;
}

/**
 * An inline "are you sure" step. Takes focus when it opens, cancels on Escape, and hands focus
 * back to the control that opened it when cancelled. Same pattern as the delete-draft confirm.
 */
export function InlineConfirm({
  question,
  confirmLabel,
  cancelLabel,
  pending,
  onConfirm,
  onCancel,
  returnFocusId,
}: InlineConfirmProps) {
  const ref = useRef<HTMLDivElement>(null);
  const questionId = useId();

  useEffect(() => {
    ref.current?.focus();
  }, []);

  function cancel() {
    if (pending) return;
    onCancel();
    // The opener is re-rendered when the confirm closes, so look it up after that.
    if (returnFocusId) setTimeout(() => document.getElementById(returnFocusId)?.focus(), 0);
  }

  return (
    <div
      ref={ref}
      role="group"
      aria-labelledby={questionId}
      tabIndex={-1}
      onKeyDown={(e) => e.key === 'Escape' && cancel()}
      className="flex w-full flex-col gap-1 rounded-sm border border-rule bg-card p-4"
    >
      <p id={questionId} className="text-sm font-medium text-ink">
        {question}
      </p>
      <div className="flex flex-wrap gap-x-5">
        <button type="button" onClick={onConfirm} disabled={pending} className={DANGER_ACTION}>
          {confirmLabel}
        </button>
        <button type="button" onClick={cancel} disabled={pending} className={QUIET_ACTION}>
          {cancelLabel}
        </button>
      </div>
    </div>
  );
}
