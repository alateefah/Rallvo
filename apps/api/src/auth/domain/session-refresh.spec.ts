import { shouldRefreshSession } from './session-refresh';

describe('shouldRefreshSession', () => {
  const now = new Date('2030-01-01T12:00:00Z');
  it('is false within the hour', () => {
    expect(shouldRefreshSession(new Date('2030-01-01T11:00:01Z'), now)).toBe(false);
  });
  it('is true at an hour or more', () => {
    expect(shouldRefreshSession(new Date('2030-01-01T11:00:00Z'), now)).toBe(true);
  });
});
