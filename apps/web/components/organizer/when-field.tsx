'use client';

import { useEffect, useRef, useState } from 'react';
import { DayPicker, type ClassNames, type Matcher } from 'react-day-picker';
import { cn } from '@/lib/utils';
import { GALLERY_FOCUS } from '@/components/landing/home-styles';
import { formatLocalRange } from '@/lib/outing-format';
import { Field } from './gallery/field';
import { GalleryButton } from './gallery/gallery-button';
import { CARD_CLASS, INPUT_CLASS, LOCKED_INPUT_CLASS } from './gallery/gallery-classes';
import { TextInput } from './gallery/text-input';
import { fromPickerDate, lastEndDay, todayInZone, toPickerDate } from './domain/when-dates';
import { dayButtonLabel } from './domain/day-button-label';
import { pickRange } from './domain/pick-range';
import type { WhenFieldProps } from './when-field-types';

const WIDE_QUERY = '(min-width: 640px)';

/** Two months from 640px wide. jsdom and old browsers without matchMedia count as not wide. */
function useWide(): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(WIDE_QUERY);
    const sync = () => setWide(mql.matches);
    sync();
    mql.addEventListener?.('change', sync);
    return () => mql.removeEventListener?.('change', sync);
  }, []);
  return wide;
}

const DAY_FOCUS = `${GALLERY_FOCUS} focus-visible:outline-offset-[-2px]`;

const CALENDAR_CLASSES: Partial<ClassNames> = {
  root: 'relative w-full text-ink',
  months: 'relative flex w-full flex-col gap-6 sm:flex-row',
  month: 'min-w-0 flex-1 space-y-2',
  month_caption: 'flex h-11 items-center justify-start pr-24',
  caption_label: 'font-home-display font-light text-[22px] text-ink',
  nav: 'absolute right-0 top-0 flex gap-1',
  button_previous: `inline-flex h-11 w-11 items-center justify-center rounded motion-reduce:transition-none ${DAY_FOCUS}`,
  button_next: `inline-flex h-11 w-11 items-center justify-center rounded motion-reduce:transition-none ${DAY_FOCUS}`,
  chevron: 'h-4 w-4 fill-ink',
  month_grid: 'w-full table-fixed border-collapse',
  weekday: 'h-10 text-center text-[13px] font-normal text-muted',
  day: 'h-10 p-0 text-center text-sm font-normal',
  day_button: `mx-auto block h-10 w-full max-w-[40px] rounded text-sm font-normal [color:inherit] motion-reduce:transition-none ${DAY_FOCUS}`,
  today: 'underline underline-offset-4',
  outside: 'text-muted',
  disabled:
    '[&:not([data-selected])]:text-muted [&:not([data-selected])_button]:line-through [&_button]:cursor-not-allowed',
  hidden: 'invisible',
  range_start: `rounded bg-ink text-cream`,
  range_end: `rounded bg-ink text-cream`,
  range_middle: 'bg-teal-tint',
  selected: '',
};

function CalendarIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className="h-5 w-5 shrink-0 text-muted"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <rect x="3" y="4.5" width="14" height="12.5" rx="1.5" />
      <path d="M3 8h14M7 2.5v3M13 2.5v3" strokeLinecap="round" />
    </svg>
  );
}

export function WhenField({
  value,
  onChange,
  timeZone,
  locked,
  describedBy,
  invalid,
  hint,
  hintId,
  now,
}: WhenFieldProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wide = useWide();

  const today = todayInZone(timeZone, now ?? new Date());
  const summary = formatLocalRange(value.startDate, value.startTime, value.endDate, value.endTime);
  const pickingEnd = value.startDate !== '' && value.endDate === '';

  const disabled: Matcher[] | undefined = today
    ? [
        { before: toPickerDate(today) },
        ...(pickingEnd
          ? [{ after: toPickerDate(lastEndDay(value.startDate, value.startTime, timeZone)) }]
          : []),
      ]
    : undefined;

  const selected = value.startDate
    ? {
        from: toPickerDate(value.startDate),
        to: value.endDate ? toPickerDate(value.endDate) : undefined,
      }
    : undefined;

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const showPanel = open && !locked;

  return (
    <div
      className="space-y-1.5"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && showPanel) {
          e.stopPropagation();
          close();
        }
      }}
    >
      <Field id="when" label="When" labelId="when-label" hint={hint} hintId={hintId}>
        <button
          ref={triggerRef}
          type="button"
          id="when"
          disabled={locked}
          aria-expanded={showPanel}
          aria-controls="when-panel"
          aria-labelledby="when-label when-summary"
          aria-describedby={describedBy}
          data-invalid={invalid ? 'true' : undefined}
          onClick={() => setOpen((o) => !o)}
          className={cn(
            INPUT_CLASS,
            'flex items-center gap-3 text-left',
            'data-[invalid=true]:border-coral-deep',
            locked && LOCKED_INPUT_CLASS,
          )}
        >
          <CalendarIcon />
          <span id="when-summary" className={cn(summary ? 'font-home-mono text-sm' : 'text-muted')}>
            {summary || 'Start and end'}
          </span>
        </button>
      </Field>
      {showPanel ? (
        <div id="when-panel" className={cn(CARD_CLASS, 'space-y-4 p-4')}>
          <p className="text-[13px] text-muted">Choose the start day, then the end day</p>
          <DayPicker
            mode="range"
            numberOfMonths={wide ? 2 : 1}
            selected={selected}
            onSelect={(_range, tapped) => onChange(pickRange(value, fromPickerDate(tapped)))}
            disabled={disabled}
            today={today ? toPickerDate(today) : undefined}
            defaultMonth={today ? toPickerDate(value.startDate || today) : undefined}
            classNames={CALENDAR_CLASSES}
            labels={{ labelDayButton: (date, modifiers) => dayButtonLabel(date, modifiers) }}
          />
          <div className="mt-4 grid grid-cols-1 gap-3 border-t border-rule pt-4 min-[380px]:grid-cols-2">
            <Field id="start-time" label="Start time">
              <TextInput
                id="start-time"
                type="time"
                value={value.startTime}
                onChange={(e) => onChange({ ...value, startTime: e.target.value })}
              />
            </Field>
            <Field id="end-time" label="End time">
              <TextInput
                id="end-time"
                type="time"
                value={value.endTime}
                onChange={(e) => onChange({ ...value, endTime: e.target.value })}
              />
            </Field>
          </div>
          <div className="space-y-3 min-[640px]:flex min-[640px]:items-center min-[640px]:justify-between min-[640px]:space-y-0 min-[640px]:gap-4">
            <p
              data-testid="when-summary"
              className={cn('text-sm', summary ? 'font-home-mono text-ink' : 'text-muted')}
            >
              {summary || 'Start and end'}
            </p>
            <GalleryButton onClick={close}>Done</GalleryButton>
          </div>
        </div>
      ) : null}
    </div>
  );
}
