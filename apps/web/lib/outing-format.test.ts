import {
  formatDateTime,
  formatDuration,
  formatPaymentTime,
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
});
