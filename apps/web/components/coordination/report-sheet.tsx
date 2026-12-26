'use client';

import { useId, useState } from 'react';
import { OBSERVED_MINUTES, PLACE_MAX, QUESTION_TEXT_MAX } from '@rallvo/shared';
import { Field } from '@/components/organizer/gallery/field';
import { GalleryButton } from '@/components/organizer/gallery/gallery-button';
import { TextInput } from '@/components/organizer/gallery/text-input';
import { isAnsweredError, type Tap } from '@/lib/coordination-api';
import { ActionButton } from './action-button';

type Observed = (typeof OBSERVED_MINUTES)[number];

export interface SheetValues {
  place?: string;
  observedMinutesAgo?: Observed;
  text?: string;
}

const WHEN_LABELS: Record<Observed, string> = {
  5: '5 min ago',
  10: '10 min ago',
  15: '15 min ago',
  30: '30 min ago',
  60: '1 hour ago',
};

interface ReportSheetProps {
  /** `question` asks for optional text; the others ask for an optional place. */
  variant: 'place' | 'saw_earlier' | 'question';
  heading: string;
  onSend: (values: SheetValues, tap: Tap) => Promise<void>;
  onCancel: () => void;
}

/** The small form behind "With me now", "I saw them earlier", "Where is …?" and replies. */
export function ReportSheet({ variant, heading, onSend, onCancel }: ReportSheetProps) {
  const id = useId();
  const [text, setText] = useState('');
  const [when, setWhen] = useState<Observed | null>(null);
  // Set after "Not sent. Try again.": the values that tap carried. The form is locked so the
  // retry (same tap) sends exactly these; Cancel drops the tap and unlocks.
  const [kept, setKept] = useState<SheetValues | null>(null);
  const [attempt, setAttempt] = useState(0);
  const isQuestion = variant === 'question';
  const locked = kept !== null;

  async function send(tap: Tap) {
    let values = kept;
    if (!values) {
      const value = text.trim();
      values = {};
      if (value) values[isQuestion ? 'text' : 'place'] = value;
      if (variant === 'saw_earlier' && when !== null) values.observedMinutesAgo = when;
    }
    try {
      await onSend(values, tap);
      setKept(null);
    } catch (e) {
      setKept(isAnsweredError(e) ? null : values);
      throw e;
    }
  }

  function cancel() {
    if (!locked) return onCancel();
    setKept(null);
    setAttempt((a) => a + 1); // a fresh ActionButton: new tap, no error shown
  }

  return (
    <div role="group" aria-label={heading} className="mt-2 flex flex-col gap-3 rounded bg-sand p-4">
      <Field
        id={`${id}-text`}
        label={isQuestion ? 'Your question (optional)' : 'Where? (optional)'}
      >
        <TextInput
          id={`${id}-text`}
          value={text}
          readOnly={locked}
          maxLength={isQuestion ? QUESTION_TEXT_MAX : PLACE_MAX}
          onChange={(e) => setText(e.target.value)}
        />
      </Field>
      {variant === 'saw_earlier' && (
        <fieldset className="flex flex-col gap-1">
          <legend className="text-sm font-medium text-ink">About when?</legend>
          {[...OBSERVED_MINUTES, null].map((m) => (
            <label key={m ?? 'unsure'} className="flex min-h-11 items-center gap-3 text-[15px]">
              <input
                type="radio"
                name={`${id}-when`}
                className="h-5 w-5 accent-ink"
                checked={when === m}
                disabled={locked}
                onChange={() => setWhen(m)}
              />
              {m === null ? 'Not sure' : WHEN_LABELS[m]}
            </label>
          ))}
        </fieldset>
      )}
      {locked && (
        <p className="text-sm text-muted">
          Sending again sends what you entered. To change it, tap Cancel first.
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <ActionButton key={attempt} variant="primary" label="Send" onAct={send} />
        <GalleryButton variant="quiet" className="min-h-11 px-4 text-sm" onClick={cancel}>
          Cancel
        </GalleryButton>
      </div>
    </div>
  );
}
