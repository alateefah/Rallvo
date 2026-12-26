'use client';

import { useId, useState } from 'react';
import { UPDATE_TEXT_MAX } from '@rallvo/shared';
import { Field } from '@/components/organizer/gallery/field';
import { GalleryButton } from '@/components/organizer/gallery/gallery-button';
import { TextInput } from '@/components/organizer/gallery/text-input';
import { isAnsweredError, postUpdate, type Tap } from '@/lib/coordination-api';
import { ActionButton } from './action-button';
import { ActionRows } from './action-rows';
import type { CoordinationCtx } from './coordination-context';

const EXPLAIN =
  'Everyone else in the group sees it and gets a notification. It replaces the current update; that one stays in Activity.';

function PostForm({ ctx, onDone }: { ctx: CoordinationCtx; onDone: () => void }) {
  const id = useId();
  const [text, setText] = useState('');
  // Set after "Not sent. Try again.": the text that tap carried. The input is locked so the retry
  // (same tap) posts exactly this; Cancel drops the tap.
  const [kept, setKept] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const locked = kept !== null;

  async function post(tap: Tap) {
    const value = kept ?? text.trim();
    try {
      const r = await postUpdate(ctx.call, ctx.outingId, { text: value }, tap);
      ctx.apply(r, 'Update posted.');
      onDone();
    } catch (e) {
      setKept(isAnsweredError(e) ? null : value);
      throw e;
    }
  }

  function cancel() {
    if (!locked) return onDone();
    setKept(null);
    setAttempt((a) => a + 1);
  }

  return (
    <div role="group" aria-label="Post a new update" className="flex flex-col gap-3 px-3 pb-4 pt-1">
      <Field id={`${id}-text`} label="Your update">
        <TextInput
          id={`${id}-text`}
          value={text}
          readOnly={locked}
          maxLength={UPDATE_TEXT_MAX}
          onChange={(e) => setText(e.target.value)}
        />
      </Field>
      <p className="text-sm text-muted">{EXPLAIN}</p>
      {locked && (
        <p className="text-sm text-muted">
          Sending again sends what you entered. To change it, tap Cancel first.
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <ActionButton
          key={attempt}
          variant="primary"
          label="Post update"
          disabled={!locked && text.trim() === ''}
          onAct={post}
        />
        <GalleryButton variant="quiet" className="min-h-11 px-4 text-sm" onClick={cancel}>
          Cancel
        </GalleryButton>
      </div>
    </div>
  );
}

/** The "Post a new update" row; opens the form in place. Nothing when the board is read-only. */
export function PostUpdateRow({ ctx }: { ctx: CoordinationCtx }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!ctx.canAct) return null;
  return (
    <ActionRows
      idPrefix="post-update"
      open={open}
      onOpen={setOpen}
      rows={[
        {
          kind: 'open',
          id: 'post',
          label: 'Post a new update',
          content: <PostForm ctx={ctx} onDone={() => setOpen(null)} />,
        },
      ]}
    />
  );
}
