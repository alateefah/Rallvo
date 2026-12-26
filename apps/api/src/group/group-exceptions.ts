import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';

export const groupClosed = () =>
  new ConflictException({
    message: 'Group setup is closed for this outing.',
    code: 'group_closed',
  });
export const childHasOpenAlert = () =>
  new ConflictException({
    message: 'This child has an urgent alert open. Close the alert first.',
    code: 'child_has_open_alert',
  });
export const groupFull = () =>
  new ConflictException({ message: 'This group is full.', code: 'group_full' });
export const tooManyRequests = () =>
  new HttpException(
    { message: 'Too many people are waiting to join. Try again later.', code: 'too_many_requests' },
    HttpStatus.TOO_MANY_REQUESTS,
  );
export const notAMember = () =>
  new ForbiddenException({ message: "You're not in this group.", code: 'not_a_member' });
export const memberNotPending = () =>
  new ConflictException({
    message: 'This request has already been handled.',
    code: 'member_not_pending',
  });
export const memberNotApproved = () =>
  new ConflictException({
    message: 'This person is not an approved member.',
    code: 'member_not_approved',
  });
export const inviteUnavailable = () =>
  new NotFoundException({
    message: "This invite link isn't working. Ask the organizer for a new one.",
    code: 'invite_unavailable',
  });
export const invalidGuardian = () =>
  new BadRequestException({
    message: 'Choose yourself or an approved adult as the guardian.',
    code: 'invalid_guardian',
  });
export const childLimit = () =>
  new ConflictException({
    message: "You've reached the limit for children in this group.",
    code: 'child_limit',
  });
export const invalidName = () =>
  new BadRequestException({ message: 'Use 1 to 40 characters.', code: 'invalid_name' });
export const guardianConfirmationRequired = () =>
  new BadRequestException({
    message: 'Confirm that the guardian agreed.',
    code: 'guardian_confirmation_required',
  });
/** A device with no live guest session for the outing (404, unlike the 403 `notAMember`). */
export const guestNotFound = () =>
  new NotFoundException({ message: "You're not in this group.", code: 'not_a_member' });
/** A declined or removed device asking again on the same link (a new link is needed). */
export const requestDeclined = () =>
  new ForbiddenException({
    message:
      "Your request wasn't approved. Ask the organizer for a new link if you think this is a mistake.",
    code: 'request_declined',
  });
