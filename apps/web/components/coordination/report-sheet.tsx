'use client';

import { useId, useState } from 'react';
import {
  NOTE_MAX,
  OBSERVED_MINUTES,
  PLACE_MAX,
  QUESTION_TEXT_MAX,
  STAFF_NOTE_MAX,
} from '@rallvo/shared';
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
  /** "I told venue staff": who or where. */
  note?: string;
}

const WHEN_LABELS: Record<Observed, string> = {
  5: '5 min ago',
  10: '10 min ago',
  15: '15 min ago',
  30: '30 min ago',
  60: '1 hour ago',
};

interface ReportSheetProps {
  /**
   * `question` asks for optional text; `staff` for an optional note (who or where); `plain` asks
   * for nothing; the others ask for an optional place.
   */
  variant: 'place' | 'saw_earlier' | 'question' | 'staff' | 'plain';
  heading: string;
  /** A muted line under the fields. */
  note?: string;
  /** Adds "Add a note (optional)" (up to 140) after the other fields: question replies. */
  withNote?: boolean;
  /** The write is urgent (it is about a child with an open alert): failures show the guidance. */
  urgent?: boolean;
  onSend: (values: SheetValues, tap: Tap) => Promise<void>;
  onCancel: () => void;
}

/** The small form behind "With me now", "I saw them earlier", "Where is …?" and replies. */
export function ReportSheet({
  variant,
  heading,
  note,
  withNote = false,
  urgent,
  onSend,
  onCancel,
}: ReportSheetProps) {
  const id = useId();
  const [text, setText] = useState('');
  const [noteText, setNoteText] = useState('');
  const [when, setWhen] = useState<Observed | null>(null);
  // Set after "Not sent. Try again.": the values that tap carried. The form is locked so the
  // retry (same tap) sends exactly these; Cancel drops the tap and unlocks.
  const [kept, setKept] = useState<SheetValues | null>(null);
  const [attempt, setAttempt] = useState(0);
  const isQuestion = variant === 'question';
  const isStaff = variant === 'staff';
  const locked = kept !== null;

  async function send(tap: Tap) {
    let values = kept;
    if (!values) {
      const value = text.trim();
      values = {};
      if (value) values[isQuestion ? 'text' : isStaff ? 'note' : 'place'] = value;
      if (variant === 'saw_earlier' && when !== null) values.observedMinutesAgo = when;
      const extra = noteText.trim();
      if (withNote && extra) values.note = extra;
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
    <div role="group" aria-label={heading} className="flex flex-col gap-3 px-3 pb-4 pt-1">
      {variant !== 'plain' && (
        <Field
          id={`${id}-text`}
          label={
            isQuestion
              ? 'Your question (optional)'
              : isStaff
                ? 'Who or where? (optional)'
                : 'Where? (optional)'
          }
        >
          <TextInput
            id={`${id}-text`}
            value={text}
            readOnly={locked}
            maxLength={isQuestion ? QUESTION_TEXT_MAX : isStaff ? STAFF_NOTE_MAX : PLACE_MAX}
            onChange={(e) => setText(e.target.value)}
          />
        </Field>
      )}
      {variant === 'saw_earlier' && (
        <fieldset className="flex flex-col gap-1">
          <legend className="text-sm font-medium text-ink">Roughly when?</legend>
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
      {withNote && (
        <Field id={`${id}-note`} label="Add a note (optional)">
          <TextInput
            id={`${id}-note`}
            value={noteText}
            readOnly={locked}
            maxLength={NOTE_MAX}
            onChange={(e) => setNoteText(e.target.value)}
          />
        </Field>
      )}
      {note && <p className="text-sm text-muted">{note}</p>}
      {locked && (
        <p className="text-sm text-muted">
          Sending again sends what you entered. To change it, tap Cancel first.
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <ActionButton
          key={attempt}
          variant="primary"
          label={isQuestion ? 'Ask everyone' : 'Send'}
          urgent={urgent}
          onAct={send}
        />
        <GalleryButton variant="quiet" className="min-h-11 px-4 text-sm" onClick={cancel}>
          Cancel
        </GalleryButton>
      </div>
    </div>
  );
}
