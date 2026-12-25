import { ApiError } from './api';
import { cancelCheckoutErrorMessage, checkoutErrorMessage, outingFormError } from './outing-errors';

const err = (status: number, code?: string, field?: string) =>
  new ApiError(status, 'raw api text', code, field);

describe('outingFormError', () => {
  it('maps schedule codes to the field they are about', () => {
    expect(outingFormError(err(400, 'too_long', 'end'))).toMatchObject({
      target: 'end',
      message: expect.stringContaining('up to 7 days (168 hours)'),
    });
    expect(outingFormError(err(400, 'nonexistent_local_time', 'start'))).toMatchObject({
      target: 'start',
      message: "This time doesn't exist on that date (clocks change). Pick another time.",
    });
    expect(outingFormError(err(400, 'end_not_after_start'))).toMatchObject({ target: 'end' });
    expect(outingFormError(err(400, 'start_too_soon'))).toMatchObject({ target: 'start' });
    expect(outingFormError(err(400, 'invalid_time_zone'))).toMatchObject({ target: 'timeZone' });
  });

  it('maps every other code to a plain form-level message, never the raw one', () => {
    for (const [status, code] of [
      [409, 'dates_locked'],
      [409, 'field_locked'],
      [409, 'payment_pending'],
      [429, 'too_many_unpaid'],
      [429, 'rate_limited'],
      [409, 'outing_not_deletable'],
      [404, undefined],
      [500, undefined],
    ] as const) {
      const result = outingFormError(err(status, code));
      expect(result.target).toBe('form');
      expect(result.message).not.toMatch(/raw api text|_/);
    }
    expect(outingFormError(new TypeError('x')).message).toMatch(/reach Rallvo/);
  });
});

describe('too_many_unpaid', () => {
  it('names the limit and the ways out', () => {
    expect(outingFormError(err(429, 'too_many_unpaid')).message).toBe(
      'You have too many unpaid outings coming up. Pay for one, or delete a draft you no longer need, then try again.',
    );
  });
});

describe('401 on a write', () => {
  it('says the organizer was signed out, for forms, checkout and cancel', () => {
    const e = err(401);
    expect(outingFormError(e).message).toMatch(/signed out/i);
    expect(checkoutErrorMessage(e)).toMatch(/signed out/i);
    expect(cancelCheckoutErrorMessage(e)).toMatch(/signed out/i);
  });
});

describe('checkoutErrorMessage', () => {
  it('has a next step for each checkout error', () => {
    for (const code of ['already_paid', 'under_review', 'outing_ended', 'payments_unavailable']) {
      const msg = checkoutErrorMessage(err(code === 'payments_unavailable' ? 503 : 409, code));
      expect(msg).not.toMatch(/raw api text|_/);
      expect(msg.length).toBeGreaterThan(20);
    }
    expect(checkoutErrorMessage(err(400, 'outing_ended'))).toBe(
      'This outing has ended. Edit the dates to pay.',
    );
    expect(checkoutErrorMessage(new TypeError('x'))).toMatch(/reach Rallvo/);
  });
});
