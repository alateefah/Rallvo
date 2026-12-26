import { ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NextFunction, Request, Response } from 'express';
import {
  OriginCheckMiddleware,
  PUSH_RECEIPT_PATH,
  STRIPE_WEBHOOK_PATH,
} from './origin-check.middleware';

const FRONTEND = 'https://app.example.test';
const middleware = new OriginCheckMiddleware({
  getOrThrow: () => FRONTEND,
} as unknown as ConfigService);

function run(method: string, url: string, origin?: string) {
  const next = jest.fn() as unknown as NextFunction;
  const req = {
    method,
    originalUrl: url,
    headers: origin === undefined ? {} : { origin },
  } as unknown as Request;
  let error: unknown;
  try {
    middleware.use(req, {} as Response, next);
  } catch (e) {
    error = e;
  }
  return { error, next };
}

describe('OriginCheckMiddleware', () => {
  it.each(['GET', 'HEAD', 'OPTIONS'])('lets %s through without an Origin', (method) => {
    expect(run(method, '/v1/auth/me').next).toHaveBeenCalled();
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('allows %s with the matching Origin', (method) => {
    expect(run(method, '/v1/outings', FRONTEND).next).toHaveBeenCalled();
  });

  it.each([undefined, 'https://evil.example.test', `${FRONTEND}/`, 'null'])(
    'refuses POST with Origin %j',
    (origin) => {
      const { error, next } = run('POST', '/v1/auth/sign-in', origin);
      expect(error).toBeInstanceOf(ForbiddenException);
      expect(next).not.toHaveBeenCalled();
    },
  );

  it('exempts only the Stripe webhook, ignoring the query string', () => {
    expect(STRIPE_WEBHOOK_PATH).toBe('/v1/payments/stripe/webhook');
    expect(run('POST', STRIPE_WEBHOOK_PATH).next).toHaveBeenCalled();
    expect(run('POST', `${STRIPE_WEBHOOK_PATH}?x=1`).next).toHaveBeenCalled();
    expect(run('POST', `${STRIPE_WEBHOOK_PATH}/extra`).error).toBeInstanceOf(ForbiddenException);
    expect(run('POST', '/v1/payments/checkout').error).toBeInstanceOf(ForbiddenException);
  });

  it('exempts the device receipt route only, ignoring the query string', () => {
    expect(PUSH_RECEIPT_PATH).toBe('/v1/push/receipts');
    expect(run('POST', PUSH_RECEIPT_PATH).next).toHaveBeenCalled();
    expect(run('POST', `${PUSH_RECEIPT_PATH}?x=1`).next).toHaveBeenCalled();
    expect(run('POST', `${PUSH_RECEIPT_PATH}/extra`).error).toBeInstanceOf(ForbiddenException);
    expect(run('POST', '/v1/push/subscriptions').error).toBeInstanceOf(ForbiddenException);
  });
});
