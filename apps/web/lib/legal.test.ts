import { CONTACT_RETENTION_MONTHS } from '@rallvo/shared';
import { formatRetention, LEGAL } from './legal';

// CI sets LEGAL_VALUES_REQUIRED=1, so it fails until the founder fills the values in.
(process.env.LEGAL_VALUES_REQUIRED === '1' ? describe : describe.skip)('legal values', () => {
  it.each(Object.entries(LEGAL))('%s is filled in', (_key, value) => {
    expect(value.trim()).not.toBe('');
  });
});

describe('formatRetention', () => {
  it('formats months', () => {
    expect(formatRetention(24)).toBe('24 months');
    expect(formatRetention(1)).toBe('1 month');
  });

  it('is empty when the retention is not set', () => {
    expect(formatRetention(0)).toBe('');
  });

  it('is derived from the shared constant', () => {
    expect(LEGAL.contactRetention).toBe(formatRetention(CONTACT_RETENTION_MONTHS));
  });
});
