export type DemoStatus = 'confirmed' | 'sighting' | 'unknown';

export interface ActivityUpdate {
  id: string;
  message: string;
  timestamp: string;
  kind: 'request' | 'response' | 'sighting' | 'confirmation';
}

/**
 * The Rallvo Group Pass. The website displays this, and the API will charge
 * from it, so the advertised and charged price cannot drift apart.
 */
export const GROUP_PASS = {
  code: 'GROUP_PASS_7D',
  name: 'Rallvo Group Pass',
  amountMinor: 1499,
  currency: 'CAD',
  billing: 'one_time',
  maxDurationDays: 7,
} as const;

/** Formats a minor-unit CAD amount the way the site shows it, e.g. 1499 → "C$14.99". */
export function formatCad(amountMinor: number): string {
  if (!Number.isInteger(amountMinor) || amountMinor < 0) {
    throw new Error(`Invalid amount in minor units: ${amountMinor}`);
  }
  return `C$${(amountMinor / 100).toFixed(2)}`;
}
