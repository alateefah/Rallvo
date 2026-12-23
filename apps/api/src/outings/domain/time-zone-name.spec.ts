import { isIanaStyleName } from './time-zone-name';

describe('isIanaStyleName', () => {
  it.each([
    'UTC',
    'America/Toronto',
    'America/Argentina/Buenos_Aires',
    'Etc/GMT+5',
    'Asia/Kolkata',
  ])('accepts %s', (name) => expect(isIanaStyleName(name)).toBe(true));
  it.each(['+05:00', '-0800', '', 'America/', '/UTC', 'a b', 'UTC+1'])('rejects %j', (name) =>
    expect(isIanaStyleName(name)).toBe(false),
  );
});
