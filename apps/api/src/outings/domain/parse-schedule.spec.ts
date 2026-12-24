import { MAX_DURATION_HOURS, parseSchedule } from './parse-schedule';
import { ScheduleError } from './schedule-error';

const NOW = new Date('2027-01-01T00:00:00Z');
const TZ = 'America/Toronto';

function codeOf(fn: () => unknown): ScheduleError {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ScheduleError);
    return e as ScheduleError;
  }
  throw new Error('expected ScheduleError');
}

describe('parseSchedule', () => {
  it('converts local times to UTC instants', () => {
    const r = parseSchedule(
      { startLocal: '2027-02-01T10:00', endLocal: '2027-02-01T12:00', timeZone: TZ },
      NOW,
    );
    expect(r.startsAt.toISOString()).toBe('2027-02-01T15:00:00.000Z');
    expect(r.endsAt.toISOString()).toBe('2027-02-01T17:00:00.000Z');
  });

  it('allows exactly 168 hours', () => {
    expect(MAX_DURATION_HOURS).toBe(168);
    expect(() =>
      parseSchedule(
        { startLocal: '2027-02-01T10:00', endLocal: '2027-02-08T10:00', timeZone: TZ },
        NOW,
      ),
    ).not.toThrow();
  });

  it('rejects 168 hours plus one minute with too_long', () => {
    const e = codeOf(() =>
      parseSchedule(
        { startLocal: '2027-02-01T10:00', endLocal: '2027-02-08T10:01', timeZone: TZ },
        NOW,
      ),
    );
    expect(e.code).toBe('too_long');
  });

  it('rejects end equal to start', () => {
    const e = codeOf(() =>
      parseSchedule(
        { startLocal: '2027-02-01T10:00', endLocal: '2027-02-01T10:00', timeZone: TZ },
        NOW,
      ),
    );
    expect(e.code).toBe('end_not_after_start');
  });

  it('rejects end before start', () => {
    const e = codeOf(() =>
      parseSchedule(
        { startLocal: '2027-02-01T10:00', endLocal: '2027-02-01T09:00', timeZone: TZ },
        NOW,
      ),
    );
    expect(e.code).toBe('end_not_after_start');
  });

  it('rejects an unknown time zone', () => {
    const e = codeOf(() =>
      parseSchedule(
        { startLocal: '2027-02-01T10:00', endLocal: '2027-02-01T12:00', timeZone: 'Mars/Base' },
        NOW,
      ),
    );
    expect(e.code).toBe('invalid_time_zone');
  });

  it.each(['Asia/Kolkata', 'Asia/Calcutta', 'Europe/Kyiv', 'Etc/UTC', 'UTC'])(
    'accepts time zone %s',
    (timeZone) => {
      expect(() =>
        parseSchedule(
          { startLocal: '2027-02-01T10:00', endLocal: '2027-02-01T12:00', timeZone },
          NOW,
        ),
      ).not.toThrow();
    },
  );

  it.each(['Mars/Base', ''])('rejects time zone %j', (timeZone) => {
    const e = codeOf(() =>
      parseSchedule(
        { startLocal: '2027-02-01T10:00', endLocal: '2027-02-01T12:00', timeZone },
        NOW,
      ),
    );
    expect(e.code).toBe('invalid_time_zone');
  });

  it('rejects a nonexistent time in a 30-minute DST gap (Lord Howe)', () => {
    const e = codeOf(() =>
      parseSchedule(
        {
          startLocal: '2027-10-03T02:15',
          endLocal: '2027-10-03T05:00',
          timeZone: 'Australia/Lord_Howe',
        },
        NOW,
      ),
    );
    expect(e.code).toBe('nonexistent_local_time');
  });

  it('rejects a nonexistent spring-forward start', () => {
    const e = codeOf(() =>
      parseSchedule(
        { startLocal: '2027-03-14T02:30', endLocal: '2027-03-14T05:00', timeZone: TZ },
        NOW,
      ),
    );
    expect(e.code).toBe('nonexistent_local_time');
    expect(e.field).toBe('start');
  });

  it('flags the end field when only the end is nonexistent', () => {
    const e = codeOf(() =>
      parseSchedule(
        { startLocal: '2027-03-14T00:30', endLocal: '2027-03-14T02:30', timeZone: TZ },
        NOW,
      ),
    );
    expect(e.code).toBe('nonexistent_local_time');
    expect(e.field).toBe('end');
  });

  it('resolves a repeated fall-back time to the earlier occurrence (-04:00)', () => {
    const r = parseSchedule(
      { startLocal: '2027-11-07T01:30', endLocal: '2027-11-07T05:00', timeZone: TZ },
      NOW,
    );
    expect(r.startsAt.toISOString()).toBe('2027-11-07T05:30:00.000Z');
  });

  it('measures 168 elapsed hours across a daylight-saving change', () => {
    // Spring forward on 2027-03-14: a wall span of 7 days + 1 hour is exactly 168 elapsed hours.
    expect(() =>
      parseSchedule(
        { startLocal: '2027-03-10T10:00', endLocal: '2027-03-17T11:00', timeZone: TZ },
        NOW,
      ),
    ).not.toThrow();
  });

  it('rejects a wall-clock span of 7 days + 1 hour across fall-back (169 elapsed hours)', () => {
    const e = codeOf(() =>
      parseSchedule(
        { startLocal: '2027-11-03T10:00', endLocal: '2027-11-10T11:00', timeZone: TZ },
        NOW,
      ),
    );
    expect(e.code).toBe('too_long');
  });

  it('rejects a start 4 minutes ahead', () => {
    const e = codeOf(() =>
      parseSchedule(
        { startLocal: '2026-12-31T19:04', endLocal: '2026-12-31T21:00', timeZone: TZ },
        NOW,
      ),
    );
    expect(e.code).toBe('start_too_soon');
  });

  it('accepts a start exactly 5 minutes ahead', () => {
    expect(() =>
      parseSchedule(
        { startLocal: '2026-12-31T19:05', endLocal: '2026-12-31T21:00', timeZone: TZ },
        NOW,
      ),
    ).not.toThrow();
  });

  it('uses the injected server clock, not client input', () => {
    const input = { startLocal: '2027-02-01T10:00', endLocal: '2027-02-01T12:00', timeZone: TZ };
    expect(() => parseSchedule(input, new Date('2027-02-01T14:55:00Z'))).not.toThrow();
    expect(codeOf(() => parseSchedule(input, new Date('2027-02-01T14:55:00.001Z'))).code).toBe(
      'start_too_soon',
    );
  });
});
