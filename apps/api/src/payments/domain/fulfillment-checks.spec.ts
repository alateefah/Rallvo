import { fulfillmentProblem, type FulfillmentContext } from './fulfillment-checks';

const start = new Date('2030-06-03T12:00:00Z');
const end = new Date('2030-06-03T18:00:00Z');
const now = new Date('2030-06-01T12:30:00Z');

const base = (): FulfillmentContext => ({
  payment: {
    id: 'pay1',
    outingId: 'o1',
    purchaserId: 'org1',
    amountMinor: 1499,
    currency: 'CAD',
    scheduleStartsAt: start,
    scheduleEndsAt: end,
    providerCheckoutSessionId: 'cs_1',
  },
  outing: {
    id: 'o1',
    organizerId: 'org1',
    status: 'payment_pending',
    startsAt: start,
    endsAt: end,
    hasEntitlement: false,
  },
  session: {
    amountSubtotal: 1499,
    currency: 'cad',
    sessionId: 'cs_1',
    paymentId: 'pay1',
    clientReferenceId: 'pay1',
  },
  capturedAt: new Date('2030-06-01T12:10:00Z'),
  now,
});

const change = (fn: (c: FulfillmentContext) => void): FulfillmentContext => {
  const c = base();
  fn(c);
  return c;
};

describe('fulfillmentProblem', () => {
  it('returns null (grant) when every check passes', () => {
    expect(fulfillmentProblem(base())).toBeNull();
  });

  it('wrong_owner: the payment belongs to another outing or purchaser', () => {
    expect(fulfillmentProblem(change((c) => (c.payment.purchaserId = 'other')))).toBe(
      'wrong_owner',
    );
    expect(fulfillmentProblem(change((c) => (c.payment.outingId = 'other')))).toBe('wrong_owner');
  });

  it('wrong_owner: the session names another payment or is not the payment’s own session', () => {
    expect(fulfillmentProblem(change((c) => (c.session.paymentId = 'other')))).toBe('wrong_owner');
    expect(fulfillmentProblem(change((c) => (c.session.clientReferenceId = 'other')))).toBe(
      'wrong_owner',
    );
    expect(fulfillmentProblem(change((c) => (c.session.sessionId = 'cs_other')))).toBe(
      'wrong_owner',
    );
  });

  it('missing session references, or a payment with no session id yet, are not a mismatch', () => {
    expect(
      fulfillmentProblem(
        change((c) => {
          c.session.paymentId = null;
          c.session.clientReferenceId = null;
        }),
      ),
    ).toBeNull();
    expect(
      fulfillmentProblem(change((c) => (c.payment.providerCheckoutSessionId = null))),
    ).toBeNull();
  });

  it('wrong_owner is checked first', () => {
    const c = change((x) => {
      x.payment.purchaserId = 'other';
      x.outing.status = 'canceled';
      x.outing.hasEntitlement = true;
    });
    expect(fulfillmentProblem(c)).toBe('wrong_owner');
  });

  it('outing_canceled: the outing was deleted', () => {
    expect(fulfillmentProblem(change((c) => (c.outing.status = 'canceled')))).toBe(
      'outing_canceled',
    );
  });

  it('duplicate_payment: another payment already gave an entitlement', () => {
    expect(fulfillmentProblem(change((c) => (c.outing.hasEntitlement = true)))).toBe(
      'duplicate_payment',
    );
  });

  it('schedule_changed: the dates no longer match the snapshot', () => {
    expect(
      fulfillmentProblem(change((c) => (c.outing.startsAt = new Date(start.getTime() + 60_000)))),
    ).toBe('schedule_changed');
    expect(
      fulfillmentProblem(change((c) => (c.outing.endsAt = new Date(end.getTime() + 60_000)))),
    ).toBe('schedule_changed');
  });

  it('amount_mismatch: wrong subtotal, missing subtotal or wrong currency', () => {
    expect(fulfillmentProblem(change((c) => (c.session.amountSubtotal = 999)))).toBe(
      'amount_mismatch',
    );
    expect(fulfillmentProblem(change((c) => (c.session.amountSubtotal = null)))).toBe(
      'amount_mismatch',
    );
    expect(fulfillmentProblem(change((c) => (c.session.currency = 'usd')))).toBe('amount_mismatch');
  });

  it('compares the currency case-insensitively', () => {
    expect(fulfillmentProblem(change((c) => (c.session.currency = 'CAD')))).toBeNull();
  });

  it('a capture at or after the start still grants (pay until the end)', () => {
    expect(fulfillmentProblem(change((c) => (c.capturedAt = start)))).toBeNull();
    expect(
      fulfillmentProblem(change((c) => (c.capturedAt = new Date(start.getTime() + 1)))),
    ).toBeNull();
  });

  it('captured before the start still grants when the webhook arrives after the start', () => {
    const c = change((x) => {
      x.capturedAt = new Date(start.getTime() - 60_000);
      x.now = new Date(start.getTime() + 60_000);
    });
    expect(fulfillmentProblem(c)).toBeNull();
  });

  it('an unknown capture time falls back to now, which is never earlier than the capture', () => {
    expect(fulfillmentProblem(change((c) => (c.capturedAt = null)))).toBeNull();
    const ended = change((c) => {
      c.capturedAt = null;
      c.now = end;
    });
    expect(fulfillmentProblem(ended)).toBe('outing_ended');
  });

  it('outing_ended: captured at or after the end', () => {
    expect(fulfillmentProblem(change((c) => (c.capturedAt = end)))).toBe('outing_ended');
  });

  it('captured before the end still grants when the webhook arrives after the end', () => {
    const c = change((x) => {
      x.now = new Date(end.getTime() + 60_000);
      x.capturedAt = new Date(end.getTime() - 60_000);
    });
    expect(fulfillmentProblem(c)).toBeNull();
  });
});
