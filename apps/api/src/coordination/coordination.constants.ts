import { ALERT_WINDOW_MINUTES, CLOSED_ALERT_VISIBLE_MINUTES } from '@rallvo/shared';

/** Closed questions stay on the dashboard this long after they close. */
export const CLOSED_QUESTION_VISIBLE_MS = 60 * 60_000;

/** At most this many writes per participant per minute (in memory, per API instance). */
export const ACTION_LIMIT = 30;
export const ACTION_WINDOW_MS = 60_000;

/** At most this many new questions per person per window (counted in the database). */
export const QUESTION_LIMIT = 5;
export const QUESTION_WINDOW_MS = 15 * 60_000;

/** The report/reply kinds that may carry a place. */
export const PLACE_KINDS = ['with_me', 'can_see', 'saw_earlier'] as const;

/** Alert writes (raise, respond, close) per participant per minute; separate from ACTION_LIMIT. */
export const ALERT_ACTION_LIMIT = 20;
export const ALERT_ACTION_WINDOW_MS = 60_000;

/** The per-person alert limit window (counted in the database). */
export const ALERT_WINDOW_MS = ALERT_WINDOW_MINUTES * 60_000;

/** Closed alerts stay on the dashboard this long after they close. */
export const CLOSED_ALERT_VISIBLE_MS = CLOSED_ALERT_VISIBLE_MINUTES * 60_000;

/** The alert response kinds that are statements about where the child is (they write a report). */
export const ALERT_REPORT_KINDS = ['can_see', 'saw_earlier', 'with_child'] as const;

/** Device receipts: at most this many per window, per API instance (not per IP). */
export const RECEIPT_LIMIT = 600;
export const RECEIPT_WINDOW_MS = 60_000;

/** At most this many new updates per person per window (counted in the database). */
export const UPDATE_LIMIT = 5;
export const UPDATE_WINDOW_MS = 15 * 60_000;

/** At most one update push per outing in this window; the update itself always posts. */
export const UPDATE_PUSH_GAP_MS = 2 * 60_000;

/** The first read carries this many activity entries; each page after it carries ACTIVITY_PAGE_SIZE. */
export const ACTIVITY_FIRST_SIZE = 20;
export const ACTIVITY_PAGE_SIZE = 50;
