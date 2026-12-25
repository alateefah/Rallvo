import { Body, Controller, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { InvitePreview, JoinResponse } from '@rallvo/shared';
import type { Request, Response } from 'express';
import { sessionCookieOptions } from '../auth/session-cookie';
import { OrganizerAppEnabledGuard } from '../common/feature-flag.guard';
import { guestCookieName, readGuestCookie } from './domain/guest-cookie';
import { JoinDto } from './dto/join.dto';
import { PreviewDto } from './dto/preview.dto';
import { GuestAccessService } from './guest-access.service';
import { JOIN_THROTTLE, PREVIEW_THROTTLE } from './group.constants';

@Controller('invitations')
export class InvitationsController {
  constructor(
    private readonly access: GuestAccessService,
    private readonly config: ConfigService,
  ) {}

  @Post('preview')
  @UseGuards(OrganizerAppEnabledGuard, ThrottlerGuard)
  @Throttle(PREVIEW_THROTTLE)
  preview(@Body() dto: PreviewDto, @Req() req: Request): Promise<InvitePreview> {
    return this.access.preview(dto.token, (outingId) => readGuestCookie(req, outingId));
  }

  @Post('join')
  @UseGuards(OrganizerAppEnabledGuard, ThrottlerGuard)
  @Throttle(JOIN_THROTTLE)
  async join(
    @Body() dto: JoinDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<JoinResponse> {
    const result = await this.access.join(dto.token, dto.displayName, (outingId) =>
      readGuestCookie(req, outingId),
    );
    if (result.session) {
      res.cookie(guestCookieName(result.response.outingId), result.session.raw, {
        ...sessionCookieOptions(this.config.get('appEnv')),
        maxAge: result.session.maxAgeMs,
      });
    }
    return result.response;
  }
}
