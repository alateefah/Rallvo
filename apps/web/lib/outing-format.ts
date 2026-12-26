/** Display helpers for outings. Everything is shown in the outing's own time zone. */

function parts(date: Date, timeZone: string, options: Intl.DateTimeFormatOptions) {
  const out: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat('en-US', { timeZone, ...options }).formatToParts(date)) {
    out[p.type] = p.value;
  }
  return out;
}

function wallClock(ms: number, timeZone: string): string {
  const p = parts(new Date(ms), timeZone, {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
  });
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

/** True when this wall-clock time happens twice (clocks go back), so the offset must be shown. */
function isRepeatedLocalTime(iso: string, timeZone: string): boolean {
  const t = new Date(iso).getTime();
  const wall = wallClock(t, timeZone);
  return wall === wallClock(t - 3_600_000, timeZone) || wall === wallClock(t + 3_600_000, timeZone);
}

/** "UTC−4", "UTC+5:30" */
function utcOffsetLabel(iso: string, timeZone: string): string {
  const name = parts(new Date(iso), timeZone, { timeZoneName: 'longOffset' }).timeZoneName ?? 'GMT';
  const match = /^GMT(?:([+-])(\d{2}):(\d{2}))?$/.exec(name);
  if (!match || !match[1]) return 'UTC';
  const hours = Number(match[2]);
  const minutes = match[3] === '00' ? '' : `:${match[3]}`;
  return `UTC${match[1] === '-' ? '−' : '+'}${hours}${minutes}`;
}

/**
 * "Sat 9 Jan 2027, 10:00 AM" (or "Sat 9 Jan, 10:00 AM" without the year). A time that occurs
 * twice because clocks go back also shows its UTC offset: "1:30 AM (UTC−4)".
 */
export function formatDateTime(iso: string, timeZone: string, withYear = true): string {
  const d = new Date(iso);
  const date = parts(d, timeZone, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const time = parts(d, timeZone, { hour: 'numeric', minute: '2-digit', hour12: true });
  const day = `${date.weekday} ${date.day} ${date.month}${withYear ? ` ${date.year}` : ''}`;
  const offset = isRepeatedLocalTime(iso, timeZone) ? ` (${utcOffsetLabel(iso, timeZone)})` : '';
  return `${day}, ${time.hour}:${time.minute} ${time.dayPeriod}${offset}`;
}

/** "Sat 9 Jan" */
export function formatDay(iso: string, timeZone: string): string {
  const date = parts(new Date(iso), timeZone, { weekday: 'short', day: 'numeric', month: 'short' });
  return `${date.weekday} ${date.day} ${date.month}`;
}

/** "9:00 AM" */
export function formatTime(iso: string, timeZone: string): string {
  const time = parts(new Date(iso), timeZone, { hour: 'numeric', minute: '2-digit', hour12: true });
  return `${time.hour}:${time.minute} ${time.dayPeriod}`;
}

/** "Fri 25 Dec, 9:00 AM to 4:00 PM" for a same-day outing, otherwise both ends in full. */
export function formatRange(startIso: string, endIso: string, timeZone: string): string {
  if (formatDay(startIso, timeZone) === formatDay(endIso, timeZone)) {
    return `${formatDateTime(startIso, timeZone, false)} to ${formatTime(endIso, timeZone)}`;
  }
  return `${formatDateTime(startIso, timeZone, false)} to ${formatDateTime(endIso, timeZone, false)}`;
}

/** "Sat 26 Dec" from "2026-12-26". No zone conversion: the weekday comes from the date alone. */
function formatLocalDay(ymd: string): string {
  const [y = 0, m = 1, d = 1] = ymd.split('-').map(Number);
  const date = parts(new Date(Date.UTC(y, m - 1, d)), 'UTC', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return `${date.weekday} ${date.day} ${date.month}`;
}

/** "10:00 AM" from "10:00" ("00:30" is "12:30 AM"). */
function formatLocalTime(hhmm: string): string {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/**
 * The When field's summary of what is picked so far, e.g. "Sat 26 Dec, 10:00 AM to Mon 28 Dec,
 * 4:00 PM", with a "pick ..." hint for whatever is still missing. '' when nothing is picked.
 */
export function formatLocalRange(
  startDate: string,
  startTime: string,
  endDate: string,
  endTime: string,
): string {
  if (!startDate && !endDate) return '';
  if (!startDate) return `${formatLocalDay(endDate)}, pick a start day`;
  const startDay = formatLocalDay(startDate);
  const start = startTime ? formatLocalTime(startTime) : '';
  const end = endTime ? formatLocalTime(endTime) : '';
  if (!endDate) return `${startDay}${start ? `, ${start}` : ''}, pick an end day`;

  const sameDay = startDate === endDate;
  const endDay = formatLocalDay(endDate);
  let hint = '';
  if (!start && !end) hint = 'pick the times';
  else if (!start) hint = 'pick the start time';
  else if (!end) hint = 'pick the end time';
  const suffix = hint ? `, ${hint}` : '';

  if (sameDay) {
    if (start && end) return `${startDay}, ${start} to ${end}`;
    return `${startDay}${start ? `, ${start}` : ''}${end ? `, ends ${end}` : ''}${suffix}`;
  }
  return `${startDay}${start ? `, ${start}` : ''} to ${endDay}${end ? `, ${end}` : ''}${suffix}`;
}

/** "22 Dec, 2:14 PM" */
export function formatPaymentTime(iso: string, timeZone: string): string {
  const d = new Date(iso);
  const date = parts(d, timeZone, { day: 'numeric', month: 'short' });
  return `${date.day} ${date.month}, ${formatTime(iso, timeZone)}`;
}

/** The values for `<input type="date">` and `<input type="time">`: "2027-01-09" and "10:00". */
export function toLocalInputs(iso: string, timeZone: string): { date: string; time: string } {
  const p = parts(new Date(iso), timeZone, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/** "America/Toronto" → "Toronto time" */
export function timeZoneLabel(timeZone: string): string {
  const city = timeZone.split('/').pop() ?? timeZone;
  return `${city.replace(/_/g, ' ')} time`;
}

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;

/** Real elapsed time between two instants, e.g. "32 hours" or "1 hour 30 minutes". */
export function formatDuration(startIso: string, endIso: string): string {
  const totalMinutes = Math.round(
    (new Date(endIso).getTime() - new Date(startIso).getTime()) / 60000,
  );
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes === 0
    ? plural(hours, 'hour')
    : `${plural(hours, 'hour')} ${plural(minutes, 'minute')}`;
}

/** "starts in 3 days", "starts in 5 hours", "starts in 30 minutes" */
export function startsInLabel(startIso: string, now: Date): string {
  const minutes = Math.max(0, Math.round((new Date(startIso).getTime() - now.getTime()) / 60000));
  if (minutes >= 24 * 60) return `starts in ${plural(Math.floor(minutes / (24 * 60)), 'day')}`;
  if (minutes >= 60) return `starts in ${plural(Math.floor(minutes / 60), 'hour')}`;
  return `starts in ${plural(minutes, 'minute')}`;
}
