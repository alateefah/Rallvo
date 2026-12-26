/** The report read takes a share lock and reads a whole outing; give it more than Prisma's 5 s. */
export const REPORT_TX_TIMEOUT_MS = 15_000;
