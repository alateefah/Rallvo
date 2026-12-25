import type { GroupResponse, NotificationsSelf } from '@rallvo/shared';

/** A fictional open group for tests: the organizer only, a link, nothing else. */
export function makeGroup(overrides: Partial<GroupResponse> = {}): GroupResponse {
  return {
    organizerName: 'Amara',
    open: true,
    canManage: true,
    canEditChildren: true,
    canSetCoOrganizer: true,
    closedReason: null,
    invitation: null,
    requests: [],
    adults: [],
    organizerNotifyStatus: 'not_confirmed',
    self: null,
    children: [],
    ...overrides,
  };
}

/** A fictional notifications record for tests: nothing set up yet. */
export function makeNotificationsSelf(
  overrides: Partial<NotificationsSelf> = {},
): NotificationsSelf {
  return {
    status: 'not_confirmed',
    confirmedAt: null,
    endpoint: null,
    testSent: false,
    publicKey: 'BPUBLICKEY',
    ...overrides,
  };
}
