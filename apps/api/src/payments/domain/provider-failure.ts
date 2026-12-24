/**
 * A definite failure means Stripe rejected the request, so no session exists. Anything else (no
 * status, a timeout, a conflict, a 5xx) is ambiguous: the session may have been created.
 */
export function isDefiniteFailure(error: {
  statusCode: number | null;
  stripeType?: string | null;
}): boolean {
  // An idempotency error is a 400, but it says the key was already used with other parameters: an
  // earlier session may exist, so it is ambiguous.
  if (error.stripeType === 'idempotency_error') return false;
  const code = error.statusCode;
  return code !== null && code >= 400 && code < 500 && code !== 408 && code !== 409;
}
