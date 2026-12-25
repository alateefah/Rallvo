import { dayButtonLabel } from './day-button-label';

describe('dayButtonLabel', () => {
  it('puts the day number in as its own word, day before month', () => {
    const label = dayButtonLabel(new Date(2026, 11, 24), {});
    expect(label).toBe('Thursday 24 December 2026');
    expect(label).toMatch(/\b24\b/);
  });

  it('adds the today and selected words like the library default', () => {
    expect(dayButtonLabel(new Date(2027, 0, 1), { today: true, selected: true })).toBe(
      'Today, Friday 1 January 2027, selected',
    );
  });
});
