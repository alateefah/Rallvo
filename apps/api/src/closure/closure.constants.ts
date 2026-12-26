/** The sweep runs every minute, first a short while after boot. */
export const CLOSURE_SWEEP_INTERVAL_MS = 60_000;
export const CLOSURE_SWEEP_STARTUP_DELAY_MS = 15_000;

/** Most outings handled per tick, so one busy tick cannot run long. */
export const CLOSURE_BATCH_LIMIT = 50;
export const PURGE_BATCH_LIMIT = 20;

/** Closure and warning transactions get more than Prisma's 5 s default. */
export const CLOSURE_TX_TIMEOUT_MS = 30_000;

/** The purge transaction deletes a whole outing's group data, so it gets 120 s. */
export const PURGE_TX_TIMEOUT_MS = 120_000;

/** Provider token for the cleanup step, bound to PurgeService. */
export const PURGE_RUNNER = Symbol('PURGE_RUNNER');

/** The report email is best effort; give up on a hung provider after this long. */
export const REPORT_EMAIL_TIMEOUT_MS = 10_000;

/** Concurrent closing-warning pushes per tick. */
export const WARNING_PUSH_CONCURRENCY = 10;
