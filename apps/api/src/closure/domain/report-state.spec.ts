import { REPORT_WINDOW_HOURS } from '@rallvo/shared';
import { reportAvailableUntil, reportState } from './report-state';

const closedAt = new Date('2026-12-27T16:00:00Z');
const HOUR = 3_600_000;
const open = { status: 'scheduled' as const, closedAt: null, purgedAt: null, hasEntitlement: true };
const closed = { ...open, closedAt };

describe('reportAvailableUntil', () => {
  it('is closedAt plus the report window', () => {
    expect(reportAvailableUntil(closedAt)).toEqual(
      new Date(closedAt.getTime() + REPORT_WINDOW_HOURS * HOUR),
    );
  });
  it('is null while the outing is open', () => expect(reportAvailableUntil(null)).toBeNull());
});

describe('reportState', () => {
  it('none for an outing that was never paid', () => {
    for (const status of ['draft', 'payment_pending', 'canceled'] as const) {
      expect(reportState({ ...open, status, hasEntitlement: false }, closedAt)).toBe('none');
    }
  });
  it('none for a scheduled outing without an entitlement', () =>
    expect(reportState({ ...open, hasEntitlement: false }, closedAt)).toBe('none'));
  it('pending for a paid outing that has not closed', () =>
    expect(reportState(open, closedAt)).toBe('pending'));
  it('available from closedAt until just before +24 h', () => {
    expect(reportState(closed, closedAt)).toBe('available');
    expect(
      reportState({ ...closed, status: 'completed' }, new Date(closedAt.getTime() + HOUR)),
    ).toBe('available');
    expect(reportState(closed, new Date(closedAt.getTime() + 24 * HOUR - 1))).toBe('available');
  });
  it('deleted from exactly +24 h even before cleanup has run', () => {
    expect(reportState(closed, new Date(closedAt.getTime() + 24 * HOUR))).toBe('deleted');
    expect(reportState(closed, new Date(closedAt.getTime() + 48 * HOUR))).toBe('deleted');
  });
  it('deleted once purged, even inside the window (deleted early)', () => {
    const purged = { ...closed, purgedAt: new Date(closedAt.getTime() + HOUR) };
    expect(reportState(purged, new Date(closedAt.getTime() + 2 * HOUR))).toBe('deleted');
  });
  it('a closed paid outing keeps its report when the pass was refunded (entitlement remains)', () =>
    expect(reportState({ ...closed, status: 'completed' }, closedAt)).toBe('available'));
});

describe('reportState after an early delete', () => {
  it('is deleted at once, even while the purge is still retrying', () => {
    const closedAt = new Date('2030-06-01T12:00:00Z');
    const input = { ...open, status: 'completed' as const, closedAt, reportDeletedEarly: true };
    expect(reportState(input, new Date(closedAt.getTime() + 3_600_000))).toBe('deleted');
  });
});
