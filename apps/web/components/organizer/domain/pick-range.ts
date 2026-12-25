import type { LocalRange } from './local-range';

/**
 * The spec's picking rules: the first tap sets the start and clears the end; the next tap on or
 * after the start sets the end; a tap before the start, or any tap once both days are set,
 * starts again from that day. Days are "YYYY-MM-DD".
 */
export function pickRange(value: LocalRange, day: string): LocalRange {
  const pickingEnd = value.startDate !== '' && value.endDate === '';
  if (pickingEnd && day >= value.startDate) return { ...value, endDate: day };
  return { ...value, startDate: day, endDate: '' };
}
