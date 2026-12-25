'use client';

import { useEffect, useRef, useState } from 'react';
import { Field } from '@/components/organizer/gallery/field';
import { GalleryButton } from '@/components/organizer/gallery/gallery-button';
import { Notice } from '@/components/organizer/gallery/notice';
import { TextInput } from '@/components/organizer/gallery/text-input';
import { useGroupAction, type GroupViewProps } from '@/lib/group-api';
import { QUIET_ACTION, SUBSECTION_TITLE, focusHeading } from './group-styles';
import { InlineConfirm } from './inline-confirm';

const COPIED_MS = 3000;

/** Invite adults: the link, Copy, Share, Make a new link, Turn off link. */
export function InviteLinkCard({ outingId, group, call, onChanged }: GroupViewProps) {
  const { run, pending, error } = useGroupAction(outingId, call, onChanged);
  const [confirming, setConfirming] = useState<'new' | 'off' | null>(null);
  const [copyError, setCopyError] = useState(false);
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // navigator is not available while rendering on the server.
  useEffect(() => {
    setCanShare(typeof navigator.share === 'function');
    return () => clearTimeout(copiedTimer.current);
  }, []);

  if (!group.open || !group.canManage) return null;

  const invitation = group.invitation;
  const url = invitation ? `${window.location.origin}/join#${invitation.token}` : '';

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      setCopyError(true); // The link is in the field, so it can still be copied by hand.
      return;
    }
    setCopyError(false);
    setCopied(true);
    clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(false), COPIED_MS);
  }

  async function share() {
    try {
      await navigator.share({
        // Fixed on purpose: the outing name can contain a child's name.
        title: 'Join an outing on Rallvo',
        url,
      });
    } catch {
      // Closing the share sheet rejects; nothing to report.
    }
  }

  async function confirm() {
    const ok = await (confirming === 'off'
      ? run('/invitation', 'DELETE')
      : run('/invitation', 'POST'));
    if (ok) {
      setConfirming(null);
      focusHeading('group-invite-title');
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <h3 id="group-invite-title" tabIndex={-1} className={SUBSECTION_TITLE}>
        Invite adults
      </h3>
      {invitation ? (
        <>
          <Field
            id="invite-link"
            label="Invite link"
            hint="Anyone with this link can ask to join. You approve each person."
          >
            <TextInput
              id="invite-link"
              readOnly
              value={url}
              onFocus={(e) => e.currentTarget.select()}
            />
          </Field>
          <div className="flex flex-wrap items-center gap-3">
            <GalleryButton onClick={copy}>Copy link</GalleryButton>
            {canShare && (
              <GalleryButton variant="quiet" onClick={share}>
                Share
              </GalleryButton>
            )}
            {copied && (
              <span role="status" className="text-sm font-medium text-teal-deep">
                Link copied
              </span>
            )}
          </div>
          {confirming ? (
            <InlineConfirm
              question={
                confirming === 'new'
                  ? 'The old link will stop working and its waiting requests will be declined.'
                  : 'The link will stop working and its waiting requests will be declined.'
              }
              confirmLabel={confirming === 'new' ? 'Make new link' : 'Turn off link'}
              cancelLabel={confirming === 'new' ? 'Keep the old link' : 'Keep the link'}
              pending={pending}
              returnFocusId={confirming === 'new' ? 'new-link' : 'turn-off-link'}
              onConfirm={confirm}
              onCancel={() => setConfirming(null)}
            />
          ) : (
            <div className="flex flex-wrap gap-x-5">
              <button
                type="button"
                id="new-link"
                className={QUIET_ACTION}
                disabled={pending}
                onClick={() => setConfirming('new')}
              >
                Make a new link
              </button>
              <button
                type="button"
                id="turn-off-link"
                className={QUIET_ACTION}
                disabled={pending}
                onClick={() => setConfirming('off')}
              >
                Turn off link
              </button>
            </div>
          )}
        </>
      ) : (
        <GalleryButton
          className="self-start"
          disabled={pending}
          onClick={() => run('/invitation', 'POST')}
        >
          Create invite link
        </GalleryButton>
      )}
      {copyError && (
        <Notice role="alert" className="font-medium">
          We couldn&apos;t copy the link. Select it and copy it yourself.
        </Notice>
      )}
      {error && (
        <Notice role="alert" className="font-medium">
          {error}
        </Notice>
      )}
    </div>
  );
}
