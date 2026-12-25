import { ApiError } from './api';
import {
  cancelCheckoutErrorMessage,
  checkoutErrorMessage,
  groupErrorMessage,
  notificationsErrorMessage,
  outingFormError,
} from './outing-errors';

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

describe('groupErrorMessage', () => {
  const CODES: Array<[number, string]> = [
    [404, 'invite_unavailable'],
    [409, 'group_closed'],
    [409, 'group_full'],
    [429, 'too_many_requests'],
    [404, 'not_a_member'],
    [409, 'member_not_pending'],
    [409, 'member_not_approved'],
    [400, 'invalid_guardian'],
    [409, 'child_limit'],
    [400, 'invalid_name'],
    [400, 'guardian_confirmation_required'],
    [403, 'request_declined'],
  ];

  it('gives every group code a plain message that says what to do next', () => {
    const seen = new Set<string>();
    for (const [status, code] of CODES) {
      const message = groupErrorMessage(err(status, code));
      expect(message).not.toMatch(/raw api text|_/);
      expect(message.length).toBeGreaterThan(20);
      seen.add(message);
    }
    expect(seen.size).toBe(CODES.length);
  });

  it('uses the exact name-length message', () => {
    expect(groupErrorMessage(err(400, 'invalid_name'))).toBe('Use 1 to 40 characters.');
  });

  it('handles signed-out, network and unknown failures', () => {
    expect(groupErrorMessage(err(401))).toMatch(/signed out/);
    expect(groupErrorMessage(new TypeError('x'))).toMatch(/reach Rallvo/);
    expect(groupErrorMessage(err(500))).toBe('Something went wrong. Try again.');
  });
});

describe('notificationsErrorMessage', () => {
  it('says the 429 copy from the spec', () => {
    expect(notificationsErrorMessage(err(429, 'too_many_tests'))).toBe(
      'Too many tests. Wait a few minutes and try again.',
    );
  });
  it('gives each notification code its own next step', () => {
    for (const code of [
      'invalid_subscription',
      'no_subscription',
      'test_not_sent',
      'subscription_gone',
      'push_failed',
    ]) {
      const msg = notificationsErrorMessage(err(409, code));
      expect(msg).not.toBe('Something went wrong. Try again.');
      expect(msg).not.toContain('raw api text');
    }
  });
  it('falls back to the group messages', () => {
    expect(notificationsErrorMessage(err(409, 'group_closed'))).toBe(
      'Group setup is closed for this outing.',
    );
    expect(notificationsErrorMessage(new TypeError('x'))).toContain("couldn't reach Rallvo");
  });
});
