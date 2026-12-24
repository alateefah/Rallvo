import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { PrismaClient } from '@rallvo/database';

const DATABASE_PACKAGE = path.resolve(__dirname, '../../../packages/database');

export function assertTestDatabaseUrl(url: string | undefined): void {
  if (!url) {
    throw new Error('TEST_DATABASE_URL is required for integration tests');
  }
  let databaseName: string;
  try {
    databaseName = decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
  } catch {
    throw new Error('TEST_DATABASE_URL is not a valid URL');
  }
  if (!/_test$/.test(databaseName)) {
    throw new Error('TEST_DATABASE_URL database name must end in _test');
  }
}

type RawQuery = Pick<PrismaClient, '$queryRawUnsafe' | '$executeRawUnsafe'>;

/**
 * Empties every application table (keeps the schema and `_prisma_migrations`). Re-checks the
 * connected database name first, so it can never truncate anything but a `_test` database.
 */
export async function truncateTestTables(prisma: RawQuery): Promise<void> {
  const [row] = await prisma.$queryRawUnsafe<{ db: string }[]>('SELECT current_database() AS db');
  if (!row || !/_test$/.test(row.db)) {
    throw new Error('Refusing to truncate: connected database name must end in _test');
  }
  const tables = await prisma.$queryRawUnsafe<{ tablename: string }[]>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`,
  );
  if (tables.length === 0) return;
  const list = tables.map((t) => `"public"."${t.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

/**
 * Jest globalSetup for integration tests: applies migrations (non-destructive) to the test
 * database and empties its tables. Refuses any database whose name does not end in `_test`:
 * Prisma would otherwise load a `.env` and could hit the dev database.
 */
export default async function setupTestDb(): Promise<void> {
  const url = process.env.TEST_DATABASE_URL;
  assertTestDatabaseUrl(url);

  process.env.DATABASE_URL = url;
  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    cwd: DATABASE_PACKAGE,
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
  });

  const prisma = new PrismaClient({ datasources: { db: { url: url as string } } });
  try {
    await truncateTestTables(prisma);
  } finally {
    await prisma.$disconnect();
  }
}
