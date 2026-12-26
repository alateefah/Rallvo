import { ForbiddenException, Injectable, NestMiddleware } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NextFunction, Request, Response } from 'express';

/** Exempt from the Origin check: it carries no cookie and is signature-authenticated. */
export const STRIPE_WEBHOOK_PATH = '/v1/payments/stripe/webhook';

/** Device receipts reach the API from the website's server with no Origin and read no cookie. */
export const PUSH_RECEIPT_PATH = '/v1/push/receipts';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** CSRF defence: every non-GET request must come from FRONTEND_URL. Runs before any guard. */
@Injectable()
export class OriginCheckMiddleware implements NestMiddleware {
  constructor(private readonly config: ConfigService) {}

  use(req: Request, _res: Response, next: NextFunction): void {
    if (SAFE_METHODS.has(req.method)) return next();
    const path = (req.originalUrl ?? req.url).split('?')[0];
    if (path === STRIPE_WEBHOOK_PATH || path === PUSH_RECEIPT_PATH) return next();
    if (req.headers.origin !== this.config.getOrThrow<string>('frontendUrl')) {
      throw new ForbiddenException('Origin not allowed');
    }
    next();
  }
}
