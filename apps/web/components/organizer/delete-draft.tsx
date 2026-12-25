'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { OutingResponse } from '@rallvo/shared';
import { Notice } from '@/components/organizer/gallery/notice';
import { ApiError } from '@/lib/api';
import { useAuthedApi } from '@/lib/use-authed-api';

const NOT_DELETABLE = "This outing can't be deleted now. Refresh to see its latest status.";
const SIGNED_OUT = "You've been signed out. Sign in again to continue.";
const GENERIC = 'Something went wrong. Try again.';
const NETWORK = "We couldn't reach Rallvo. Check your connection and try again.";
const quiet = 'inline-flex min-h-11 items-center text-sm font-medium underline';

function deleteErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return NETWORK;
  if (error.status === 401) return SIGNED_OUT;
  if (error.code === 'outing_not_deletable' || error.code === 'payment_pending')
    return NOT_DELETABLE;
  if (error.status === 404) return "We couldn't find this outing. Go back to My outings.";
  return GENERIC;
}

/** A quiet "Delete draft" action with an inline confirm step. Shown only for a plain unpaid draft. */
export function DeleteDraft({ outing }: { outing: OutingResponse }) {
  const router = useRouter();
  const call = useAuthedApi();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirmRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (confirming) confirmRef.current?.focus();
  }, [confirming]);

  const deletable =
    outing.status === 'draft' &&
    !outing.hasEntitlement &&
    !outing.underReview &&
    !outing.hasOpenCheckout;
  if (!deletable) return null;

  function keep() {
    if (pending) return;
    setConfirming(false);
    // Return focus to the control that opened the confirm step.
    setTimeout(() => triggerRef.current?.focus(), 0);
  }

  async function remove() {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      await call(`/outings/${outing.id}`, { method: 'DELETE' });
      router.push('/outings');
    } catch (e) {
      setError(deleteErrorMessage(e));
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      {confirming ? (
        <div
          ref={confirmRef}
          role="group"
          aria-labelledby="delete-draft-question"
          tabIndex={-1}
          onKeyDown={(e) => e.key === 'Escape' && keep()}
          className="flex w-full flex-col gap-2 rounded-sm border border-rule bg-card p-4"
        >
          <p id="delete-draft-question" className="text-sm font-medium text-ink">
            Delete this draft? This can&apos;t be undone.
          </p>
          <div className="flex flex-wrap gap-x-5">
            <button
              type="button"
              onClick={remove}
              disabled={pending}
              className={`${quiet} text-coral-deep disabled:opacity-60`}
            >
              {pending ? 'Deleting…' : 'Delete draft'}
            </button>
            <button type="button" onClick={keep} disabled={pending} className={quiet}>
              Keep it
            </button>
          </div>
        </div>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          onClick={() => {
            setError(null);
            setConfirming(true);
          }}
          className={`${quiet} text-coral-deep`}
        >
          Delete draft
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
