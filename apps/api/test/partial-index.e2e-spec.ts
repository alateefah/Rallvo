import { PrismaClient } from '@rallvo/database';

// Drift guard: Prisma cannot model this partial unique index, so a later `migrate dev` could drop it.
describe('database partial indexes', () => {
  const prisma = new PrismaClient();
  afterAll(() => prisma.$disconnect());

  it('has payment_one_pending_per_outing', async () => {
    const rows = await prisma.$queryRaw<{ indexdef: string }[]>`
      SELECT indexdef FROM pg_indexes WHERE indexname = 'payment_one_pending_per_outing'`;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.indexdef).toMatch(/UNIQUE/);
    expect(rows[0]?.indexdef).toMatch(/pending/);
  });
});
