import { fromPickerDate, lastEndDay, todayInZone, toPickerDate } from './when-dates';

describe('todayInZone', () => {
  const now = new Date('2026-12-25T05:00:00Z');
  it('reads the date in the given zone', () => {
    expect(todayInZone('Pacific/Honolulu', now)).toBe('2026-12-24');
    expect(todayInZone('America/Toronto', now)).toBe('2026-12-25');
  });
  it('returns an empty string for an empty zone', () => {
    expect(todayInZone('', now)).toBe('');
  });
});

describe('lastEndDay', () => {
  const tz = 'America/Toronto';
  it('allows 7 days from the start', () => {
    expect(lastEndDay('2026-12-26', '10:00', tz)).toBe('2027-01-02');
  });
  it('counts from 00:00 when there is no start time', () => {
    expect(lastEndDay('2026-12-26', '', tz)).toBe('2027-01-02');
  });
  it('keeps the next day closed for a late start', () => {
    expect(lastEndDay('2026-12-26', '23:30', tz)).toBe('2027-01-02');
  });
  it('uses 168 real hours across a spring-forward change', () => {
    expect(lastEndDay('2027-03-07', '23:30', tz)).toBe('2027-03-15');
  });
  it('handles a 2-hour clock change', () => {
    expect(lastEndDay('2027-03-21', '22:30', 'Antarctica/Troll')).toBe('2027-03-29');
  });
  it('returns an empty string without a zone or start day', () => {
    expect(lastEndDay('2026-12-26', '10:00', '')).toBe('');
    expect(lastEndDay('', '10:00', tz)).toBe('');
  });
});

describe('picker date conversion', () => {
  it('builds a local-midnight Date', () => {
    const d = toPickerDate('2026-12-26');
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 11, 26]);
  });
  it('round-trips', () => {
    for (const ymd of ['2026-12-26', '2027-03-14', '2027-11-07']) {
      expect(fromPickerDate(toPickerDate(ymd))).toBe(ymd);
    }
  });
});
