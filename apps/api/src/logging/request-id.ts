/** Header a proxy or client may send, and that every response carries back. */
export const REQUEST_ID_HEADER = 'x-request-id';

/**
 * An incoming id is kept only when it is a plain token of sane length, so a
 * client cannot forge log fields, inject line breaks or flood log storage.
 */
const SAFE_REQUEST_ID = /^[A-Za-z0-9._:-]{8,128}$/;

/**
 * The caller's own request id, if it sent a well-formed one. It is logged next
 * to the API's id but never replaces it: any caller can send any value, so it
 * cannot be the key that ties a user's report to its log line.
 */
export function readClientRequestId(header: string | string[] | undefined): string | undefined {
  const incoming = Array.isArray(header) ? header[0] : header;
  return incoming && SAFE_REQUEST_ID.test(incoming) ? incoming : undefined;
}
