'use client';

import { useId, useRef, useState } from 'react';
import { QUESTION_TEXT_MAX } from '@rallvo/shared';
import { Field } from '@/components/organizer/gallery/field';
import { GalleryButton } from '@/components/organizer/gallery/gallery-button';
import { Notice } from '@/components/organizer/gallery/notice';
import { TextInput } from '@/components/organizer/gallery/text-input';
import { isAnsweredError, postAlert, type Tap } from '@/lib/coordination-api';
import { ActionButton } from './action-button';
import type { CoordinationCtx } from './coordination-context';
import { UrgentHelp } from './urgent-help';

const OFFLINE_LINE = "You're offline. This alert can't be sent now.";
const AUDIENCE_LINE =
  'Everyone else gets an urgent notification and the alert shows at the top for the whole group.';

/** The note as it is sent: control characters removed, then trimmed. Empty means no note. */
export const cleanNote = (raw: string): string => raw.replace(/[\u0000-\u001f\u007f]/g, '').trim();

interface RaiseAlertFormProps {
  childId: string;
  childName: string;
  /** Set when raised from an open question ("Make this urgent"). */
  questionId?: string;
  ctx: CoordinationCtx;
  onCancel: () => void;
  onDone: () => void;
}

/** The open content of the "Urgent alert" / "Make this urgent" row. One send, no extra step. */
export function RaiseAlertForm({
  childId,
  childName,
  questionId,
  ctx,
  onCancel,
  onDone,
}: RaiseAlertFormProps) {
  const id = useId();
  const [note, setNote] = useState('');
  // After a failure that may have been saved, the retry must send what the first tap sent.
  const kept = useRef<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [attempt, setAttempt] = useState(0);

  async function send(tap: Tap) {
    const value = kept.current ?? cleanNote(note);
    kept.current = value;
    setLocked(true);
    try {
      const r = await postAlert(
        ctx.call,
        ctx.outingId,
        { childId, ...(value ? { note: value } : {}), ...(questionId ? { questionId } : {}) },
        tap,
      );
      kept.current = null;
      setLocked(false);
      ctx.apply(r, `Urgent alert sent about ${childName}.`);
      const alertId = r.alerts.find((a) => a.childId === childId && a.status === 'open')?.id;
      if (alertId) ctx.goToAlert(alertId);
      onDone();
    } catch (e) {
      // An answered error means nothing was saved, so the form unlocks and a new tap is used.
      if (isAnsweredError(e)) {
        kept.current = null;
        setLocked(false);
      }
      throw e;
    }
  }

  function cancel() {
    if (!locked) return onCancel();
    kept.current = null;
    setLocked(false);
    setAttempt((a) => a + 1);
  }

  return (
    <div role="group" aria-label="Urgent alert" className="flex flex-col gap-3 px-3 pb-4 pt-1">
      {ctx.offline && (
        <Notice role="status" className="font-medium">
          {OFFLINE_LINE}
        </Notice>
      )}
      <UrgentHelp />
      <Field id={`${id}-note`} label="What's happening? (optional)">
        <TextInput
          id={`${id}-note`}
          value={note}
          readOnly={locked}
          maxLength={QUESTION_TEXT_MAX}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
      <div className="flex flex-wrap gap-3">
        <ActionButton
          key={attempt}
          variant="primary"
          className="bg-coral-ink text-white hover:bg-coral-deep"
          label="Send urgent alert"
          urgent
          raise
          onAct={send}
        />
        <GalleryButton variant="quiet" className="min-h-11 px-4 text-sm" onClick={cancel}>
          Cancel
        </GalleryButton>
      </div>
      <p className="text-sm text-muted">{AUDIENCE_LINE}</p>
    </div>
  );
}
