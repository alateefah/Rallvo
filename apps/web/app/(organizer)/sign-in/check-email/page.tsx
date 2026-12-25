'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { GalleryButton } from '@/components/organizer/gallery/gallery-button';
import { TITLE_CLASS } from '@/components/organizer/gallery/gallery-classes';
import { Notice } from '@/components/organizer/gallery/notice';
import { GALLERY_LINK } from '@/components/landing/home-styles';

import { recallSignInEmail, requestSignInLink, signInErrorMessage } from '@/lib/signin-email';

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
    } catch (e) {
      setNotice({ kind: 'alert', text: signInErrorMessage(e) });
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
      <h1 className={TITLE_CLASS}>Check your email</h1>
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
      <div className="flex flex-col gap-2 rounded-sm bg-sand p-4 text-sm leading-[21px] text-slate">
        <p className="font-medium text-ink">Nothing arrived?</p>
        <p>Check spam, then request a new link. Open it on this device to stay signed in here.</p>
      </div>
      {/* Always mounted, so screen readers announce the text when it changes. */}
      <div role="status">
        {notice?.kind === 'status' && <Notice variant="success">{notice.text}</Notice>}
      </div>
      {notice?.kind === 'alert' && <Notice role="alert">{notice.text}</Notice>}
      <GalleryButton type="button" variant="quiet" disabled={pending} onClick={resend}>
        {pending ? 'Sending…' : 'Send a new link'}
      </GalleryButton>
      <Link
        href="/sign-in"
        className={`inline-flex min-h-11 items-center text-sm font-medium ${GALLERY_LINK}`}
      >
        Use a different email
      </Link>
    </div>
  );
}
