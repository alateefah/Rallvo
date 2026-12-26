'use client';

import { useState, type FormEvent } from 'react';
import { AGE_RANGES, GROUP_NAME_MAX } from '@rallvo/shared';
import type { AgeRangeValue, GroupAdult, GroupChild } from '@rallvo/shared';
import { Field } from '@/components/organizer/gallery/field';
import { GalleryButton } from '@/components/organizer/gallery/gallery-button';
import { Notice } from '@/components/organizer/gallery/notice';
import { SelectInput } from '@/components/organizer/gallery/select-input';
import { TextInput } from '@/components/organizer/gallery/text-input';
import { QUIET_ACTION } from './group-styles';

export interface ChildFormValues {
  name: string;
  ageRange: AgeRangeValue | null;
  guardianMemberId: string | null;
  guardianConfirmed: true;
}

interface ChildFormProps {
  adults: GroupAdult[];
  initial?: GroupChild;
  pending: boolean;
  error: string | null;
  onSave: (values: ChildFormValues) => void;
  onCancel: () => void;
}

const REPORT_DISCLOSURE = 'Activity about this child may appear in your end-of-outing report.';
const NAME_TOO_LONG = 'Use 1 to 40 characters.';

/** The add / edit child form. The guardian checkbox is required and resets when the guardian changes. */
export function ChildForm({ adults, initial, pending, error, onSave, onCancel }: ChildFormProps) {
  const initialMemberId = initial?.guardian?.kind === 'member' ? initial.guardian.memberId : '';
  const initialGuardian = adults.some((a) => a.id === initialMemberId) ? initialMemberId : '';
  const [name, setName] = useState(initial?.name ?? '');
  const [ageRange, setAgeRange] = useState<string>(initial?.ageRange ?? '');
  const [guardian, setGuardian] = useState(initialGuardian);
  const [confirmed, setConfirmed] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  const guardianName = adults.find((a) => a.id === guardian)?.displayName;
  const confirmLabel = guardian
    ? `${guardianName} agreed to add this child`
    : "I'm this child's guardian or have their guardian's agreement";
  const canSave = name.trim().length > 0 && confirmed && !pending;

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    const length = [...trimmed].length;
    if (length < 1 || length > GROUP_NAME_MAX) {
      setNameError(NAME_TOO_LONG);
      return;
    }
    setNameError(null);
    onSave({
      name: trimmed,
      ageRange: (ageRange || null) as AgeRangeValue | null,
      guardianMemberId: guardian || null,
      guardianConfirmed: true,
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-sm border border-rule p-4">
      <Field id="child-name" label="Name">
        <TextInput
          id="child-name"
          value={name}
          autoComplete="off"
          aria-invalid={nameError ? true : undefined}
          onChange={(e) => {
            setName(e.target.value);
            setNameError(null);
          }}
        />
      </Field>
      {nameError && (
        <Notice role="alert" className="font-medium">
          {nameError}
        </Notice>
      )}
      <Field id="child-age" label="Age range (optional)">
        <SelectInput id="child-age" value={ageRange} onChange={(e) => setAgeRange(e.target.value)}>
          <option value="">Not given</option>
          {AGE_RANGES.map((range) => (
            <option key={range.value} value={range.value}>
              {range.label}
            </option>
          ))}
        </SelectInput>
      </Field>
      <Field id="child-guardian" label="Guardian">
        <SelectInput
          id="child-guardian"
          value={guardian}
          onChange={(e) => {
            setGuardian(e.target.value);
            setConfirmed(false);
          }}
        >
          <option value="">You</option>
          {adults.map((adult) => (
            <option key={adult.id} value={adult.id}>
              {adult.displayName}
            </option>
          ))}
        </SelectInput>
      </Field>
      <label className="flex min-h-11 items-start gap-3 text-sm text-ink">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
          className="mt-1 size-5 shrink-0 accent-ink"
        />
        <span>{confirmLabel}</span>
      </label>
      {!initial && <p className="text-[13px] text-muted">{REPORT_DISCLOSURE}</p>}
      {error && (
        <Notice role="alert" className="font-medium">
          {error}
        </Notice>
      )}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <GalleryButton type="submit" disabled={!canSave}>
          Save
        </GalleryButton>
        <button type="button" className={QUIET_ACTION} disabled={pending} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
