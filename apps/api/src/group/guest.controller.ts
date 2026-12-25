import { Controller, Get, HttpCode, Param, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { GuestOutingResponse } from '@rallvo/shared';
import type { Request, Response } from 'express';
import { sessionCookieOptions } from '../auth/session-cookie';
import { OrganizerAppEnabledGuard } from '../common/feature-flag.guard';
import { guestCookieName, readGuestCookie } from './domain/guest-cookie';
import { GuestAccessService } from './guest-access.service';

@Controller('guest/outings/:id')
@UseGuards(OrganizerAppEnabledGuard)
export class GuestController {
  constructor(
    private readonly access: GuestAccessService,
    private readonly config: ConfigService,
  ) {}

  @Get()
  get(@Param('id') id: string, @Req() req: Request): Promise<GuestOutingResponse> {
    return this.access.read(id, readGuestCookie(req, id));
  }

  @Post('leave')
  @HttpCode(204)
  async leave(
    @Param('id') id: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.access.leave(id, readGuestCookie(req, id));
    res.clearCookie(guestCookieName(id), sessionCookieOptions(this.config.get('appEnv')));
  }
}
