/** A quiet text action (same look as "Delete draft"). 44 px tall. */
export const QUIET_ACTION = 'inline-flex min-h-11 items-center text-sm font-medium underline';
export const DANGER_ACTION = `${QUIET_ACTION} text-coral-deep disabled:opacity-60`;
export const SUBSECTION_TITLE = 'text-base font-medium text-ink';
export const ROW = 'flex flex-wrap items-center justify-between gap-x-3 border-b border-rule py-1';

/** After a row disappears, move focus to a stable heading so keyboard users keep their place. */
export function focusHeading(id: string) {
  setTimeout(
    () => (document.getElementById(id) ?? document.getElementById('group-title'))?.focus(),
    0,
  );
}
