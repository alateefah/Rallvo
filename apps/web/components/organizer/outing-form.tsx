'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import type { OutingResponse } from '@rallvo/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { outingFormError, type FormError } from '@/lib/outing-errors';
import { toLocalInputs } from '@/lib/outing-format';
import { useAuthedApi } from '@/lib/use-authed-api';
import { cn } from '@/lib/utils';

const LOCKED_NOTE = 'Locked because the pass covers these dates';
const NAME_LOCKED_NOTE = 'Locked once the outing has started';
const HOUR_MS = 3_600_000;

function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

const COMMON_ZONES = [
  'America/St_Johns',
  'America/Halifax',
  'America/Toronto',
  'America/Winnipeg',
  'America/Regina',
  'America/Edmonton',
  'America/Vancouver',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Phoenix',
  'America/Los_Angeles',
  'America/Anchorage',
  'Pacific/Honolulu',
];

/** The device zone first, then common Canadian and US zones, then every other zone. */
function timeZoneGroups(selected: string): { top: string[]; rest: string[] } {
  const all =
    typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  const known = new Set(all);
  const top = Array.from(
    new Set([selected, ...COMMON_ZONES.filter((z) => known.has(z))].filter(Boolean)),
  );
  return { top, rest: all.filter((z) => !top.includes(z)) };
}

/** "8 days, 8 hours" for a span of whole hours. A hint only: it ignores clock changes. */
function describeSpan(hours: number): string {
  const days = Math.floor(hours / 24);
  const rest = hours - days * 24;
  const d = `${days} day${days === 1 ? '' : 's'}`;
  return rest === 0 ? d : `${d}, ${rest} hour${rest === 1 ? '' : 's'}`;
}

function spanHours(start: string, end: string): number | null {
  const a = Date.parse(`${start}Z`);
  const b = Date.parse(`${end}Z`);
  return Number.isNaN(a) || Number.isNaN(b) ? null : Math.floor((b - a) / HOUR_MS);
}

interface Props {
  mode: 'create' | 'edit';
  outing?: OutingResponse;
}

export function OutingForm({ mode, outing }: Props) {
  const router = useRouter();
  const call = useAuthedApi();
  const formRef = useRef<HTMLFormElement>(null);
  const initial = useMemo(() => {
    // The device zone is read after mount (below): the server cannot know it.
    const tz = outing?.timeZone ?? '';
    const start = outing ? toLocalInputs(outing.startsAt, tz) : { date: '', time: '' };
    const end = outing ? toLocalInputs(outing.endsAt, tz) : { date: '', time: '' };
    return { tz, start, end };
  }, [outing]);

  const [name, setName] = useState(outing?.name ?? '');
  const [timeZone, setTimeZone] = useState(initial.tz);
  const [startDate, setStartDate] = useState(initial.start.date);
  const [startTime, setStartTime] = useState(initial.start.time);
  const [endDate, setEndDate] = useState(initial.end.date);
  const [endTime, setEndTime] = useState(initial.end.time);
  const [destination, setDestination] = useState(outing?.destination ?? '');
  const [venueContact, setVenueContact] = useState(outing?.venueContact ?? '');
  const [errors, setErrors] = useState<Partial<Record<'name' | FormError['target'], string>>>({});
  const [pending, setPending] = useState(false);

  // Server and first client render are identical (just the selected zone); the full list and
  // the device zone are filled in after mount.
  const [groups, setGroups] = useState<{ top: string[]; rest: string[] }>({
    top: initial.tz ? [initial.tz] : [],
    rest: [],
  });
  const [focusTick, setFocusTick] = useState(0);

  useEffect(() => {
    const selected = initial.tz || deviceTimeZone();
    if (!initial.tz) setTimeZone(selected);
    setGroups(timeZoneGroups(selected));
  }, [initial.tz]);

  useEffect(() => {
    if (focusTick === 0) return;
    const target =
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ??
      formRef.current?.querySelector<HTMLElement>('#form-error');
    target?.focus();
  }, [focusTick]);
  const scheduleLocked = mode === 'edit' && outing !== undefined && outing.status !== 'draft';
  const nameLocked = outing?.status === 'active';

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const next: typeof errors = {};
    if (!nameLocked && name.trim().length === 0) next.name = 'Enter a name for the outing.';
    if (!scheduleLocked) {
      if (!startDate || !startTime) next.start = 'Choose a start date and time.';
      if (!endDate || !endTime) next.end = 'Choose an end date and time.';
    }
    if (Object.keys(next).length > 0) {
      setErrors(next);
      setFocusTick((n) => n + 1);
      return;
    }

    const startLocal = `${startDate}T${startTime}`;
    const endLocal = `${endDate}T${endTime}`;
    // Only a changed schedule is sent (all three together), so renaming a draft whose start
    // has passed does not fail on the old dates.
    const scheduleChanged =
      mode === 'create' ||
      timeZone !== initial.tz ||
      startDate !== initial.start.date ||
      startTime !== initial.start.time ||
      endDate !== initial.end.date ||
      endTime !== initial.end.time;
    const schedule = scheduleLocked || !scheduleChanged ? {} : { timeZone, startLocal, endLocal };
    const body =
      mode === 'create'
        ? {
            name,
            ...schedule,
            ...(destination.trim() ? { destination } : {}),
            ...(venueContact.trim() ? { venueContact } : {}),
          }
        : {
            ...(nameLocked ? {} : { name }),
            ...schedule,
            // null clears a value the organizer emptied.
            destination: destination.trim() ? destination : null,
            venueContact: venueContact.trim() ? venueContact : null,
          };

    setErrors({});
    setPending(true);
    try {
      const saved =
        mode === 'create'
          ? await call<OutingResponse>('/outings', {
              method: 'POST',
              body: JSON.stringify(body),
            })
          : await call(`/outings/${outing!.id}`, {
              method: 'PATCH',
              body: JSON.stringify(body),
            });
      router.push(`/outings/${mode === 'create' ? (saved as OutingResponse).id : outing!.id}`);
    } catch (error) {
      const mapped = outingFormError(error);
      let message = mapped.message;
      if (mapped.target === 'end' && message.includes('168 hours')) {
        const hours = spanHours(startLocal, endLocal);
        message +=
          hours !== null && hours > 168
            ? ` This one is ${describeSpan(hours)}.`
            : ' Pick an earlier end time.';
      }
      setErrors({ [mapped.target]: message });
      setFocusTick((n) => n + 1);
      setPending(false);
    }
  }

  const describe = (key: keyof typeof errors) => (errors[key] ? `${key}-error` : undefined);
  const describeSchedule = (key: 'start' | 'end' | 'timeZone') =>
    [describe(key), scheduleLocked ? 'schedule-locked' : undefined].filter(Boolean).join(' ') ||
    undefined;
  const invalid = (key: keyof typeof errors) => (errors[key] ? true : undefined);
  const lockedInput = 'disabled:bg-sand disabled:opacity-100 disabled:text-slate';

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="outing-name">Outing name</Label>
        <Input
          id="outing-name"
          name="name"
          value={name}
          maxLength={80}
          disabled={nameLocked}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={invalid('name')}
          aria-describedby={nameLocked ? 'name-locked' : describe('name')}
          className={lockedInput}
        />
        {nameLocked && (
          <span id="name-locked" className="text-[13px] text-slate">
            {NAME_LOCKED_NOTE}
          </span>
        )}
        {errors.name && (
          <Alert id="name-error" role="alert" className="text-sm font-bold">
            {errors.name}
          </Alert>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="time-zone">Time zone</Label>
        <select
          id="time-zone"
          name="timeZone"
          value={timeZone}
          disabled={scheduleLocked}
          onChange={(e) => setTimeZone(e.target.value)}
          aria-invalid={invalid('timeZone')}
          aria-describedby={describeSchedule('timeZone')}
          className={cn(
            'h-12 w-full rounded-xl border border-line bg-white px-3.5 text-base text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 aria-[invalid=true]:border-coral-deep',
            lockedInput,
          )}
        >
          {groups.top.length === 0 && <option value="">Detecting time zone…</option>}
          {groups.top.length > 0 && (
            <optgroup label="Common">
              {groups.top.map((zone) => (
                <option key={zone} value={zone}>
                  {zone.replace(/_/g, ' ')}
                </option>
              ))}
            </optgroup>
          )}
          {groups.rest.length > 0 && (
            <optgroup label="All time zones">
              {groups.rest.map((zone) => (
                <option key={zone} value={zone}>
                  {zone.replace(/_/g, ' ')}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        {!scheduleLocked && mode === 'create' && (
          <span className="text-[13px] text-slate">
            Taken from this device. Change it if the outing is elsewhere.
          </span>
        )}
        {errors.timeZone && (
          <Alert id="timeZone-error" role="alert" className="text-sm font-bold">
            {errors.timeZone}
          </Alert>
        )}
      </div>

      <div className="grid grid-cols-2 gap-x-2.5 gap-y-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="start-date">Starts</Label>
          <Input
            id="start-date"
            type="date"
            value={startDate}
            disabled={scheduleLocked}
            onChange={(e) => setStartDate(e.target.value)}
            aria-invalid={invalid('start')}
            aria-describedby={describeSchedule('start')}
            className={lockedInput}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="start-time">
            Time<span className="sr-only"> (start)</span>
          </Label>
          <Input
            id="start-time"
            type="time"
            value={startTime}
            disabled={scheduleLocked}
            onChange={(e) => setStartTime(e.target.value)}
            aria-invalid={invalid('start')}
            aria-describedby={describeSchedule('start')}
            className={lockedInput}
          />
        </div>
        {errors.start && (
          <Alert id="start-error" role="alert" className="col-span-2 text-sm font-bold">
            {errors.start}
          </Alert>
        )}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="end-date">Ends</Label>
          <Input
            id="end-date"
            type="date"
            value={endDate}
            disabled={scheduleLocked}
            onChange={(e) => setEndDate(e.target.value)}
            aria-invalid={invalid('end')}
            aria-describedby={describeSchedule('end')}
            className={lockedInput}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="end-time">
            Time<span className="sr-only"> (end)</span>
          </Label>
          <Input
            id="end-time"
            type="time"
            value={endTime}
            disabled={scheduleLocked}
            onChange={(e) => setEndTime(e.target.value)}
            aria-invalid={invalid('end')}
            aria-describedby={describeSchedule('end')}
            className={lockedInput}
          />
        </div>
        {errors.end && (
          <Alert id="end-error" role="alert" className="col-span-2 text-sm font-bold">
            {errors.end}
          </Alert>
        )}
        {scheduleLocked && (
          <p id="schedule-locked" className="col-span-2 text-[13px] text-slate">
            {LOCKED_NOTE}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="destination">
          Destination <span className="font-normal text-slate">(optional)</span>
        </Label>
        <Input
          id="destination"
          value={destination}
          maxLength={200}
          placeholder="e.g. Palm Cove Resort"
          onChange={(e) => setDestination(e.target.value)}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="venue-contact">
          Venue contact <span className="font-normal text-slate">(optional)</span>
        </Label>
        <Input
          id="venue-contact"
          value={venueContact}
          maxLength={200}
          placeholder="e.g. Front desk, ext. 0"
          onChange={(e) => setVenueContact(e.target.value)}
        />
        <span className="text-[13px] text-slate">
          For your group&apos;s reference. Rallvo never contacts the venue.
        </span>
      </div>

      {errors.form && (
        <Alert id="form-error" role="alert" tabIndex={-1} className="text-sm font-bold">
          {errors.form}
        </Alert>
      )}

      <Button type="submit" disabled={pending}>
        {pending ? 'Saving…' : 'Save outing'}
      </Button>

      {!scheduleLocked && (
        <div className="flex flex-col gap-1 rounded-xl border border-dashed border-line p-3.5">
          <p className="eyebrow text-slate">After payment</p>
          <p className="text-sm leading-5 text-slate">
            Dates and time zone are locked because the pass covers them. Name, destination and venue
            contact stay editable.
          </p>
        </div>
      )}
    </form>
  );
}
