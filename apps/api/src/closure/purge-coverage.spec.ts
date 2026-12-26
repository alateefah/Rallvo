import { Prisma } from '@rallvo/database';
import { PURGE_TABLES } from './domain/purge-plan';

/** Models that hold no group data, or are kept on purpose. */
const KEEP = [
  'Outing',
  'Payment',
  'Refund',
  'Entitlement',
  'ProcessedWebhookEvent',
  'OrganizerFeedback',
];
const GROUP_KEYS = /(outingId|memberId|childId|alertId|questionId)$/i;

describe('purge schema coverage', () => {
  it('every model that points at an outing, member, child, alert or question is purged or kept on purpose', () => {
    const models = Prisma.dmmf.datamodel.models.filter((m) =>
      m.fields.some((f) => f.kind === 'scalar' && GROUP_KEYS.test(f.name)),
    );
    expect(models.length).toBeGreaterThan(10);
    const purged = new Set<string>(PURGE_TABLES);
    const uncovered = models
      .map((m) => m.name)
      .filter((n) => !KEEP.includes(n) && !purged.has(n.charAt(0).toLowerCase() + n.slice(1)));
    expect(uncovered).toEqual([]);
  });
});
