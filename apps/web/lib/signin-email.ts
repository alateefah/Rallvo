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

/** Posts the sign-in request. Resolves for any API answer; rejects only on a network failure. */
export async function requestSignInLink(email: string): Promise<void> {
  try {
    await apiFetch('/auth/sign-in', { method: 'POST', body: JSON.stringify({ email }) });
  } catch (error) {
    // The API answers the same whether or not the email exists; any HTTP answer counts as sent.
    if (!(error instanceof ApiError)) throw error;
  }
}
