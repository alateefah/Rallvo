import { getSiteEnv, type SiteEnv } from './site-env';

const DEFAULT_API_URL = 'http://localhost:3001';

/**
 * Base URL of the Rallvo API (no trailing slash). Read at call time, so tests can change it.
 * The literal `process.env.NEXT_PUBLIC_API_URL` is what Next inlines into the browser bundle.
 */
export function getApiUrl(): string {
  return (process.env.NEXT_PUBLIC_API_URL || DEFAULT_API_URL).replace(/\/+$/, '');
}

/**
 * Throws when the organizer app is switched on (ORGANIZER_APP_ENABLED=true in the build
 * environment) on a non-local build with NEXT_PUBLIC_API_URL unset, so the browser can never
 * silently call localhost. With the flag off the build always passes. Called from next.config.
 */
export function assertApiUrlConfigured(
  apiUrl: string | undefined = process.env.NEXT_PUBLIC_API_URL,
  siteEnv: SiteEnv = getSiteEnv(),
  organizerEnabled: string | undefined = process.env.ORGANIZER_APP_ENABLED,
): void {
  if (organizerEnabled === 'true' && !apiUrl && siteEnv !== 'local') {
    throw new Error(
      `NEXT_PUBLIC_API_URL must be set on a ${siteEnv} build when ORGANIZER_APP_ENABLED is true.`,
    );
  }
}

/**
 * Client-side hint that the organizer app is on. It only decides what to show in the browser;
 * the real gate is the server-only ORGANIZER_APP_ENABLED in the organizer layout.
 */
export function isOrganizerAppEnabledClient(): boolean {
  return process.env.NEXT_PUBLIC_ORGANIZER_APP_ENABLED === 'true';
}
