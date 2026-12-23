import { isDefiniteFailure } from './provider-failure';

describe('isDefiniteFailure', () => {
  it.each([400, 401, 402, 403, 404, 422, 429])('%d is definite', (statusCode) => {
    expect(isDefiniteFailure({ statusCode })).toBe(true);
  });

  it('an idempotency_error is ambiguous even though it is a 400', () => {
    expect(isDefiniteFailure({ statusCode: 400, stripeType: 'idempotency_error' })).toBe(false);
    expect(isDefiniteFailure({ statusCode: 400, stripeType: 'invalid_request_error' })).toBe(true);
  });

  it.each([null, 408, 409, 500, 502, 503, 504])('%s is ambiguous', (statusCode) => {
    expect(isDefiniteFailure({ statusCode })).toBe(false);
  });
});
