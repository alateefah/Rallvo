import { editableFields } from './edit-rules';

const all = ['name', 'timeZone', 'startsAt', 'endsAt', 'destination', 'venueContact'];

describe('editableFields', () => {
  it('draft: every field', () => {
    expect([...editableFields('draft', false)].sort()).toEqual([...all].sort());
  });
  it('draft with an open checkout: nothing', () => {
    expect(editableFields('draft', true).size).toBe(0);
  });
  it('payment_pending: nothing', () => {
    expect(editableFields('payment_pending', false).size).toBe(0);
    expect(editableFields('payment_pending', true).size).toBe(0);
  });
  it('scheduled (paid, before start): name, destination, venueContact', () => {
    expect([...editableFields('scheduled', false)].sort()).toEqual([
      'destination',
      'name',
      'venueContact',
    ]);
  });
  it('active: destination and venueContact only', () => {
    expect([...editableFields('active', false)].sort()).toEqual(['destination', 'venueContact']);
  });
  it.each(['expired', 'canceled', 'completed'] as const)('%s: nothing', (s) => {
    expect(editableFields(s, false).size).toBe(0);
  });
});
