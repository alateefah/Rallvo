const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

/**
 * Throws unless seeding is clearly safe: APP_ENV is exactly "local" (set explicitly, so a
 * missing variable never counts) and DATABASE_URL points at this machine. Messages never
 * include the URL.
 */
export function assertSeedAllowed(env: Record<string, string | undefined>): void {
  if (env.APP_ENV !== 'local') {
    throw new Error('Refusing to seed: set APP_ENV=local explicitly');
  }
  let host: string;
  try {
    host = new URL(env.DATABASE_URL ?? '').hostname;
  } catch {
    throw new Error('Refusing to seed: DATABASE_URL is missing or not a valid URL');
  }
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error('Refusing to seed: DATABASE_URL host is not localhost or 127.0.0.1');
  }
}
