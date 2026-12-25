'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Field } from '@/components/organizer/gallery/field';
import { GalleryButton } from '@/components/organizer/gallery/gallery-button';
import { CARD_CLASS, TITLE_CLASS } from '@/components/organizer/gallery/gallery-classes';
import { Notice } from '@/components/organizer/gallery/notice';
import { TextInput } from '@/components/organizer/gallery/text-input';
import { GALLERY_LINK } from '@/components/landing/home-styles';

import {
  EMAIL_PATTERN,
  rememberSignInEmail,
  requestSignInLink,
  signInErrorMessage,
} from '@/lib/signin-email';

export default function SignInPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = email.trim();
    if (!EMAIL_PATTERN.test(trimmed)) {
      setError('Enter a valid email address, like you@example.com.');
      return;
    }
    setError(null);
    setPending(true);
    try {
      await requestSignInLink(trimmed);
    } catch (e) {
      setError(signInErrorMessage(e));
      setPending(false);
      return;
    }
    rememberSignInEmail(trimmed);
    router.push('/sign-in/check-email');
  }

  return (
    <div className="flex flex-1 flex-col px-6 py-10">
      <form onSubmit={onSubmit} noValidate className={`flex flex-col gap-5 p-6 ${CARD_CLASS}`}>
        <h1 className={TITLE_CLASS}>Sign in to plan an outing</h1>
        <p className="text-base leading-6 text-slate">
          We&apos;ll email you a sign-in link. No password needed.
        </p>
        <Field id="email" label="Email">
          <TextInput
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'email-error' : undefined}
          />
        </Field>
        {error && (
          <Notice id="email-error" role="alert">
            {error}
          </Notice>
        )}
        <GalleryButton type="submit" disabled={pending}>
          {pending ? 'Sending…' : 'Email me a sign-in link'}
        </GalleryButton>
        <p className="text-[13px] leading-5 text-slate">
          Only the organizer who pays needs an account. Other adults join from an invitation,
          without signing up.
        </p>
      </form>
      <p className="py-5 text-[13px] text-slate">
        Trouble signing in?{' '}
        <a
          className={`inline-flex min-h-11 items-center font-medium ${GALLERY_LINK}`}
          href="mailto:hello@rallvo.com"
        >
          hello@rallvo.com
        </a>
      </p>
    </div>
  );
}
