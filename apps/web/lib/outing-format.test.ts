import {
  formatDateTime,
  formatDuration,
  formatLocalRange,
  formatPaymentTime,
  formatRange,
  startsInLabel,
  timeZoneLabel,
  toLocalInputs,
} from './outing-format';

describe('outing-format', () => {
  it('formats an instant in the outing time zone', () => {
    expect(formatDateTime('2027-01-09T15:00:00.000Z', 'America/Toronto')).toBe(
      'Sat 9 Jan 2027, 10:00 AM',
    );
    expect(formatDateTime('2027-01-09T15:00:00.000Z', 'America/Toronto', false)).toBe(
      'Sat 9 Jan, 10:00 AM',
    );
  });

  it('gives local date and time inputs for an instant', () => {
    expect(toLocalInputs('2027-01-09T15:00:00.000Z', 'America/Toronto')).toEqual({
      date: '2027-01-09',
      time: '10:00',
    });
    expect(toLocalInputs('2027-01-09T05:30:00.000Z', 'America/Toronto')).toEqual({
      date: '2027-01-09',
      time: '00:30',
    });
  });

  it('names the time zone and the duration', () => {
    expect(timeZoneLabel('America/Toronto')).toBe('Toronto time');
    expect(timeZoneLabel('America/Port_of_Spain')).toBe('Port of Spain time');
    expect(formatDuration('2027-01-09T15:00:00.000Z', '2027-01-10T23:00:00.000Z')).toBe('32 hours');
    expect(formatDuration('2027-01-09T15:00:00.000Z', '2027-01-09T16:00:00.000Z')).toBe('1 hour');
    expect(formatDuration('2027-01-09T15:00:00.000Z', '2027-01-09T16:30:00.000Z')).toBe(
      '1 hour 30 minutes',
    );
  });

  it('says how long until the start', () => {
    const now = new Date('2027-01-06T15:00:00.000Z');
    expect(startsInLabel('2027-01-09T15:00:00.000Z', now)).toBe('starts in 3 days');
    expect(startsInLabel('2027-01-07T15:00:00.000Z', now)).toBe('starts in 1 day');
    expect(startsInLabel('2027-01-06T20:00:00.000Z', now)).toBe('starts in 5 hours');
    expect(startsInLabel('2027-01-06T15:30:00.000Z', now)).toBe('starts in 30 minutes');
  });

  it('shows the UTC offset only for a repeated fall-back time (spec section 2)', () => {
    // Toronto, 7 Nov 2027: 1:30 AM happens twice (EDT then EST).
    expect(formatDateTime('2027-11-07T05:30:00.000Z', 'America/Toronto')).toBe(
      'Sun 7 Nov 2027, 1:30 AM (UTC−4)',
    );
    expect(formatDateTime('2027-11-07T06:30:00.000Z', 'America/Toronto')).toBe(
      'Sun 7 Nov 2027, 1:30 AM (UTC−5)',
    );
    expect(formatDateTime('2027-11-07T08:30:00.000Z', 'America/Toronto')).toBe(
      'Sun 7 Nov 2027, 3:30 AM',
    );
  });

  it('formats a payment time as day month, time', () => {
    expect(formatPaymentTime('2026-12-22T19:14:00.000Z', 'America/Toronto')).toBe(
      '22 Dec, 2:14 PM',
    );
  });

  describe('formatRange', () => {
    it('joins a same-day range with "to"', () => {
      expect(
        formatRange('2026-12-25T14:00:00.000Z', '2026-12-25T21:00:00.000Z', 'America/Toronto'),
      ).toBe('Fri 25 Dec, 9:00 AM to 4:00 PM');
    });

    it('joins a two-day range with "to"', () => {
      expect(
        formatRange('2026-12-25T14:00:00.000Z', '2026-12-26T21:00:00.000Z', 'America/Toronto'),
      ).toBe('Fri 25 Dec, 9:00 AM to Sat 26 Dec, 4:00 PM');
    });
  });

  describe('formatLocalRange', () => {
    it('shows a full two-day range', () => {
      expect(formatLocalRange('2026-12-26', '10:00', '2026-12-28', '16:00')).toBe(
        'Sat 26 Dec, 10:00 AM to Mon 28 Dec, 4:00 PM',
      );
    });
    it('shows a same-day range', () => {
      expect(formatLocalRange('2026-12-26', '10:00', '2026-12-26', '16:00')).toBe(
        'Sat 26 Dec, 10:00 AM to 4:00 PM',
      );
    });
    it('prompts for an end day', () => {
      expect(formatLocalRange('2026-12-26', '', '', '')).toBe('Sat 26 Dec, pick an end day');
    });
    it('prompts for the times when only days are set', () => {
      expect(formatLocalRange('2026-12-26', '', '2026-12-28', '')).toBe(
        'Sat 26 Dec to Mon 28 Dec, pick the times',
      );
    });
    it('prompts for the start time only', () => {
      expect(formatLocalRange('2026-12-26', '', '2026-12-28', '16:00')).toBe(
        'Sat 26 Dec to Mon 28 Dec, 4:00 PM, pick the start time',
      );
    });
    it('prompts for the end time only', () => {
      expect(formatLocalRange('2026-12-26', '10:00', '2026-12-28', '')).toBe(
        'Sat 26 Dec, 10:00 AM to Mon 28 Dec, pick the end time',
      );
    });
    it('same day, end time only: says when it ends and asks for the start', () => {
      expect(formatLocalRange('2026-12-26', '', '2026-12-26', '16:00')).toBe(
        'Sat 26 Dec, ends 4:00 PM, pick the start time',
      );
    });
    it('same day, start time only: asks for the end time', () => {
      expect(formatLocalRange('2026-12-26', '10:00', '2026-12-26', '')).toBe(
        'Sat 26 Dec, 10:00 AM, pick the end time',
      );
    });
    it('asks for a start day when only an end day is set', () => {
      expect(formatLocalRange('', '', '2026-12-28', '')).toBe('Mon 28 Dec, pick a start day');
    });
    it('is empty when nothing is set', () => {
      expect(formatLocalRange('', '', '', '')).toBe('');
    });
    it('formats minutes and midnight hours in 12-hour style', () => {
      expect(formatLocalRange('2026-12-26', '10:07', '2026-12-26', '16:00')).toContain('10:07 AM');
      expect(formatLocalRange('2026-12-26', '00:30', '2026-12-26', '16:00')).toContain('12:30 AM');
    });
  });
});
