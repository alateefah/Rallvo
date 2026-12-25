import { PLACE_KINDS } from '../coordination.constants';

export type PlaceKind = (typeof PLACE_KINDS)[number];

/** True for the kinds that carry a place and write a report (also when sent as a reply). */
export function isPlaceKind(kind: string): kind is PlaceKind {
  return (PLACE_KINDS as readonly string[]).includes(kind);
}
