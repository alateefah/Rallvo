import type { GroupResponse } from '@rallvo/shared';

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
    children: [],
    ...overrides,
  };
}
