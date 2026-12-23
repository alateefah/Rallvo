'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { EMAIL_PATTERN, rememberSignInEmail, requestSignInLink } from '@/lib/signin-email';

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
    } catch {
      setError("We couldn't reach Rallvo. Check your connection and try again.");
      setPending(false);
      return;
    }
    rememberSignInEmail(trimmed);
    router.push('/sign-in/check-email');
  }

  return (
    <div className="flex flex-1 flex-col">
      <form onSubmit={onSubmit} noValidate className="flex flex-1 flex-col gap-5 px-6 py-10">
        <p className="eyebrow text-coral-ink">For organizers</p>
        <h1 className="text-[30px] font-bold leading-9">Sign in to plan an outing</h1>
        <p className="text-base leading-6 text-slate">
          We&apos;ll email you a sign-in link. No password needed.
        </p>
        <div className="flex flex-col gap-2">
          <Label htmlFor="email">Email</Label>
          <Input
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
        </div>
        {error && (
          <Alert id="email-error" role="alert">
            {error}
          </Alert>
        )}
        <Button type="submit" disabled={pending}>
          {pending ? 'Sending…' : 'Email me a sign-in link'}
        </Button>
        <p className="text-[13px] leading-5 text-slate">
          Only the organizer who pays needs an account. Other adults join from an invitation,
          without signing up.
        </p>
      </form>
      <p className="px-6 py-5 text-[13px] text-slate">
        Trouble signing in?{' '}
        <a
          className="inline-flex min-h-11 items-center font-bold underline"
          href="mailto:hello@rallvo.com"
        >
          hello@rallvo.com
        </a>
      </p>
    </div>
  );
}
