import { Body, Controller, HttpCode, Param, Post, Put, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { CurrentOrganizer } from '../auth/current-organizer.decorator';
import type { OrganizerSummary } from '../auth/dto/me-response.dto';
import { SessionGuard } from '../auth/session.guard';
import { OrganizerAppEnabledGuard } from '../common/feature-flag.guard';
import { SaveSubscriptionDto } from './dto/save-subscription.dto';
import { NOTIFY_THROTTLE } from './notifications.constants';
import { NotificationsService } from './notifications.service';

/**
 * The owning organizer's own device. Organizer session only: never the co-organizer path of
 * GroupActorGuard, so a co-organizer's guest cookie here is 401.
 */
@Controller('outings/:id/notifications')
@UseGuards(OrganizerAppEnabledGuard, ThrottlerGuard, SessionGuard)
@Throttle(NOTIFY_THROTTLE)
export class OrganizerNotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Put('subscription')
  @HttpCode(204)
  async save(
    @CurrentOrganizer() organizer: OrganizerSummary,
    @Param('id') id: string,
    @Body() dto: SaveSubscriptionDto,
  ): Promise<void> {
    await this.notifications.assertOrganizerOwns(organizer.id, id);
    await this.notifications.save({ kind: 'organizer', outingId: id }, dto);
  }

  @Post('test')
  @HttpCode(204)
  async test(@CurrentOrganizer() organizer: OrganizerSummary, @Param('id') id: string) {
    await this.notifications.assertOrganizerOwns(organizer.id, id);
    await this.notifications.test({ kind: 'organizer', outingId: id });
  }

  @Post('confirm')
  @HttpCode(204)
  async confirm(@CurrentOrganizer() organizer: OrganizerSummary, @Param('id') id: string) {
    await this.notifications.assertOrganizerOwns(organizer.id, id);
    await this.notifications.confirm({ kind: 'organizer', outingId: id });
  }

  @Post('unavailable')
  @HttpCode(204)
  async unavailable(@CurrentOrganizer() organizer: OrganizerSummary, @Param('id') id: string) {
    await this.notifications.assertOrganizerOwns(organizer.id, id);
    await this.notifications.unavailable({ kind: 'organizer', outingId: id });
  }
}
