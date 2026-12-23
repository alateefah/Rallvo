import type { CookieOptions } from 'express';
import { SESSION_LIFETIME_MS } from './domain/session-refresh';

/** The one definition of the session cookie's flags, shared by verify, refresh and sign-out. */
export function sessionCookieOptions(appEnv: string | undefined): CookieOptions {
  return { httpOnly: true, sameSite: 'lax', path: '/', secure: appEnv !== 'local' };
}

export function sessionCookieSetOptions(appEnv: string | undefined): CookieOptions {
  return { ...sessionCookieOptions(appEnv), maxAge: SESSION_LIFETIME_MS };
}
