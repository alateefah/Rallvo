import { CanActivate, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** Hides the organizer routes (404) while ORGANIZER_APP_ENABLED is off. */
@Injectable()
export class OrganizerAppEnabledGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(): boolean {
    if (this.config.get<boolean>('organizerAppEnabled') !== true) {
      throw new NotFoundException();
    }
    return true;
  }
}

/** Hides the urgent-alert routes (404) while URGENT_ALERTS_ENABLED is off. */
@Injectable()
export class UrgentAlertsEnabledGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(): boolean {
    if (this.config.get<boolean>('urgentAlertsEnabled') !== true) {
      throw new NotFoundException();
    }
    return true;
  }
}
