'use client';

import { useEffect, useRef, useState } from 'react';
import { GalleryButton } from '@/components/organizer/gallery/gallery-button';
import { Notice } from '@/components/organizer/gallery/notice';
import { isAnsweredError, newTap, type Tap } from '@/lib/coordination-api';
import type { GalleryButtonVariant } from '@/components/organizer/gallery/types';

const NOT_SENT = 'Not sent. Try again.';

interface ActionButtonProps {
  label: string;
  /** Does the write. Throw (reject) to show a failure. */
  onAct: (tap: Tap) => Promise<void>;
  variant?: GalleryButtonVariant;
  disabled?: boolean;
  className?: string;
  /** Id of a hint that explains the button, e.g. why it is disabled. */
  describedBy?: string;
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
}: ActionButtonProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
    } catch (e) {
      if (isAnsweredError(e)) {
        tap.current = null;
        if (alive.current) setError(e.message);
      } else if (alive.current) {
        setError(NOT_SENT);
      }
    } finally {
      if (alive.current) setPending(false);
    }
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
      {error && (
        <Notice role="alert" className="font-medium">
          {error}
        </Notice>
      )}
    </div>
  );
}
