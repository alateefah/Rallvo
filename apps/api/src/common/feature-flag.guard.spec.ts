import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OrganizerAppEnabledGuard, UrgentAlertsEnabledGuard } from './feature-flag.guard';

const guardWith = (enabled: boolean | undefined) =>
  new OrganizerAppEnabledGuard({
    get: (key: string) => (key === 'organizerAppEnabled' ? enabled : undefined),
  } as unknown as ConfigService);

describe('OrganizerAppEnabledGuard', () => {
  it('throws NotFoundException when the flag is off', () => {
    expect(() => guardWith(false).canActivate()).toThrow(NotFoundException);
  });

  it('throws NotFoundException when the flag is unset', () => {
    expect(() => guardWith(undefined).canActivate()).toThrow(NotFoundException);
  });

  it('passes when the flag is on', () => {
    expect(guardWith(true).canActivate()).toBe(true);
  });
});

describe('UrgentAlertsEnabledGuard', () => {
  const make = (enabled: boolean | undefined) =>
    new UrgentAlertsEnabledGuard({
      get: (key: string) => (key === 'urgentAlertsEnabled' ? enabled : undefined),
    } as unknown as ConfigService);

  it('throws NotFoundException when the switch is off', () => {
    expect(() => make(false).canActivate()).toThrow(NotFoundException);
  });

  it('passes when the switch is on', () => {
    expect(make(true).canActivate()).toBe(true);
  });
});
