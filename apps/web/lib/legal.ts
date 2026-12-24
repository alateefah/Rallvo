import { CONTACT_RETENTION_MONTHS } from '@rallvo/shared';

/** "24 months", "1 month", or "" when the retention is not set (< 1). */
export function formatRetention(months: number): string {
  if (!Number.isFinite(months) || months < 1) return '';
  const whole = Math.floor(months);
  return `${whole} ${whole === 1 ? 'month' : 'months'}`;
}

/**
 * Values the Privacy and Terms pages quote. The founder fills in the empty strings;
 * CI fails (LEGAL_VALUES_REQUIRED=1) until they are all set. `contactRetention` is
 * derived from the shared constant so the page and the cleanup job cannot disagree.
 */
export const LEGAL: {
  businessName: string;
  province: string;
  contactRetention: string;
  lastUpdated: string;
} = {
  businessName: 'Rallvo',
  province: 'Ontario',
  contactRetention: formatRetention(CONTACT_RETENTION_MONTHS),
  lastUpdated: '24 December 2026',
};
