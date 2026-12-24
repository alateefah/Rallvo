'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CONTACT_LIMITS } from '@rallvo/shared';
import {
  GALLERY_BUTTON_PRIMARY,
  GALLERY_FOCUS,
  GALLERY_LINK,
} from '@/components/landing/home-styles';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { submitContactRequest } from '@/lib/contact-api';
import {
  validateContact,
  type ContactErrors,
  type ContactField,
  type ContactInput,
} from '@/lib/contact-validation';

const FIELD_ORDER: ContactField[] = ['name', 'email', 'organisation', 'message'];
const EMPTY: ContactInput = { name: '', email: '', organisation: '', message: '', website: '' };

const ERROR_CLASS = 'mt-2 rounded bg-coral-tint px-3 py-2 text-sm text-coral-deep';
const FIELD_CLASS = `rounded-none border-0 border-b border-line bg-transparent px-0 text-ink hover:border-ink focus-visible:border-ink placeholder:text-muted aria-[invalid=true]:border-coral-deep disabled:opacity-50 ${GALLERY_FOCUS}`;
const TEXTAREA_CLASS = `min-h-28 w-full py-3 text-base ${FIELD_CLASS}`;
const LABEL_CLASS = 'text-sm font-medium text-ink';

function FailedLine() {
  return (
    <>
      That didn&apos;t go through. Try again, or email{' '}
      <a href="mailto:hello@rallvo.com" className={GALLERY_LINK}>
        hello@rallvo.com
      </a>
      .
    </>
  );
}

function RateLimitedLine() {
  return (
    <>
      Too many messages. Please email{' '}
      <a href="mailto:hello@rallvo.com" className={GALLERY_LINK}>
        hello@rallvo.com
      </a>{' '}
      instead.
    </>
  );
}

export function ContactForm({ apiUrl }: { apiUrl: string }) {
  const [values, setValues] = useState<ContactInput>(EMPTY);
  const [errors, setErrors] = useState<ContactErrors>({});
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState<'failed' | 'rate_limited' | null>(null);
  const [sent, setSent] = useState<{ name: string; email: string } | null>(null);
  const inFlight = useRef(false);
  // Focus is requested through state so it runs after the render that shows its target.
  const [focusRequest, setFocusRequest] = useState<{ id: string } | null>(null);

  useEffect(() => {
    if (focusRequest) document.getElementById(focusRequest.id)?.focus();
  }, [focusRequest]);

  const set = (key: keyof ContactInput) => (value: string) =>
    setValues((current) => ({ ...current, [key]: value }));

  function focusFirst(found: ContactErrors) {
    const first = FIELD_ORDER.find((key) => found[key]);
    if (first) setFocusRequest({ id: `contact-${first}` });
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const clientErrors = validateContact(values);
    setErrors(clientErrors);
    setFailed(null);
    if (Object.keys(clientErrors).length > 0) {
      focusFirst(clientErrors);
      return;
    }
    inFlight.current = true;
    setSending(true);
    try {
      const result = await submitContactRequest(apiUrl, values);
      if (result.kind === 'sent') {
        setSent({ name: values.name.trim(), email: values.email.trim() });
        setFocusRequest({ id: 'contact-sent' });
      } else if (result.kind === 'invalid') {
        setErrors(result.fields);
        focusFirst(result.fields);
      } else {
        setFailed(result.kind === 'rate_limited' ? 'rate_limited' : 'failed');
        setFocusRequest({ id: 'contact-failed' });
      }
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  if (sent) {
    return (
      <div
        id="contact-sent"
        role="status"
        tabIndex={-1}
        className="break-words rounded bg-teal-tint p-6 text-teal-deep"
      >
        <p className="font-medium">Thanks, {sent.name}. Your message is with us.</p>
        <p className="mt-1">We&apos;ll reply by email to {sent.email}.</p>
      </div>
    );
  }

  const fieldProps = (key: ContactField) => ({
    id: `contact-${key}`,
    name: key,
    value: values[key],
    maxLength: CONTACT_LIMITS[key],
    'aria-invalid': errors[key] ? (true as const) : undefined,
    'aria-describedby': errors[key] ? `contact-${key}-error` : undefined,
    onChange: (e: { target: { value: string } }) => set(key)(e.target.value),
  });
  const error = (key: ContactField) =>
    errors[key] ? (
      <p id={`contact-${key}-error`} role="alert" className={ERROR_CLASS}>
        {errors[key]}
      </p>
    ) : null;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        <div className="space-y-2">
          <Label className={LABEL_CLASS} htmlFor="contact-name">
            Your name
          </Label>
          <Input className={FIELD_CLASS} autoComplete="name" {...fieldProps('name')} />
          {error('name')}
        </div>
        <div className="space-y-2">
          <Label className={LABEL_CLASS} htmlFor="contact-email">
            Work email
          </Label>
          <Input
            className={FIELD_CLASS}
            type="email"
            autoComplete="email"
            {...fieldProps('email')}
          />
          {error('email')}
        </div>
      </div>
      <div className="space-y-2">
        <Label className={LABEL_CLASS} htmlFor="contact-organisation">
          Resort or attraction
        </Label>
        <Input
          className={FIELD_CLASS}
          autoComplete="organization"
          {...fieldProps('organisation')}
        />
        {error('organisation')}
      </div>
      <div className="space-y-2">
        <Label className={LABEL_CLASS} htmlFor="contact-message">
          Message (optional)
        </Label>
        <textarea className={TEXTAREA_CLASS} {...fieldProps('message')} />
        {error('message')}
      </div>
      <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
        <input
          type="text"
          id="hp_field"
          name="hp_field"
          tabIndex={-1}
          autoComplete="off"
          value={values.website}
          onChange={(e) => set('website')(e.target.value)}
        />
      </div>
      {failed && (
        <p id="contact-failed" role="alert" tabIndex={-1} className={ERROR_CLASS}>
          {failed === 'rate_limited' ? <RateLimitedLine /> : <FailedLine />}
        </p>
      )}
      <Button
        type="submit"
        className={`w-full md:w-auto ${GALLERY_BUTTON_PRIMARY}`}
        disabled={sending}
      >
        {sending ? 'Sending…' : 'Send'}
      </Button>
      <p className="text-sm text-muted">
        We use your details only to reply to you. See our{' '}
        <a href="/privacy" className={GALLERY_LINK}>
          Privacy policy
        </a>
        .
      </p>
    </form>
  );
}
