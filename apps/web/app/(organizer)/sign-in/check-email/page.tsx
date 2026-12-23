'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { recallSignInEmail, requestSignInLink } from '@/lib/signin-email';

export default function CheckEmailPage() {
  const [email, setEmail] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'status' | 'alert'; text: string } | null>(null);

  useEffect(() => setEmail(recallSignInEmail()), []);

  async function resend() {
    if (!email) {
      setNotice({ kind: 'alert', text: 'Use a different email to request a new link.' });
      return;
    }
    setPending(true);
    setNotice(null);
    try {
      await requestSignInLink(email);
      setNotice({ kind: 'status', text: 'A new link is on its way.' });
    } catch {
      setNotice({
        kind: 'alert',
        text: "We couldn't reach Rallvo. Check your connection and try again.",
      });
    }
    setPending(false);
  }

  return (
    <div className="flex flex-col gap-5 px-6 py-14">
      <div className="grid h-14 w-14 place-items-center rounded-full bg-teal-tint text-teal-deep">
        <svg
          aria-hidden="true"
          width="28"
          height="28"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="M3 7l9 6 9-6" />
        </svg>
      </div>
      <h1 className="text-[30px] font-bold leading-9">Check your email</h1>
      <p className="text-base leading-6 text-slate">
        {email ? (
          <>
            If <strong className="text-ink">{email}</strong> can sign in
          </>
        ) : (
          'If that address can sign in'
        )}
        , a link is on its way. It works once and expires in 15 minutes.
      </p>
      <div className="flex flex-col gap-2 rounded-[14px] border border-line-soft bg-white p-4 text-sm leading-[21px] text-slate">
        <p className="font-bold text-ink">Nothing arrived?</p>
        <p>Check spam, then request a new link. Open it on this device to stay signed in here.</p>
      </div>
      {/* Always mounted, so screen readers announce the text when it changes. */}
      <div role="status">
        {notice?.kind === 'status' && <Alert variant="success">{notice.text}</Alert>}
      </div>
      {notice?.kind === 'alert' && <Alert role="alert">{notice.text}</Alert>}
      <Button type="button" variant="outline" disabled={pending} onClick={resend}>
        {pending ? 'Sending…' : 'Send a new link'}
      </Button>
      <Link
        href="/sign-in"
        className="inline-flex min-h-11 items-center text-sm font-bold underline"
      >
        Use a different email
      </Link>
    </div>
  );
}
