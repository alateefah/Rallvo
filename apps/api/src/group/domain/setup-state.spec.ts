import { hasValidPass, setupState } from './setup-state';

const now = new Date('2026-12-25T12:00:00Z');
const later = new Date('2026-12-26T12:00:00Z');
const ent = { suspendedAt: null, revokedAt: null };
const base = { outingStatus: 'scheduled', closedAt: null, endsAt: later, entitlement: ent };

describe('setupState', () => {
  it('unpaid without entitlement', () =>
    expect(setupState({ ...base, entitlement: null }, now)).toEqual({
      open: false,
      closedReason: 'unpaid',
    }));
  it('pass_inactive when suspended', () =>
    expect(setupState({ ...base, entitlement: { ...ent, suspendedAt: now } }, now)).toEqual({
      open: false,
      closedReason: 'pass_inactive',
    }));
  it('pass_inactive when revoked', () =>
    expect(setupState({ ...base, entitlement: { ...ent, revokedAt: now } }, now)).toEqual({
      open: false,
      closedReason: 'pass_inactive',
    }));
  it('ended when now >= endsAt', () =>
    expect(setupState({ ...base, endsAt: now }, now)).toEqual({
      open: false,
      closedReason: 'ended',
    }));
  it('open otherwise', () =>
    expect(setupState(base, now)).toEqual({ open: true, closedReason: null }));
  it('unpaid wins over ended', () =>
    expect(setupState({ ...base, entitlement: null, endsAt: now }, now).closedReason).toBe(
      'unpaid',
    ));
});

describe('hasValidPass', () => {
  it('false for null', () => expect(hasValidPass(null)).toBe(false));
  it('true for clean entitlement', () => expect(hasValidPass(ent)).toBe(true));
  it('false when revoked', () => expect(hasValidPass({ ...ent, revokedAt: now })).toBe(false));

  it('an organizer-ended outing is closed before endsAt', () =>
    expect(setupState({ ...base, outingStatus: 'completed' }, now)).toEqual({
      open: false,
      closedReason: 'ended',
    }));

  it('a set closedAt closes the group before endsAt', () =>
    expect(setupState({ ...base, closedAt: now }, now)).toEqual({
      open: false,
      closedReason: 'ended',
    }));

  it('closure wins over unpaid and an inactive pass', () => {
    expect(
      setupState({ ...base, outingStatus: 'completed', entitlement: null }, now).closedReason,
    ).toBe('ended');
    expect(
      setupState({ ...base, closedAt: now, entitlement: { ...ent, revokedAt: now } }, now)
        .closedReason,
    ).toBe('ended');
  });
});
