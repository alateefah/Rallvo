/** Day helpers for the When field. Pure strings and Dates, no React. */

const WEEK_MS = 168 * 3_600_000;

function zoneParts(ms: number, timeZone: string): Record<string, string> {
  const out: Record<string, string> = {};
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  for (const p of fmt.formatToParts(new Date(ms))) out[p.type] = p.value;
  return out;
}

/** "2026-12-26" or "10:00" to numbers; a missing part reads as 0. */
function nums(text: string, sep: string): number[] {
  return text.split(sep).map((n) => Number(n) || 0);
}

/** The zone's offset from UTC at an instant, in ms. */
function offsetMs(ms: number, timeZone: string): number {
  const p = zoneParts(ms, timeZone);
  const asUtc = Date.UTC(
    Number(p.year),
    Number(p.month) - 1,
    Number(p.day),
    Number(p.hour),
    Number(p.minute),
    Number(p.second),
  );
  return asUtc - Math.floor(ms / 1000) * 1000;
}

/** The instant at which a zone's wall clock reads this date and time. */
function wallToInstant(ymd: string, hhmm: string, timeZone: string): number {
  const [y = 0, m = 1, d = 1] = nums(ymd, '-');
  const [h = 0, min = 0] = nums(hhmm || '00:00', ':');
  const wallAsUtc = Date.UTC(y, m - 1, d, h, min);
  let guess = wallAsUtc;
  // Correct by the offset at the guess, twice, so a clock change near the time is handled.
  guess = wallAsUtc - offsetMs(guess, timeZone);
  guess = wallAsUtc - offsetMs(guess, timeZone);
  return guess;
}

/** Today's date in a zone as "YYYY-MM-DD", or '' while the zone is not known yet. */
export function todayInZone(timeZone: string, now: Date): string {
  if (!timeZone) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/**
 * The last day an outing starting at this wall time may end on: exactly 168 real hours later,
 * as a date in the zone. A missing start time counts from 00:00. '' without a zone or start day.
 */
export function lastEndDay(startDate: string, startTime: string, timeZone: string): string {
  if (!timeZone || !startDate) return '';
  const end = wallToInstant(startDate, startTime, timeZone) + WEEK_MS;
  return todayInZone(timeZone, new Date(end));
}

/** "YYYY-MM-DD" to a Date at local midnight, which is what DayPicker works in. */
export function toPickerDate(ymd: string): Date {
  const [y = 0, m = 1, d = 1] = nums(ymd, '-');
  return new Date(y, m - 1, d);
}

/** A DayPicker Date back to "YYYY-MM-DD", from its local parts. */
export function fromPickerDate(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}
