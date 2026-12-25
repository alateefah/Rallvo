import type { LocalRange } from './domain/local-range';

export interface WhenFieldProps {
  value: LocalRange;
  onChange: (next: LocalRange) => void;
  timeZone: string;
  locked: boolean;
  /** Error and lock ids, joined by the form. */
  describedBy?: string;
  invalid: boolean;
  /** A note under the label (the form's lock note), with the id its aria-describedby points at. */
  hint?: string;
  hintId?: string;
  /** Tests only: the instant treated as now. */
  now?: Date;
}
