/**
 * Whether a request is a container or load-balancer health probe. Express matches
 * routes case-insensitively and with or without a trailing slash, so probes may
 * spell the path any of those ways. Probes are kept out of request logs and traces.
 */
export function isHealthProbe(url: string | undefined): boolean {
  const path = (url ?? '').split(/[?#]/)[0] ?? '';
  return path.replace(/\/+$/, '').toLowerCase() === '/health';
}

/** The probe's route pattern, exactly (Sentry matches plain strings as substrings). */
export const HEALTH_ROUTE = /^\/health$/;
