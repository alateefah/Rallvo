import { parseSchedule } from '../src/outings/domain/parse-schedule';

// Guards the Jest ESM transform for temporal-polyfill in the integration config.
describe('temporal-polyfill under the integration Jest config', () => {
  it('parses a schedule', () => {
    const r = parseSchedule(
      { startLocal: '2027-02-01T10:00', endLocal: '2027-02-01T12:00', timeZone: 'America/Toronto' },
      new Date('2027-01-01T00:00:00Z'),
    );
    expect(r.startsAt.toISOString()).toBe('2027-02-01T15:00:00.000Z');
  });
});
