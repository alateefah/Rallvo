import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';

export const notFound = () =>
  new NotFoundException({ message: 'Not found in this group.', code: 'not_found' });
export const notWithChild = () =>
  new ConflictException({
    message: "You can't end a claim you haven't made.",
    code: 'not_with_child',
  });
export const questionClosed = () =>
  new ConflictException({ message: 'This question is already closed.', code: 'question_closed' });
export const notSortedYet = () =>
  new ConflictException({
    message: 'Someone needs to say they are with this child first.',
    code: 'not_sorted_yet',
  });
export const cannotClose = () =>
  new ForbiddenException({
    message: "You can't close this question.",
    code: 'cannot_close',
  });
export const cannotCloseAlert = () =>
  new ForbiddenException({
    message: "You can't close this alert.",
    code: 'cannot_close',
  });
export const tooManyQuestions = () =>
  new HttpException(
    { message: 'Too many questions. Try again soon.', code: 'too_many_questions' },
    HttpStatus.TOO_MANY_REQUESTS,
  );
export const reminderLimit = (retryAfterSeconds: number | null) =>
  new HttpException(
    {
      message: 'A reminder was sent recently.',
      code: 'reminder_limit',
      retryAfterSeconds,
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );
export const tooManyActions = () =>
  new HttpException(
    { message: 'Too many actions. Try again in a moment.', code: 'too_many_actions' },
    HttpStatus.TOO_MANY_REQUESTS,
  );
export const tooManyAlerts = () =>
  new HttpException(
    { message: 'Too many urgent alerts. Try again soon.', code: 'too_many_alerts' },
    HttpStatus.TOO_MANY_REQUESTS,
  );
export const alertClosed = () =>
  new ConflictException({ message: 'This alert is already closed.', code: 'alert_closed' });
export const notReunitedYet = () =>
  new ConflictException({
    message: "Tap I'm with them when the child is with you.",
    code: 'not_reunited_yet',
  });
export const tooManyUpdates = () =>
  new HttpException(
    { message: 'Too many updates. Try again soon.', code: 'too_many_updates' },
    HttpStatus.TOO_MANY_REQUESTS,
  );
export const updateClosed = () =>
  new ConflictException({
    message: 'This update was replaced or closed.',
    code: 'update_closed',
  });
export const ownUpdate = () =>
  new ConflictException({
    message: "You posted this update, so it isn't waiting on you.",
    code: 'own_update',
  });
export const cannotCloseUpdate = () =>
  new ForbiddenException({
    message: "You can't close this update.",
    code: 'cannot_close',
  });

export const invalidCursor = () =>
  new BadRequestException({ message: 'That page link is not valid.', code: 'invalid_cursor' });
