import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { SESSION_COOKIE } from './auth.constants';
import { AuthService } from './auth.service';
import type { AuthenticatedRequest } from './dto/authenticated-request.dto';
import { sessionCookieSetOptions } from './session-cookie';

/** Requires a valid session cookie and attaches `req.organizer`. */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const raw: unknown = req.cookies?.[SESSION_COOKIE];
    const result = typeof raw === 'string' && raw !== '' ? await this.auth.authenticate(raw) : null;
    if (!result) throw new UnauthorizedException();
    if (result.refreshed) {
      // The server-side expiry slid, so slide the browser cookie too (same value, fresh Max-Age).
      http
        .getResponse<Response>()
        .cookie(SESSION_COOKIE, raw as string, sessionCookieSetOptions(this.config.get('appEnv')));
    }
    (req as AuthenticatedRequest).organizer = result.organizer;
    return true;
  }
}
