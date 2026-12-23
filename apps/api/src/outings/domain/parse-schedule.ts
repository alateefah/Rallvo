import { Temporal } from 'temporal-polyfill';
import { ScheduleError } from './schedule-error';

export const MAX_DURATION_HOURS = 168;
export const MIN_LEAD_CREATE_MIN = 5;
export const MIN_LEAD_CHECKOUT_MIN = 35;

export interface ScheduleInput {
  startLocal: string;
  endLocal: string;
  timeZone: string;
}

export interface ParsedSchedule {
  startsAt: Date;
  endsAt: Date;
}

const LOCAL_FORMAT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const MINUTE_MS = 60_000;

// Validate by construction: Intl.supportedValuesOf omits valid names (Asia/Kolkata, Etc/UTC)
// and varies with the ICU version, so ask the time-zone database itself.
function assertTimeZone(timeZone: string): void {
  try {
    Temporal.Instant.fromEpochMilliseconds(0).toZonedDateTimeISO(timeZone);
  } catch {
    throw new ScheduleError('invalid_time_zone');
  }
}

function resolve(local: string, timeZone: string, field: 'start' | 'end'): Temporal.ZonedDateTime {
  if (!LOCAL_FORMAT.test(local)) throw new ScheduleError('invalid_local_time', field);
  let plain: Temporal.PlainDateTime;
  try {
    plain = Temporal.PlainDateTime.from(local, { overflow: 'reject' });
  } catch {
    throw new ScheduleError('invalid_local_time', field);
  }
  // 'earlier' picks the first occurrence of a repeated fall-back time. In a spring-forward gap
  // it shifts the wall clock, so a changed wall time means the local time does not exist.
  const zoned = plain.toZonedDateTime(timeZone, { disambiguation: 'earlier' });
  if (Temporal.PlainDateTime.compare(zoned.toPlainDateTime(), plain) !== 0) {
    throw new ScheduleError('nonexistent_local_time', field);
  }
  return zoned;
}

export function parseSchedule(input: ScheduleInput, now: Date): ParsedSchedule {
  assertTimeZone(input.timeZone);

  const start = resolve(input.startLocal, input.timeZone, 'start');
  const end = resolve(input.endLocal, input.timeZone, 'end');
  const startsAt = new Date(start.epochMilliseconds);
  const endsAt = new Date(end.epochMilliseconds);

  const durationMs = endsAt.getTime() - startsAt.getTime();
  if (durationMs <= 0) throw new ScheduleError('end_not_after_start');
  if (durationMs > MAX_DURATION_HOURS * 60 * MINUTE_MS) throw new ScheduleError('too_long');
  if (startsAt.getTime() - now.getTime() < MIN_LEAD_CREATE_MIN * MINUTE_MS) {
    throw new ScheduleError('start_too_soon');
  }
  return { startsAt, endsAt };
}
