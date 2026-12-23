import { ApiError, apiFetch } from './api';

const KEY = 'rallvo.signin.email';

// The address is kept in sessionStorage (not the URL) so it never lands in history or logs.
export function rememberSignInEmail(email: string): void {
  try {
    sessionStorage.setItem(KEY, email);
  } catch {
    // Storage unavailable (private mode): the check-email screen falls back to generic copy.
  }
}

export function recallSignInEmail(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Posts the sign-in request. Resolves only on a 2xx answer; any other outcome throws. */
export async function requestSignInLink(email: string): Promise<void> {
  // The API answers 202 whether or not the email exists, so a 2xx never reveals an account.
  await apiFetch('/auth/sign-in', { method: 'POST', body: JSON.stringify({ email }) });
}

/** What to tell the visitor when no sign-in email was sent. */
export function signInErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 429) return 'Too many sign-in requests. Wait a few minutes and try again.';
    if (error.status === 503) return "We couldn't send the email just now. Try again in a minute.";
  }
  return 'Something went wrong. Try again.';
}
