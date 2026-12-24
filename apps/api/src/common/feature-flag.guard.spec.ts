import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OrganizerAppEnabledGuard } from './feature-flag.guard';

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
