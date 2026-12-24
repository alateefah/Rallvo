'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiError, apiFetch } from '@/lib/api';

type VerifyResult = { nameRequired: true } | { organizer: unknown };
type Step = 'verifying' | 'name' | 'expired' | 'error';

const GENERIC_ERROR = 'Something went wrong. Try again.';
const linkClass = 'inline-flex min-h-11 items-center text-sm font-bold underline';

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
        <h1 className="text-[30px] font-bold leading-9">This link has expired.</h1>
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
        <Alert role="alert">{GENERIC_ERROR}</Alert>
        <Button type="button" onClick={retry}>
          Try again
        </Button>
        <Link href="/sign-in" className={linkClass}>
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmitName} noValidate className="flex flex-col gap-[18px] px-6 py-10">
      <p className="text-[13px] font-bold text-teal-deep">✓ Email confirmed</p>
      <h1 className="text-[30px] font-bold leading-9">Welcome to Rallvo</h1>
      <p className="text-base leading-6 text-slate">
        One last thing: what should the adults in your outings see as your name?
      </p>
      <div className="flex flex-col gap-2">
        <Label htmlFor="name">Your name</Label>
        <Input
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
      </div>
      {nameError && (
        <Alert id="name-error" role="alert">
          {nameError}
        </Alert>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? 'Continuing…' : 'Continue'}
      </Button>
      <p className="text-[13px] leading-5 text-slate">
        Returning organizers skip this step and go straight to their outings.
      </p>
    </form>
  );
}
