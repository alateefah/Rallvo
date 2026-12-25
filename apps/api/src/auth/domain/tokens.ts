import { createHash, randomBytes } from 'node:crypto';

/**
 * Only this hash is ever stored; the raw value exists in the email link or the cookie. The one
 * exception: group invitation tokens are stored as-is so the organizer can copy the link again;
 * they only let someone ask to join (approval is still required). Spec decision 2.
 */
export function hashToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

/** 32 random bytes, base64url, plus the SHA-256 hex digest to store. */
export function newToken(): { raw: string; hash: string } {
  const raw = randomBytes(32).toString('base64url');
  return { raw, hash: hashToken(raw) };
}
