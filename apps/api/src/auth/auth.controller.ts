import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { OrganizerAppEnabledGuard } from '../common/feature-flag.guard';
import { SESSION_COOKIE } from './auth.constants';
import { AuthService } from './auth.service';
import { CurrentOrganizer } from './current-organizer.decorator';
import type { MeResponse, OrganizerSummary } from './dto/me-response.dto';
import { SignInDto } from './dto/sign-in.dto';
import type { VerifyResponse } from './dto/verify-response.dto';
import { VerifyDto } from './dto/verify.dto';
import { sessionCookieOptions, sessionCookieSetOptions } from './session-cookie';
import { SessionGuard } from './session.guard';

@Controller('auth')
@UseGuards(OrganizerAppEnabledGuard)
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  @Post('sign-in')
  @HttpCode(202)
  @UseGuards(ThrottlerGuard)
  async signIn(@Body() dto: SignInDto): Promise<{ status: 'sent' }> {
    await this.auth.requestSignIn(dto.email);
    return { status: 'sent' };
  }

  @Post('verify')
  @HttpCode(200)
  async verify(
    @Body() dto: VerifyDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<VerifyResponse> {
    const outcome = await this.auth.verify(dto.token, dto.name);
    if (outcome.sessionToken) {
      res.cookie(
        SESSION_COOKIE,
        outcome.sessionToken,
        sessionCookieSetOptions(this.config.get('appEnv')),
      );
    }
    return outcome.body;
  }

  @Post('sign-out')
  @HttpCode(204)
  async signOut(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    const raw: unknown = req.cookies?.[SESSION_COOKIE];
    if (typeof raw === 'string' && raw !== '') await this.auth.signOut(raw);
    res.clearCookie(SESSION_COOKIE, sessionCookieOptions(this.config.get('appEnv')));
  }

  @Get('me')
  @UseGuards(SessionGuard)
  me(@CurrentOrganizer() organizer: OrganizerSummary): MeResponse {
    return { organizer };
  }
}
