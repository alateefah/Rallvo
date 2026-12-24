import { retentionCutoff } from './retention-cutoff';

describe('retentionCutoff', () => {
  it('subtracts whole calendar months in UTC', () => {
    expect(retentionCutoff(new Date('2027-03-15T10:00:00Z'), 24)).toEqual(
      new Date('2025-03-15T10:00:00Z'),
    );
  });

  it('clamps to the last day of a shorter month', () => {
    expect(retentionCutoff(new Date('2027-03-31T00:00:00Z'), 1)).toEqual(
      new Date('2027-02-28T00:00:00Z'),
    );
    expect(retentionCutoff(new Date('2028-03-31T00:00:00Z'), 1)).toEqual(
      new Date('2028-02-29T00:00:00Z'),
    );
  });

  it('returns null unless months is an integer of at least 1', () => {
    const now = new Date('2027-03-15T10:00:00Z');
    expect(retentionCutoff(now, 0)).toBeNull();
    expect(retentionCutoff(now, -1)).toBeNull();
    expect(retentionCutoff(now, 1.5)).toBeNull();
    expect(retentionCutoff(now, Number.NaN)).toBeNull();
  });
});
