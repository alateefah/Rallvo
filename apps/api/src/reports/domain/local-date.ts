/** The calendar date of `at` in `timeZone`, as a UTC-midnight Date (for a date-only column). */
export function localDate(at: Date, timeZone: string): Date {
  const iso = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
  return new Date(`${iso}T00:00:00.000Z`);
}
