import {
  dueForClosure,
  dueForPurge,
  dueForWarning,
  feedbackCommentCutoff,
  isWarningDue,
} from './select-due';

const NOW = new Date('2030-06-01T12:00:00Z');
const min = (n: number) => new Date(NOW.getTime() + n * 60_000);

describe('select-due', () => {
  it('warn window is [endsAt - 15 min, endsAt), oldest first, at most 50', () => {
    const q = dueForWarning(NOW);
    expect(q.where).toMatchObject({
      closedAt: null,
      closingWarnedAt: null,
      endsAt: { gt: NOW, lte: min(15) },
      entitlement: { is: { revokedAt: null, suspendedAt: null } },
    });
    expect(q.orderBy).toEqual({ endsAt: 'asc' });
    expect(q.take).toBe(50);
  });

  it('close: entitlement, closedAt null, endsAt <= now; oldest first, at most 50', () => {
    const q = dueForClosure(NOW);
    expect(q.where).toMatchObject({
      closedAt: null,
      entitlement: { isNot: null },
      endsAt: { lte: NOW },
    });
    expect(q.orderBy).toEqual([
      { sweepFailedAt: { sort: 'asc', nulls: 'first' } },
      { endsAt: 'asc' },
    ]);
    expect(q.take).toBe(50);
  });

  it('purge: closedAt + 24 h <= now or deleted early, purgedAt null; oldest first, at most 20', () => {
    const q = dueForPurge(NOW);
    expect(q.where).toEqual({
      purgedAt: null,
      OR: [
        { closedAt: { lte: new Date('2030-05-31T12:00:00Z') } },
        { closedAt: { not: null }, reportDeletedEarly: true },
      ],
    });
    // Recently failed outings go last, so a stuck one cannot hold a batch slot forever.
    expect(q.orderBy).toEqual([
      { sweepFailedAt: { sort: 'asc', nulls: 'first' } },
      { closedAt: 'asc' },
    ]);
    expect(q.take).toBe(20);
  });

  it('clears feedback comments after 30 days', () => {
    expect(feedbackCommentCutoff(NOW)).toEqual(new Date('2030-05-02T12:00:00Z'));
  });

  describe('isWarningDue', () => {
    const base = {
      status: 'scheduled',
      startsAt: min(-120),
      endsAt: min(10),
      closedAt: null,
      closingWarnedAt: null,
      entitlement: { suspendedAt: null, revokedAt: null },
    };
    it('is due inside the window', () => expect(isWarningDue(base, NOW)).toBe(true));
    it('is due at exactly 15 minutes out, not at the end', () => {
      expect(isWarningDue({ ...base, endsAt: min(15) }, NOW)).toBe(true);
      expect(isWarningDue({ ...base, endsAt: NOW }, NOW)).toBe(false);
    });
    it('is not due before the window', () =>
      expect(isWarningDue({ ...base, endsAt: min(16) }, NOW)).toBe(false));
    it.each([
      ['already warned', { closingWarnedAt: NOW }],
      ['closed', { closedAt: NOW }],
      ['completed', { status: 'completed' }],
      ['unpaid', { entitlement: null }],
      ['suspended', { entitlement: { suspendedAt: NOW, revokedAt: null } }],
      ['revoked', { entitlement: { suspendedAt: null, revokedAt: NOW } }],
      ['shorter than 15 minutes', { startsAt: min(-4) }],
    ])('is not due when %s', (_n, over) =>
      expect(isWarningDue({ ...base, ...over }, NOW)).toBe(false),
    );
  });
});
