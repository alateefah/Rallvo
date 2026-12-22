/**
 * Which deployment this build is for, and whether search engines may index it.
 *
 * Production is recognised in two ways, so a missing variable can never quietly
 * de-index rallvo.com:
 *   1. NEXT_PUBLIC_SITE_ENV=production (explicit; also works off Vercel), or
 *   2. NEXT_PUBLIC_SITE_ENV unset and Vercel's own VERCEL_ENV=production.
 * Everything else (staging, previews, local) is never indexed.
 *
 * Server-side only for the Vercel fallback: VERCEL_ENV is not exposed to the browser.
 */
export type SiteEnv = 'production' | 'staging' | 'local';

export function getSiteEnv(
  explicit = process.env.NEXT_PUBLIC_SITE_ENV,
  vercelEnv = process.env.VERCEL_ENV,
): SiteEnv {
  if (explicit === 'production' || explicit === 'staging' || explicit === 'local') return explicit;
  if (vercelEnv === 'production') return 'production';
  if (vercelEnv === 'preview') return 'staging';
  return 'local';
}

/**
 * Throws when a Vercel production build is explicitly labelled as something
 * else, e.g. staging's value copied into the Production environment. Called
 * from next.config so the build fails instead of the live site going noindex.
 */
export function assertSiteEnvConsistent(
  explicit = process.env.NEXT_PUBLIC_SITE_ENV,
  vercelEnv = process.env.VERCEL_ENV,
): void {
  if (vercelEnv === 'production' && explicit && explicit !== 'production') {
    throw new Error(
      `NEXT_PUBLIC_SITE_ENV is "${explicit}" on a Vercel production build; expected "production" or unset.`,
    );
  }
}

export function isIndexable(env: SiteEnv = getSiteEnv()): boolean {
  return env === 'production';
}

export function getSiteUrl(value = process.env.NEXT_PUBLIC_APP_URL): string {
  return value || 'https://rallvo.com';
}
