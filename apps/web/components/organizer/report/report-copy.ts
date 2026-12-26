import { formatDateTime } from '@/lib/outing-format';

/** "Available until Sat 27 Dec, 4:00 PM (your report is deleted then)" in the outing's time zone. */
export function reportWindowLine(availableUntil: string, timeZone: string): string {
  return `Available until ${formatDateTime(availableUntil, timeZone, false)} (your report is deleted then)`;
}
