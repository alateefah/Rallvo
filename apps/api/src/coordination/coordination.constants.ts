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
