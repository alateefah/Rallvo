'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Field } from '@/components/organizer/gallery/field';
import { GalleryButton } from '@/components/organizer/gallery/gallery-button';
import { CARD_CLASS, TITLE_CLASS } from '@/components/organizer/gallery/gallery-classes';
import { Notice } from '@/components/organizer/gallery/notice';
import { TextInput } from '@/components/organizer/gallery/text-input';
import { GALLERY_LINK } from '@/components/landing/home-styles';

import { ApiError, apiFetch } from '@/lib/api';

type VerifyResult = { nameRequired: true } | { organizer: unknown };
type Step = 'verifying' | 'name' | 'expired' | 'error';

const GENERIC_ERROR = 'Something went wrong. Try again.';
const linkClass = `inline-flex min-h-11 items-center text-sm font-medium ${GALLERY_LINK}`;

export default function VerifyPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>('verifying');
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // The ref survives StrictMode's double effect, so the token is read and posted exactly once.
  const token = useRef<string | null>(null);
  const started = useRef(false);

  async function verify(body: { token: string; name?: string }): Promise<Step | 'done'> {
    try {
      const result = await apiFetch<VerifyResult>('/auth/verify', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      if ('nameRequired' in result) return 'name';
      router.replace('/outings');
      return 'done';
    } catch (error) {
      return error instanceof ApiError && error.status === 400 ? 'expired' : 'error';
    }
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // The token lives in the hash so it never reaches a server log or a Referer header.
    token.current = new URLSearchParams(window.location.hash.slice(1)).get('token');
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    if (!token.current) {
      setStep('expired');
      return;
    }
    verify({ token: token.current }).then((next) => next !== 'done' && setStep(next));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The hash is already cleared, so a retry reuses the token held in the ref.
  async function retry() {
    if (!token.current) return setStep('expired');
    setStep('verifying');
    const next = await verify({ token: token.current });
    if (next !== 'done') setStep(next);
  }

  async function onSubmitName(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 60) {
      setNameError('Enter your name, up to 60 characters.');
      return;
    }
    if (!token.current) return;
    setNameError(null);
    setPending(true);
    const next = await verify({ token: token.current, name: trimmed });
    if (next === 'done') return;
    setPending(false);
    if (next === 'expired') setStep('expired');
    else if (next === 'error') setNameError(GENERIC_ERROR);
  }

  if (step === 'verifying') {
    return (
      <p role="status" className="px-6 py-10 text-base text-slate">
        Signing you in…
      </p>
    );
  }

  if (step === 'expired') {
    return (
      <div className="flex flex-col gap-4 px-6 py-10">
        <h1 className={TITLE_CLASS}>This link has expired.</h1>
        <p className="text-sm leading-[21px] text-slate">Links work once and last 15 minutes.</p>
        <Link href="/sign-in" className={linkClass}>
          Request a new link
        </Link>
      </div>
    );
  }

  if (step === 'error') {
    return (
      <div className="flex flex-col gap-4 px-6 py-10">
        <Notice role="alert">{GENERIC_ERROR}</Notice>
        <GalleryButton type="button" onClick={retry}>
          Try again
        </GalleryButton>
        <Link href="/sign-in" className={linkClass}>
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="px-6 py-10">
      <form
        onSubmit={onSubmitName}
        noValidate
        className={`flex flex-col gap-[18px] p-6 ${CARD_CLASS}`}
      >
        <p className="flex items-center gap-1.5 text-[13px] font-medium text-teal-deep">
          <svg
            aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
          Email confirmed
        </p>
        <h1 className={TITLE_CLASS}>Welcome to Rallvo</h1>
        <p className="text-base leading-6 text-slate">
          One last thing: what should the adults in your outings see as your name?
        </p>
        <Field id="name" label="Your name">
          <TextInput
            id="name"
            name="name"
            type="text"
            autoComplete="given-name"
            placeholder="e.g. Priya"
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={nameError ? true : undefined}
            aria-describedby={nameError ? 'name-error' : undefined}
          />
        </Field>
        {nameError && (
          <Notice id="name-error" role="alert">
            {nameError}
          </Notice>
        )}
        <GalleryButton type="submit" disabled={pending}>
          {pending ? 'Continuing…' : 'Continue'}
        </GalleryButton>
        <p className="text-[13px] leading-5 text-slate">
          Returning organizers skip this step and go straight to their outings.
        </p>
      </form>
    </div>
  );
}
