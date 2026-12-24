import type { DerivedOutingStatus } from './compute-outing-status';

export type OutingField =
  'name' | 'timeZone' | 'startsAt' | 'endsAt' | 'destination' | 'venueContact';

const ALL: readonly OutingField[] = [
  'name',
  'timeZone',
  'startsAt',
  'endsAt',
  'destination',
  'venueContact',
];
const NONE: readonly OutingField[] = [];

export function editableFields(
  derived: DerivedOutingStatus,
  hasOpenCheckout: boolean,
): ReadonlySet<OutingField> {
  if (hasOpenCheckout) return new Set(NONE);
  switch (derived) {
    case 'draft':
      return new Set(ALL);
    case 'scheduled':
      return new Set<OutingField>(['name', 'destination', 'venueContact']);
    case 'active':
      return new Set<OutingField>(['destination', 'venueContact']);
    default:
      return new Set(NONE);
  }
}
