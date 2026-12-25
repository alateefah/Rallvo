'use client';

import { useState } from 'react';
import { AGE_RANGES } from '@rallvo/shared';
import type { GroupChild } from '@rallvo/shared';
import { Notice } from '@/components/organizer/gallery/notice';
import { GalleryButton } from '@/components/organizer/gallery/gallery-button';
import { useGroupAction, type GroupViewProps } from '@/lib/group-api';
import { ChildForm, type ChildFormValues } from './child-form';
import { QUIET_ACTION, ROW, SUBSECTION_TITLE, focusHeading } from './group-styles';
import { InlineConfirm } from './inline-confirm';

const EXPLANATION =
  "Add each child's first name or a nickname. An age range is optional. Add a child only with their parent or guardian's agreement. Approved adults in this group see these names; the end-of-outing report is for you only.";

function guardianLine(child: GroupChild) {
  if (!child.guardian) return <span className="text-coral-deep">Choose a guardian</span>;
  const name = child.guardian.kind === 'organizer' ? 'You' : child.guardian.displayName;
  return <span className="text-muted">Guardian: {name}</span>;
}

/** Children: the list, the explanation before the first child, and the add / edit form. */
export function ChildrenSection({ outingId, group, call, onChanged }: GroupViewProps) {
  const { run, pending, error, setError } = useGroupAction(outingId, call, onChanged);
  // 'new' adds a child; a child id edits that child.
  const [formFor, setFormFor] = useState<'new' | string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const editable = group.canEditChildren;

  function closeForm() {
    setFormFor(null);
    setError(null);
  }

  async function save(values: ChildFormValues) {
    const ok =
      formFor === 'new'
        ? await run('/children', 'POST', values)
        : await run(`/children/${formFor}`, 'PATCH', values);
    if (ok) setFormFor(null);
  }

  async function remove(childId: string) {
    if (await run(`/children/${childId}`, 'DELETE')) {
      setRemovingId(null);
      focusHeading('group-children-title');
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <h3 id="group-children-title" tabIndex={-1} className={SUBSECTION_TITLE}>
        Children
      </h3>
      {editable && group.children.length === 0 && (
        <p className="rounded-sm bg-sand p-4 text-sm text-ink-soft">{EXPLANATION}</p>
      )}
      {group.children.length > 0 && (
        <ul className="flex flex-col border-t border-rule">
          {group.children.map((child) => (
            <li key={child.id} className={formFor === child.id ? 'py-3' : ROW}>
              {formFor === child.id ? (
                <ChildForm
                  adults={group.adults}
                  initial={child}
                  pending={pending}
                  error={error}
                  onSave={save}
                  onCancel={closeForm}
                />
              ) : removingId === child.id ? (
                <div className="w-full py-2">
                  <InlineConfirm
                    question={`Remove ${child.name} from this group?`}
                    confirmLabel="Remove"
                    cancelLabel="Keep"
                    pending={pending}
                    onConfirm={() => remove(child.id)}
                    returnFocusId={`remove-child-${child.id}`}
                    onCancel={() => setRemovingId(null)}
                  />
                </div>
              ) : (
                <>
                  <div className="flex min-w-0 flex-col py-2 text-sm">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="break-words font-home-display text-lg font-light text-ink">
                        {child.name}
                      </span>
                      {child.ageRange && (
                        <span className="rounded bg-teal-tint px-2 py-0.5 font-home-mono text-[13px] text-teal-deep">
                          {AGE_RANGES.find((r) => r.value === child.ageRange)?.label}
                        </span>
                      )}
                    </span>
                    {guardianLine(child)}
                  </div>
                  {editable && (
                    <div className="flex items-center gap-x-4">
                      <button
                        type="button"
                        className={QUIET_ACTION}
                        disabled={pending}
                        aria-label={`Edit ${child.name}`}
                        onClick={() => {
                          setError(null);
                          setFormFor(child.id);
                        }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className={QUIET_ACTION}
                        disabled={pending}
                        id={`remove-child-${child.id}`}
                        aria-label={`Remove ${child.name}`}
                        onClick={() => setRemovingId(child.id)}
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {editable &&
        (formFor === 'new' ? (
          <ChildForm
            adults={group.adults}
            pending={pending}
            error={error}
            onSave={save}
            onCancel={closeForm}
          />
        ) : (
          <GalleryButton
            variant="quiet"
            className="self-start"
            disabled={pending}
            onClick={() => {
              setError(null);
              setFormFor('new');
            }}
          >
            Add a child
          </GalleryButton>
        ))}
      {error && formFor === null && (
        <Notice role="alert" className="font-medium">
          {error}
        </Notice>
      )}
    </div>
  );
}
