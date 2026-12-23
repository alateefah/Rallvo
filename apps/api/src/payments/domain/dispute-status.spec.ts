import { toDisputeStatus } from './dispute-status';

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
