import type { Prisma } from '@rallvo/database';

/**
 * The per-organizer lock that outing PATCH, checkout start and every payment path that writes the
 * outing take first, so none of them can interleave. Lock order everywhere: Organizer, then the
 * outing and payment rows.
 */
export async function lockOrganizer(
  tx: Prisma.TransactionClient,
  organizerId: string,
): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "Organizer" WHERE id = ${organizerId} FOR UPDATE`;
}
