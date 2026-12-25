import { BadRequestException, ConflictException, HttpException, HttpStatus } from '@nestjs/common';

export const alreadyPaid = () =>
  new ConflictException({ message: 'Already paid.', code: 'already_paid' });

export const underReviewConflict = () =>
  new ConflictException({
    message: "We're checking a payment for this outing. Contact support.",
    code: 'under_review',
  });

export const outingEnded = () =>
  new BadRequestException({
    message: "This outing has ended, so it can't be paid for.",
    code: 'outing_ended',
  });

export const checkoutInProgress = () =>
  new ConflictException({
    message: 'A checkout is being set up for this outing. Try again in a moment.',
    code: 'checkout_in_progress',
  });

/** The 503 the filter lets keep its code; the message is replaced with a generic one. */
export const paymentsUnavailable = () =>
  new HttpException(
    { message: 'Payments are unavailable right now.', code: 'payments_unavailable' },
    HttpStatus.SERVICE_UNAVAILABLE,
  );
