import { OutingStatus, PrismaClient } from '@prisma/client';
import { assertSeedAllowed } from './seed-guard';

// Fictional data only. Runs only against a local database (see seed-guard.ts).
const ORGANIZERS = [
  { email: 'organizer.one@example.test', name: 'Organizer One' },
  { email: 'organizer.two@example.test', name: 'Organizer Two' },
];

const STATUSES: OutingStatus[] = [
  OutingStatus.draft,
  OutingStatus.payment_pending,
  OutingStatus.scheduled,
  OutingStatus.canceled,
  OutingStatus.completed,
];

const HOUR_MS = 60 * 60 * 1000;

async function seed(prisma: PrismaClient): Promise<void> {
  assertSeedAllowed(process.env);

  const base = new Date('2030-06-01T09:00:00.000Z');
  const organizerIds: string[] = [];
  for (const o of ORGANIZERS) {
    const organizer = await prisma.organizer.upsert({
      where: { email: o.email },
      update: { name: o.name },
      create: { ...o, emailVerifiedAt: base },
    });
    organizerIds.push(organizer.id);
  }

  // One outing per status, with fixed ids so re-running updates rather than duplicates.
  for (const [i, status] of STATUSES.entries()) {
    const id = `00000000-0000-4000-8000-00000000000${i + 1}`;
    const startsAt = new Date(base.getTime() + i * 24 * HOUR_MS);
    const data = {
      organizerId: organizerIds[i % organizerIds.length] as string,
      name: `Seed outing (${status})`,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 8 * HOUR_MS),
      timeZone: 'America/Toronto',
      destination: 'Example Park',
      venueContact: 'Example venue desk',
      status,
    };
    await prisma.outing.upsert({ where: { id }, update: data, create: { id, ...data } });
  }
}

async function main(): Promise<void> {
  try {
    process.loadEnvFile(); // packages/database/.env, when present, as the Prisma CLI does
  } catch {
    // No .env file: DATABASE_URL must already be in the environment.
  }
  assertSeedAllowed(process.env);
  const prisma = new PrismaClient();
  try {
    await seed(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
