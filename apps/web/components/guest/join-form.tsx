'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import type { InvitePreview, JoinResponse } from '@rallvo/shared';
import { Field } from '@/components/organizer/gallery/field';
import { GalleryButton } from '@/components/organizer/gallery/gallery-button';
import { CARD_CLASS, TITLE_CLASS } from '@/components/organizer/gallery/gallery-classes';
import { Notice } from '@/components/organizer/gallery/notice';
import { TextInput } from '@/components/organizer/gallery/text-input';
import { ApiError, apiFetch } from '@/lib/api';
import { formatDateTime, timeZoneLabel } from '@/lib/outing-format';

const UNAVAILABLE = "This invite link isn't working. Ask the organizer for a new one.";
const WAITING_FULL =
  'This group has too many waiting requests right now. Ask the organizer to approve or decline them, then try again.';
const THROTTLED = 'Too many tries from this network. Wait a few minutes and try again.';
const NETWORK = "We couldn't reach Rallvo. Check your connection and try again.";
const GENERIC = 'Something went wrong. Try again.';
const DISCLOSURE =
  "What you share here, including reports about children, may appear in the organizer's end-of-outing report. Rallvo deletes the group's details 24 hours after the outing ends.";
const NAME_ERROR = 'Use 1 to 40 characters.';

type View =
  | { kind: 'loading' }
  | { kind: 'message'; text: string }
  | { kind: 'ready'; token: string; preview: InvitePreview };

function previewMessage(e: unknown): string {
  if (!(e instanceof ApiError)) return NETWORK;
  if (e.code === 'too_many_requests') return WAITING_FULL;
  if (e.status === 429) return THROTTLED;
  return e.status === 404 ? UNAVAILABLE : GENERIC;
}

function joinMessage(e: unknown): string {
  if (!(e instanceof ApiError)) return NETWORK;
  if (e.code === 'too_many_requests') return WAITING_FULL;
  if (e.status === 429) return THROTTLED;
  switch (e.code) {
    case 'invite_unavailable':
      return UNAVAILABLE;
    case 'invalid_name':
      return NAME_ERROR;
    case 'group_closed':
      return 'Group setup is closed for this outing. Ask the organizer.';
    case 'group_full':
      return 'This group is full. Ask the organizer.';
    case 'request_declined':
      return "Your request wasn't approved. Ask the organizer for a new link if you think this is a mistake.";
    default:
      return GENERIC;
  }
}

/** The invite link page: shows who invited you and when, then asks the organizer to approve you. */
export function JoinForm() {
  const router = useRouter();
  // The preview runs once; a changing router object must not restart it.
  const routerRef = useRef(router);
  routerRef.current = router;
  const [view, setView] = useState<View>({ kind: 'loading' });
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    // The token is in the fragment so it never reaches a server log.
    const token = window.location.hash.slice(1);
    if (!token) {
      setView({ kind: 'message', text: UNAVAILABLE });
      return;
    }
    let cancelled = false;
    apiFetch<InvitePreview>('/invitations/preview', {
      method: 'POST',
      body: JSON.stringify({ token }),
    })
      .then((preview) => {
        if (cancelled) return;
        if (preview.existing) routerRef.current.replace(`/g/${preview.existing.outingId}`);
        else setView({ kind: 'ready', token, preview });
      })
      .catch((e) => {
        if (!cancelled) setView({ kind: 'message', text: previewMessage(e) });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (view.kind !== 'ready') return;
    const displayName = name.trim();
    const length = [...displayName].length;
    if (length < 1 || length > 40) {
      setError(NAME_ERROR);
      return;
    }
    setError(null);
    setPending(true);
    try {
      const joined = await apiFetch<JoinResponse>('/invitations/join', {
        method: 'POST',
        body: JSON.stringify({ token: view.token, displayName }),
      });
      router.replace(`/g/${joined.outingId}`);
    } catch (e) {
      const text = joinMessage(e);
      if (text === UNAVAILABLE) setView({ kind: 'message', text });
      else setError(text);
      setPending(false);
    }
  }

  if (view.kind === 'loading') {
    return (
      <p role="status" className="px-6 py-10 text-base text-slate">
        Loading the invite
      </p>
    );
  }
  if (view.kind === 'message') {
    return (
      <div className="px-6 py-10">
        <Notice role="alert" className="font-medium">
          {view.text}
        </Notice>
      </div>
    );
  }

  const { preview } = view;
  return (
    <div className="px-6 py-10">
      <form onSubmit={onSubmit} noValidate className={`flex flex-col gap-5 p-6 ${CARD_CLASS}`}>
        <h1 className={TITLE_CLASS}>{preview.organizerName} invited you to an outing on Rallvo</h1>
        <p className="font-home-mono text-[13px] text-slate">
          {formatDateTime(preview.startsAt, preview.timeZone)} to{' '}
          {formatDateTime(preview.endsAt, preview.timeZone)} ({timeZoneLabel(preview.timeZone)})
        </p>
        <Field
          id="join-name"
          label="Your name"
          hint="So the organizer recognises you. No email or phone needed."
          hintId="join-name-hint"
        >
          <TextInput
            id="join-name"
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={
              error ? 'join-error join-name-hint join-disclosure' : 'join-name-hint join-disclosure'
            }
          />
        </Field>
        <p id="join-disclosure" className="text-[13px] text-muted">
          {DISCLOSURE}
        </p>
        {error && (
          <Notice role="alert" id="join-error" className="font-medium">
            {error}
          </Notice>
        )}
        <GalleryButton type="submit" disabled={pending}>
          Ask to join
        </GalleryButton>
      </form>
    </div>
  );
}
