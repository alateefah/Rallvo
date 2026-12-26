import { neutralOutingName, PURGE_TABLES } from './purge-plan';

describe('PURGE_TABLES order', () => {
  const before = (a: string, b: string) =>
    expect(PURGE_TABLES.indexOf(a as never)).toBeLessThan(PURGE_TABLES.indexOf(b as never));

  it('lists each table once and never a billing table', () => {
    expect(new Set(PURGE_TABLES).size).toBe(PURGE_TABLES.length);
    for (const t of ['payment', 'refund', 'entitlement', 'processedWebhookEvent', 'outing'])
      expect(PURGE_TABLES).not.toContain(t);
  });

  it('deletes children before parents', () => {
    before('alertDelivery', 'urgentAlert');
    before('alertRecipient', 'urgentAlert');
    before('alertResponse', 'urgentAlert');
    before('questionReminder', 'whereaboutsQuestion');
    before('questionReply', 'whereaboutsQuestion');
    before('guestSession', 'member');
    before('pushSubscription', 'member');
    before('child', 'member');
    before('member', 'invitation');
    before('updateReply', 'groupUpdate');
    before('childReport', 'updateReply');
    before('groupUpdate', 'clientTap');
    before('groupUpdate', 'member');
  });
});

describe('neutralOutingName', () => {
  it('uses the start date in the outing time zone, with no full stop', () => {
    expect(neutralOutingName(new Date('2030-12-27T10:00:00Z'), 'UTC')).toBe('Outing on 27 Dec');
  });

  it('reads the date in the outing time zone, not UTC', () => {
    // Lagos is UTC+1: 23:30 UTC on 27 Dec is 00:30 on 28 Dec there.
    expect(neutralOutingName(new Date('2030-12-27T23:30:00Z'), 'Africa/Lagos')).toBe(
      'Outing on 28 Dec',
    );
    expect(neutralOutingName(new Date('2030-12-27T02:00:00Z'), 'America/Toronto')).toBe(
      'Outing on 26 Dec',
    );
  });

  it('gives a plain three-letter month for every month, single-digit days unpadded', () => {
    const names = Array.from({ length: 12 }, (_, m) =>
      neutralOutingName(new Date(Date.UTC(2030, m, 5, 12)), 'UTC'),
    );
    expect(names[8]).toBe('Outing on 5 Sep');
    for (const n of names) expect(n).toMatch(/^Outing on \d{1,2} [A-Z][a-z]{2}$/);
  });
});
