import { isClosedDispute, shouldFlagDispute, toDisputeStatus } from './dispute-status';

describe('toDisputeStatus', () => {
  it('maps won and lost, and the closures that are not a chargeback loss', () => {
    expect(toDisputeStatus('won')).toBe('won');
    expect(toDisputeStatus('lost')).toBe('lost');
    expect(toDisputeStatus('warning_closed')).toBe('won');
    expect(toDisputeStatus('prevented')).toBe('won');
  });

  it('keeps every other status, and unknown, open', () => {
    for (const s of [
      'warning_needs_response',
      'warning_under_review',
      'needs_response',
      'under_review',
      'appeal_needs_response',
      'appeal_under_review',
      'unknown',
    ] as const) {
      expect(toDisputeStatus(s)).toBe('open');
    }
  });
});

describe('isClosedDispute', () => {
  it('won and lost are closed; none and open are not', () => {
    expect(isClosedDispute('won')).toBe(true);
    expect(isClosedDispute('lost')).toBe(true);
    expect(isClosedDispute('open')).toBe(false);
    expect(isClosedDispute('none')).toBe(false);
  });
});

describe('shouldFlagDispute', () => {
  const p = (status: string, reviewReason: string | null = null, resolved: Date | null = null) => ({
    status,
    reviewReason,
    reviewResolvedAt: resolved,
  });
  it('flags only a paid or partially refunded payment', () => {
    expect(shouldFlagDispute(p('paid'))).toBe(true);
    expect(shouldFlagDispute(p('partially_refunded'))).toBe(true);
    for (const s of ['refunded', 'failed', 'expired', 'pending']) {
      expect(shouldFlagDispute(p(s))).toBe(false);
    }
  });
  it('keeps an unresolved hold and reopens a resolved one', () => {
    expect(shouldFlagDispute(p('paid', 'schedule_changed'))).toBe(false);
    expect(shouldFlagDispute(p('paid', 'schedule_changed', new Date()))).toBe(true);
  });
});
