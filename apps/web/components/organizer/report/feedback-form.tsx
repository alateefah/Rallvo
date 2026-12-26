'use client';

import { useState, type FormEvent } from 'react';
import { FEEDBACK_COMMENT_MAX, type FeedbackRating } from '@rallvo/shared';
import { Field } from '@/components/organizer/gallery/field';
import { GalleryButton } from '@/components/organizer/gallery/gallery-button';
import { INPUT_CLASS } from '@/components/organizer/gallery/gallery-classes';
import { Notice } from '@/components/organizer/gallery/notice';
import type { ApiCall } from '@/lib/group-api';
import { reportActionErrorMessage, sendFeedback } from '@/lib/report-api';

const CHOICES: { value: FeedbackRating; label: string }[] = [
  { value: 'went_well', label: 'Went well' },
  { value: 'mixed', label: 'Mixed' },
  { value: 'did_not_work', label: "Didn't work" },
];

/** One question above the report. Sent once; a second answer replaces the first on the server. */
export function FeedbackForm({ outingId, call }: { outingId: string; call: ApiCall }) {
  const [rating, setRating] = useState<FeedbackRating | null>(null);
  const [comment, setComment] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!rating || pending) return;
    setPending(true);
    setError(null);
    try {
      const text = comment.trim();
      await sendFeedback(call, outingId, text ? { rating, comment: text } : { rating });
      setSent(true);
    } catch (e) {
      setError(reportActionErrorMessage(e));
    }
    setPending(false);
  }

  if (sent) {
    return (
      <p role="status" className="text-[15px] text-teal-deep">
        Thanks. This helps us improve Rallvo.
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 border-b border-rule pb-5">
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-base font-medium text-ink">How did coordinating go?</legend>
        {CHOICES.map((choice) => (
          <label key={choice.value} className="flex min-h-11 items-center gap-3 text-[15px]">
            <input
              type="radio"
              name="feedback-rating"
              value={choice.value}
              checked={rating === choice.value}
              onChange={() => setRating(choice.value)}
              className="size-5 shrink-0 accent-ink"
            />
            <span className="text-ink">{choice.label}</span>
          </label>
        ))}
      </fieldset>
      <Field
        id="feedback-comment"
        label="Comment (optional)"
        hint={`Please don't include children's names. Up to ${FEEDBACK_COMMENT_MAX} characters.`}
        hintId="feedback-comment-hint"
      >
        <textarea
          id="feedback-comment"
          value={comment}
          maxLength={FEEDBACK_COMMENT_MAX}
          rows={3}
          onChange={(e) => setComment(e.target.value)}
          aria-describedby="feedback-comment-hint"
          className={`${INPUT_CLASS} h-auto py-2`}
        />
      </Field>
      {error && (
        <Notice role="alert" className="font-medium">
          {error}
        </Notice>
      )}
      <GalleryButton type="submit" disabled={!rating || pending} className="self-start">
        {pending ? 'Sending…' : 'Send'}
      </GalleryButton>
    </form>
  );
}
