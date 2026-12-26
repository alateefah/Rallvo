import { newToken } from '../../auth/domain/tokens';

/** A one-time device-receipt token: 32 random bytes, base64url; only its SHA-256 hex is stored. */
export function newReceiptToken(): { token: string; hash: string } {
  const { raw, hash } = newToken();
  return { token: raw, hash };
}

const RECEIPT_TOKEN_FORMAT = /^[A-Za-z0-9_-]{43}$/;

/** True for a 43-character base64url string, the shape of `newReceiptToken().token`. */
export function isReceiptToken(value: unknown): value is string {
  return typeof value === 'string' && RECEIPT_TOKEN_FORMAT.test(value);
}

export { hashToken as hashReceiptToken } from '../../auth/domain/tokens';
