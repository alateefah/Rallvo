import { Body, Controller, HttpCode, Param, Post, Put, Req, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import { OrganizerAppEnabledGuard } from '../common/feature-flag.guard';
import { readGuestCookie } from '../group/domain/guest-cookie';
import { SaveSubscriptionDto } from './dto/save-subscription.dto';
import { NOTIFY_THROTTLE } from './notifications.constants';
import { NotificationsService } from './notifications.service';

/** An approved member sets up, tests and confirms their own device (guest cookie). */
@Controller('guest/outings/:id/notifications')
@UseGuards(OrganizerAppEnabledGuard, ThrottlerGuard)
@Throttle(NOTIFY_THROTTLE)
export class GuestNotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Put('subscription')
  @HttpCode(204)
  async save(
    @Param('id') id: string,
    @Req() req: Request,
    @Body() dto: SaveSubscriptionDto,
  ): Promise<void> {
    await this.notifications.save(await this.owner(id, req), dto);
  }

  @Post('test')
  @HttpCode(204)
  async test(@Param('id') id: string, @Req() req: Request): Promise<void> {
    await this.notifications.test(await this.owner(id, req));
  }

  @Post('confirm')
  @HttpCode(204)
  async confirm(@Param('id') id: string, @Req() req: Request): Promise<void> {
    await this.notifications.confirm(await this.owner(id, req));
  }

  @Post('unavailable')
  @HttpCode(204)
  async unavailable(@Param('id') id: string, @Req() req: Request): Promise<void> {
    await this.notifications.unavailable(await this.owner(id, req));
  }

  private owner(id: string, req: Request) {
    return this.notifications.guestOwner(id, readGuestCookie(req, id));
  }
}
