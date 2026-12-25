import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';

export const invalidSubscription = () =>
  new BadRequestException({
    message: "This device's notification details aren't valid.",
    code: 'invalid_subscription',
  });
export const noSubscription = () =>
  new ConflictException({
    message: 'Set up notifications on this device first.',
    code: 'no_subscription',
  });
export const testNotSent = () =>
  new ConflictException({
    message: 'Send a test notification first.',
    code: 'test_not_sent',
  });
export const subscriptionGone = () =>
  new ConflictException({
    message: 'Set up notifications again.',
    code: 'subscription_gone',
  });
export const pushFailed = () =>
  new BadGatewayException({
    message: "The test notification didn't go out. Try again.",
    code: 'push_failed',
  });
export const tooManyTests = () =>
  new HttpException(
    { message: 'Too many tests. Try again in a few minutes.', code: 'too_many_tests' },
    HttpStatus.TOO_MANY_REQUESTS,
  );
