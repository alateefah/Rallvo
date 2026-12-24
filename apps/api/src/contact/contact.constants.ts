import { CONTACT_LIMITS } from '@rallvo/shared';

/** Per-route overrides of the global `ip` / `email` throttlers. */
export const CONTACT_THROTTLE = {
  ip: { limit: 5, ttl: 60 * 60 * 1000 },
  email: { limit: 3, ttl: 24 * 60 * 60 * 1000 },
};

/**
 * One ceiling for every caller together, so a botnet of fresh IPs and emails still hits it. Counts
 * stored enquiries only (honeypot hits and invalid bodies never reach it). Injected through
 * CONTACT_TOTAL_CAP so tests can lower it.
 */
export const CONTACT_TOTAL_LIMIT = { limit: 50, ttl: 24 * 60 * 60 * 1000 };

/** How long a request waits for the notification email before answering 202 anyway. */
export const CONTACT_NOTIFY_TIMEOUT_MS = 10_000;

export const CONTACT_FIELDS_MESSAGE = 'Check the highlighted fields.';
export const CONTACT_INVALID_MESSAGE = 'Invalid contact request';

export const NAME_REQUIRED = 'Enter your name.';
export const EMAIL_REQUIRED = 'Enter your email so we can reply.';
export const EMAIL_INVALID = 'Enter a valid email address.';
export const ORGANISATION_REQUIRED = 'Enter your resort or attraction.';
export const MESSAGE_INVALID = 'Enter your message as text.';
export const tooLong = (limit: number): string => `Use ${limit} characters or fewer.`;

export const NAME_TOO_LONG = tooLong(CONTACT_LIMITS.name);
export const EMAIL_TOO_LONG = tooLong(CONTACT_LIMITS.email);
export const ORGANISATION_TOO_LONG = tooLong(CONTACT_LIMITS.organisation);
export const MESSAGE_TOO_LONG = tooLong(CONTACT_LIMITS.message);

/** The first cleanup sweep runs this long after boot, then every interval. */
export const CONTACT_CLEANUP_STARTUP_DELAY_MS = 60_000;
export const CONTACT_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
/** Arbitrary key shared by every API instance; only one at a time holds it. Not RECONCILE_LOCK_KEY. */
export const CONTACT_CLEANUP_LOCK_KEY = 872_141_904;

/** Provider token for the shared WindowCap. */
export const CONTACT_TOTAL_CAP = Symbol('CONTACT_TOTAL_CAP');
