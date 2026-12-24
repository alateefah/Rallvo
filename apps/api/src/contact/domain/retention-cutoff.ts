/**
 * `now` minus `months` calendar months in UTC, clamped to the target month's last day
 * (31 Mar - 1 month = 28/29 Feb). `null` when `months` is not an integer of at least 1,
 * which means "retention not set".
 */
export function retentionCutoff(now: Date, months: number): Date | null {
  if (!Number.isInteger(months) || months < 1) return null;
  const total = now.getUTCFullYear() * 12 + now.getUTCMonth() - months;
  const year = Math.floor(total / 12);
  const month = total - year * 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const cutoff = new Date(now.getTime());
  cutoff.setUTCFullYear(year, month, Math.min(now.getUTCDate(), lastDay));
  return cutoff;
}
