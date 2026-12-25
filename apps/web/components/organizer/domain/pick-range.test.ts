import { pickRange } from './pick-range';
import type { LocalRange } from './local-range';

const base: LocalRange = { startDate: '', startTime: '10:07', endDate: '', endTime: '16:00' };

describe('pickRange', () => {
  it('with no start, sets the start and clears the end', () => {
    expect(pickRange(base, '2026-12-26')).toEqual({
      ...base,
      startDate: '2026-12-26',
      endDate: '',
    });
  });
  it('picking the end with a later day sets the end', () => {
    expect(pickRange({ ...base, startDate: '2026-12-26' }, '2026-12-28')).toEqual({
      ...base,
      startDate: '2026-12-26',
      endDate: '2026-12-28',
    });
  });
  it('the same day makes start equal end', () => {
    const r = pickRange({ ...base, startDate: '2026-12-26' }, '2026-12-26');
    expect(r.startDate).toBe('2026-12-26');
    expect(r.endDate).toBe('2026-12-26');
  });
  it('an earlier day restarts from it', () => {
    expect(pickRange({ ...base, startDate: '2026-12-26' }, '2026-12-24')).toEqual({
      ...base,
      startDate: '2026-12-24',
      endDate: '',
    });
  });
  it('with both days set, restarts and keeps the times', () => {
    expect(
      pickRange({ ...base, startDate: '2026-12-26', endDate: '2026-12-28' }, '2026-12-30'),
    ).toEqual({ ...base, startDate: '2026-12-30', endDate: '' });
  });
});
