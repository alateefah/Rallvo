/** Report wording. Exact copy from the Phase 5 spec; sentence case. */

export const REPORT_FOOTER =
  "Everything here was reported by participants in Rallvo. It is not independently verified. Rallvo can't revoke copies you download.";

export const REPORT_SCOPE_NOTE =
  "This report lists the records still in Rallvo when the outing closed. A child removed during the outing is deleted with their activity, so isn't listed.";

export const ENDED_EARLY = 'Ended early by the organizer';
export const SENT_LATE = 'Sent late';
export const CLOSED_UNRESOLVED = 'Recorded as unresolved when the outing closed';
export const LEFT_SUFFIX = ' (left)';
export const CLOSER_RALLVO = 'Rallvo';

export const REPORT_ACTIONS = {
  with_me: 'Said the child is with them now',
  can_see: 'Said they can see the child',
  saw_earlier: 'Said they saw the child earlier',
  no_longer: 'Said the child is no longer with them',
} as const;

export const REPLY_ACTIONS = {
  with_me: 'Replied: the child is with them now',
  can_see: 'Replied: can see the child',
  saw_earlier: 'Replied: saw the child earlier',
  not_with_me: 'Replied: the child is not with them',
  checking: 'Replied: checking',
  unable: 'Replied: unable to check',
} as const;

export const UPDATE_REPLY_ACTIONS = {
  in: "I'm in",
  not_me: 'Not me',
  on_my_way: 'On my way',
  at_meeting_point: 'At the meeting point',
} as const;

export const POSTED_UPDATE_ACTION = 'Posted an update';
export const CLOSED_UPDATE_ACTION = 'Closed the update';

export const ALERT_RESPONSE_ACTIONS = {
  acknowledge: 'Acknowledged the alert',
  checking: 'Said they are checking',
  can_see: 'Said they can see the child',
  saw_earlier: 'Said they saw the child earlier',
  with_child: 'Said they are with the child',
  staff_contacted: 'Said they told venue staff',
} as const;

export const ASKED_ACTION = 'Asked where the child is';
export const RAISED_ALERT_ACTION = 'Raised an urgent alert';
export const CLOSED_QUESTION_ACTION = 'Closed the question';
export const CLOSED_ALERT_ACTION = 'Closed the alert';

export const reminderAction = (count: number): string =>
  `Sent a reminder to ${count} ${count === 1 ? 'person' : 'people'}`;

export const QUESTION_OUTCOMES: Record<'resolved' | 'unresolved' | 'canceled', string> = {
  resolved: 'Sorted',
  unresolved: 'Unresolved',
  canceled: 'Cancelled',
};

export const ALERT_OUTCOMES: Record<'reunited' | 'mistaken' | 'unresolved', string> = {
  reunited: 'Reunited',
  mistaken: 'Raised by mistake',
  unresolved: 'Unresolved',
};
