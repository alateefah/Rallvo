'use client';

import { useEffect, useRef, useState } from 'react';
import { GalleryButton } from '@/components/organizer/gallery/gallery-button';
import { Notice } from '@/components/organizer/gallery/notice';
import { ROW_CLASS } from './row-class';
import { UrgentHelp } from './urgent-help';
import { isAnsweredError, newTap, type Tap } from '@/lib/coordination-api';
import type { GalleryButtonVariant } from '@/components/organizer/gallery/types';

const NOT_SENT = 'Not sent. Try again.';
/** Answered errors where trying again can succeed (later, or after another tap). */
const RETRYABLE_CODES = new Set(['too_many_alerts', 'too_many_actions', 'not_reunited_yet']);
export const URGENT_NOT_SENT = 'Not sent.';
export const URGENT_RAISE_NOT_SENT = "Not sent. Your alert didn't reach Rallvo.";

interface ActionButtonProps {
  label: string;
  /** Does the write. Throw (reject) to show a failure. */
  onAct: (tap: Tap) => Promise<void>;
  variant?: GalleryButtonVariant;
  disabled?: boolean;
  className?: string;
  /** Id of a hint that explains the button, e.g. why it is disabled. */
  describedBy?: string;
  /** Renders as a 48 px list row (see ActionRows) instead of a button. */
  asRow?: boolean;
  /** Muted line under the row, e.g. why it is disabled. */
  hint?: string;
  hintId?: string;
  /** The row reads "Sent: <label> · just now" while true. The parent owns and clears it. */
  sent?: boolean;
  /** Called after a successful write. */
  onDone?: () => void;
  /**
   * An urgent write (an alert, or a report or reply about a child with an open alert): a failure
   * shows the guidance and a "Try again" button, and it is never put on the waiting list.
   */
  urgent?: boolean;
  /** The urgent write is raising the alert: the failure says the alert didn't reach Rallvo. */
  raise?: boolean;
}

interface Failure {
  message: string;
  /** Show the guidance and "Try again" (urgent writes only). */
  help: boolean;
  /** Show "Try again": the result is unknown, or a retry can succeed later. */
  retry: boolean;
}

/**
 * A button that makes one write. A failed write shows "Not sent. Try again." and the next
 * press reuses the same tap (same `clientRef`), so a retry cannot be counted twice. This
 * covers network errors, 408 and every 5xx. An answer from the API (409, 429, ...) shows its
 * message instead and starts a new tap.
 */
export function ActionButton({
  label,
  onAct,
  variant = 'quiet',
  disabled,
  className,
  describedBy,
  asRow = false,
  hint,
  hintId,
  sent = false,
  onDone,
  urgent = false,
  raise = false,
}: ActionButtonProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Failure | null>(null);
  const tap = useRef<Tap | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  async function press() {
    if (pending) return;
    tap.current ??= newTap();
    setPending(true);
    setError(null);
    try {
      await onAct(tap.current);
      tap.current = null;
      if (alive.current) onDone?.();
    } catch (e) {
      if (isAnsweredError(e)) {
        tap.current = null;
        if (alive.current)
          setError({
            message: e.message,
            help: urgent,
            retry: urgent && RETRYABLE_CODES.has(e.code ?? ''),
          });
      } else if (alive.current) {
        setError(
          urgent
            ? { message: raise ? URGENT_RAISE_NOT_SENT : URGENT_NOT_SENT, help: true, retry: true }
            : { message: NOT_SENT, help: false, retry: false },
        );
      }
    } finally {
      if (alive.current) setPending(false);
    }
  }

  const failure = error && (
    <Notice role="alert" className={`font-medium ${asRow ? 'mx-3 mb-3' : ''}`}>
      <p>{error.message}</p>
      {error.help && <UrgentHelp className="mt-2 font-normal" />}
      {error.retry && (
        <GalleryButton
          variant="quiet"
          className="mt-3 min-h-11 px-4 text-sm"
          disabled={pending}
          onClick={press}
        >
          Try again
        </GalleryButton>
      )}
    </Notice>
  );

  if (asRow) {
    return (
      <div className="flex flex-col">
        <button
          type="button"
          className={`${ROW_CLASS} disabled:text-muted`}
          disabled={disabled || pending}
          aria-describedby={describedBy}
          onClick={press}
        >
          <span>{sent ? `Sent: ${label} · just now` : label}</span>
        </button>
        {hint && (
          <p id={hintId} className="px-3 pb-3 text-sm text-muted">
            {hint}
          </p>
        )}
        {failure}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      <GalleryButton
        variant={variant}
        className={`min-h-11 px-4 text-sm ${className ?? ''}`}
        disabled={disabled || pending}
        aria-describedby={describedBy}
        onClick={press}
      >
        {label}
      </GalleryButton>
      {failure}
    </div>
  );
}
