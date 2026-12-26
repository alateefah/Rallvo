import { BadRequestException, ConflictException, HttpException, HttpStatus } from '@nestjs/common';
import { ScheduleError, type ScheduleErrorCode } from './domain/schedule-error';

const SCHEDULE_MESSAGES: Record<ScheduleErrorCode, string> = {
  invalid_time_zone: 'Choose a valid time zone.',
  invalid_local_time: 'Enter the date and time as YYYY-MM-DDTHH:mm.',
  nonexistent_local_time: 'That local time does not exist on that day (clocks change).',
  end_not_after_start: 'The end must be after the start.',
  too_long: 'An outing can last at most 7 days.',
  start_too_soon: 'The start must be at least 5 minutes from now.',
};

export function scheduleHttpError(error: ScheduleError): BadRequestException {
  return new BadRequestException({
    message: SCHEDULE_MESSAGES[error.code],
    code: error.code,
    ...(error.field ? { field: error.field } : {}),
  });
}

const coded = (status: HttpStatus, code: string, message: string) =>
  new HttpException({ message, code }, status);

export const tooManyUnpaid = () =>
  coded(
    HttpStatus.TOO_MANY_REQUESTS,
    'too_many_unpaid',
    'Pay for or delete an upcoming outing first.',
  );
export const rateLimited = () =>
  coded(HttpStatus.TOO_MANY_REQUESTS, 'rate_limited', 'Too many outings created. Try again later.');
export const paymentPending = () =>
  new ConflictException({
    message: 'A payment is in progress for this outing.',
    code: 'payment_pending',
  });
export const datesLocked = () =>
  new ConflictException({ message: 'The dates cannot be changed now.', code: 'dates_locked' });
export const fieldLocked = () =>
  new ConflictException({ message: 'That detail cannot be changed now.', code: 'field_locked' });
export const outingNotDeletable = () =>
  new ConflictException({
    message: 'This outing cannot be deleted.',
    code: 'outing_not_deletable',
  });
export const incompleteSchedule = () =>
  new BadRequestException({
    message: 'Send the time zone, start and end together.',
    code: 'incomplete_schedule',
  });
export const outingNotActive = () =>
  new ConflictException({
    message: 'This outing is not running, so it cannot be ended.',
    code: 'outing_not_active',
  });
