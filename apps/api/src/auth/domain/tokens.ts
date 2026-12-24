import { createHash, randomBytes } from 'node:crypto';

/** Only this hash is ever stored; the raw value exists in the email link or the cookie. */
export function hashToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

/** 32 random bytes, base64url, plus the SHA-256 hex digest to store. */
export function newToken(): { raw: string; hash: string } {
  const raw = randomBytes(32).toString('base64url');
  return { raw, hash: hashToken(raw) };
}
