const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/**
 * The calendar day button's accessible name, e.g. "Today, Thursday 24 December 2026, selected".
 * The visible day number stays its own word, so the name contains the visible text (WCAG 2.5.3).
 * Mirrors react-day-picker's default state words.
 */
export function dayButtonLabel(date: Date, modifiers: { today?: boolean; selected?: boolean }) {
  let label = `${WEEKDAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
  if (modifiers.today) label = `Today, ${label}`;
  if (modifiers.selected) label = `${label}, selected`;
  return label;
}
