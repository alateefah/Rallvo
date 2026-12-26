/**
 * How old a whereabouts report is, and when it stops being trustworthy.
 * Pure functions (no React) so the rules are unit-tested on their own.
 */

import { FRESH_MINUTES } from '@rallvo/shared';

/** A report older than this is shown as "out of date", whatever its status. */
export const STALE_AFTER_MINUTES = FRESH_MINUTES;

const MINUTE_MS = 60_000;

export function minutesSince(reportedAt: number, now: number): number {
  return Math.max(0, Math.floor((now - reportedAt) / MINUTE_MS));
}

export function isStale(reportedAt: number | null, now: number): boolean {
  return reportedAt !== null && minutesSince(reportedAt, now) >= STALE_AFTER_MINUTES;
}

/** "just now", "8 min ago", "1 h 5 min ago". */
export function formatAgo(reportedAt: number, now: number): string {
  const minutes = minutesSince(reportedAt, now);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h ago` : `${hours} h ${rest} min ago`;
}

/** Short duration for the stale badge: "40 min", "1 h 5 min". */
export function formatAge(reportedAt: number, now: number): string {
  return formatAgo(reportedAt, now).replace(/ ago$/, '');
}

/** Wall-clock time in the viewer's locale, e.g. "10:02 AM". */
export function formatClock(at: number): string {
  return new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' }).format(new Date(at));
}
