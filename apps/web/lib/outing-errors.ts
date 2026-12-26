import { ApiError } from './api';

/** Where a form error is shown: under one input, or as a message for the whole form. */
export type FormErrorTarget = 'start' | 'end' | 'timeZone' | 'form';
export interface FormError {
  target: FormErrorTarget;
  message: string;
}

const NETWORK = "We couldn't reach Rallvo. Check your connection and try again.";
const SIGNED_OUT = "You've been signed out. Sign in again to continue.";
const GENERIC = 'Something went wrong. Try again.';

/** Maps an outing create/update failure to plain words. The raw API message is never shown. */
export function outingFormError(error: unknown): FormError {
  if (!(error instanceof ApiError)) return { target: 'form', message: NETWORK };
  if (error.status === 401) return { target: 'form', message: SIGNED_OUT };
  const on = (fallback: FormErrorTarget): FormErrorTarget =>
    error.field === 'start' || error.field === 'end' ? error.field : fallback;

  switch (error.code) {
    case 'invalid_time_zone':
      return { target: 'timeZone', message: 'Choose a time zone from the list.' };
    case 'invalid_local_time':
      return { target: on('start'), message: 'Enter a valid date and time.' };
    case 'nonexistent_local_time':
      return {
        target: on('start'),
        message: "This time doesn't exist on that date (clocks change). Pick another time.",
      };
    case 'end_not_after_start':
      return { target: 'end', message: 'The end must be after the start. Pick a later end time.' };
    case 'too_long':
      return {
        target: 'end',
        message: 'An outing can last up to 7 days (168 hours).',
      };
    case 'start_too_soon':
      return {
        target: 'start',
        message: 'The start must be at least 5 minutes from now. Pick a later start.',
      };
    case 'dates_locked':
      return {
        target: 'form',
        message:
          "The dates can't change because the pass covers them. Go back to the outing to see its current details.",
      };
    case 'field_locked':
      return {
        target: 'form',
        message:
          "That detail can't be changed now. Go back to the outing to see its current details.",
      };
    case 'payment_pending':
      return {
        target: 'form',
        message:
          "This outing can't be edited while a payment is in progress. Go back to the outing to continue or cancel the checkout.",
      };
    case 'too_many_unpaid':
      return {
        target: 'form',
        message:
          'You have too many unpaid outings coming up. Pay for one, or delete a draft you no longer need, then try again.',
      };
    case 'rate_limited':
      return {
        target: 'form',
        message: "You've created several outings in a short time. Wait a while, then try again.",
      };
    default:
      if (error.status === 404) {
        return { target: 'form', message: "We couldn't find this outing. Go back to My outings." };
      }
      return { target: 'form', message: GENERIC };
  }
}

/** Maps a checkout failure to plain words with a next step. */
export function checkoutErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return NETWORK;
  if (error.status === 401) return SIGNED_OUT;
  switch (error.code) {
    case 'outing_ended':
      return 'This outing has ended. Edit the dates to pay.';
    case 'already_paid':
      return 'This outing is already paid. Refresh the page to see it.';
    case 'under_review':
      return "We're checking a payment for this outing. Email hello@rallvo.com if you need help.";
    case 'payments_unavailable':
      return "Payments aren't available right now. Try again in a few minutes.";
    case 'checkout_in_progress':
      return 'Your checkout is still being set up. Wait a moment, then try again.';
    case 'request_declined':
      return "Your request wasn't approved. Ask the organizer for a new link if you think this is a mistake.";
    default:
      return error.status === 404
        ? "We couldn't find this outing. Go back to My outings."
        : GENERIC;
  }
}

/** Plain message for a failed cancel-checkout call. */
export function cancelCheckoutErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 401) return SIGNED_OUT;
  return error instanceof ApiError
    ? "We couldn't cancel the checkout. Refresh the page and check the outing's status."
    : NETWORK;
}

/** Maps a group (invite, request, adult, child) failure to plain words with a next step. */
export function groupErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return NETWORK;
  if (error.status === 401) return SIGNED_OUT;
  switch (error.code) {
    case 'invite_unavailable':
      return "This invite link isn't working. Make a new link and share that one.";
    case 'group_closed':
      return 'Group setup is closed for this outing.';
    case 'group_full':
      return 'This group is full. Remove an adult you no longer need, then try again.';
    case 'too_many_requests':
      return 'Too many tries in a short time. Wait a few minutes, then try again.';
    case 'not_a_member':
      return "That person isn't in this group any more. Refresh the page to see who is.";
    case 'member_not_pending':
      return 'This request was already handled, maybe by the co-organizer. Refresh the page to see its latest status.';
    case 'member_not_approved':
      return "That adult isn't in the group any more. Refresh the page to see who is.";
    case 'invalid_guardian':
      return 'Choose yourself or an approved adult as the guardian, then save again.';
    case 'child_limit':
      return "You've reached the limit of children for this outing. Remove one you no longer need, then try again.";
    case 'child_has_open_alert':
      return 'This child has an urgent alert open. Close the alert first.';
    case 'invalid_name':
      return 'Use 1 to 40 characters.';
    case 'guardian_confirmation_required':
      return 'Tick the box to confirm the guardian agreed, then save again.';
    default:
      return error.status === 404
        ? "We couldn't find this outing. Go back to My outings."
        : GENERIC;
  }
}

/** Maps a notification set-up, test or confirm failure to plain words with a next step. */
export function notificationsErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'invalid_subscription':
        return "This browser's notification set-up didn't work. Try turning on notifications again.";
      case 'no_subscription':
        return "Notifications aren't set up on this device yet. Turn them on first.";
      case 'test_not_sent':
        return 'Send a test notification first, then say whether it arrived.';
      case 'subscription_gone':
        return 'This device stopped accepting notifications. Turn them on again.';
      case 'push_failed':
        return "We couldn't send the test. Try again in a moment.";
      case 'too_many_tests':
        return 'Too many tests. Wait a few minutes and try again.';
    }
  }
  return groupErrorMessage(error);
}
