import { Prisma, PrismaClient } from '@rallvo/database';
import setupTestDb, { truncateTestTables } from './setup-test-db';

describe('database (integration)', () => {
  const prisma = new PrismaClient();
  afterAll(() => prisma.$disconnect());

  async function seedOuting() {
    const organizer = await prisma.organizer.create({
      data: { email: `o-${Date.now()}-${Math.random()}@example.test`, name: 'Test Organizer' },
    });
    const outing = await prisma.outing.create({
      data: {
        organizerId: organizer.id,
        name: 'Test outing',
        startsAt: new Date('2030-01-01T10:00:00Z'),
        endsAt: new Date('2030-01-01T18:00:00Z'),
        timeZone: 'America/Toronto',
      },
    });
    return { organizer, outing };
  }

  const paymentData = (outingId: string, purchaserId: string, status: 'pending' | 'failed') => ({
    productCode: 'GROUP_PASS_7D',
    livemode: false,
    amountMinor: 1499,
    currency: 'CAD',
    status,
    outingId,
    purchaserId,
    scheduleStartsAt: new Date('2030-01-01T10:00:00Z'),
    scheduleEndsAt: new Date('2030-01-01T18:00:00Z'),
  });

  it('rejects a second pending payment for the same outing', async () => {
    const { organizer, outing } = await seedOuting();
    await prisma.payment.create({ data: paymentData(outing.id, organizer.id, 'pending') });

    const attempt = prisma.payment.create({
      data: paymentData(outing.id, organizer.id, 'pending'),
    });
    await expect(attempt).rejects.toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
    await expect(attempt).rejects.toMatchObject({ code: 'P2002' });
  });

  it('allows a new pending payment once the earlier one is no longer pending', async () => {
    const { organizer, outing } = await seedOuting();
    await prisma.payment.create({ data: paymentData(outing.id, organizer.id, 'failed') });
    await expect(
      prisma.payment.create({ data: paymentData(outing.id, organizer.id, 'pending') }),
    ).resolves.toBeDefined();
  });

  it('stores a ContactRequest with notifiedAt null by default', async () => {
    const row = await prisma.contactRequest.create({
      data: {
        name: 'Test Person',
        email: `pilot-${Date.now()}@example.com`,
        organisation: 'Test Resort',
      },
    });
    expect(row.notifiedAt).toBeNull();
    expect(row.message).toBeNull();
    expect(row.createdAt).toBeInstanceOf(Date);
    expect(row.id).toEqual(expect.any(String));
  });

  it('empties application tables between runs but keeps migrations', async () => {
    await seedOuting();
    await truncateTestTables(prisma);
    expect(await prisma.outing.count()).toBe(0);
    expect(await prisma.organizer.count()).toBe(0);
    const [m] = await prisma.$queryRaw<
      { n: bigint }[]
    >`SELECT count(*) AS n FROM _prisma_migrations`;
    expect(Number(m?.n)).toBeGreaterThan(0);
  });

  describe('global setup guard', () => {
    const original = process.env.TEST_DATABASE_URL;
    afterEach(() => {
      process.env.TEST_DATABASE_URL = original;
    });

    it('refuses a database whose name does not end in _test', async () => {
      process.env.TEST_DATABASE_URL = 'postgresql://rallvo:rallvo@localhost:5433/rallvo';
      await expect(setupTestDb()).rejects.toThrow(/must end in _test/);
    });

    it('truncate refuses when the connected database is not a _test database', async () => {
      const executeRawUnsafe = jest.fn();
      const fake = {
        $queryRawUnsafe: jest.fn().mockResolvedValue([{ db: 'rallvo' }]),
        $executeRawUnsafe: executeRawUnsafe,
      };
      await expect(truncateTestTables(fake as never)).rejects.toThrow(/must end in _test/);
      expect(executeRawUnsafe).not.toHaveBeenCalled();
    });

    it('refuses a missing TEST_DATABASE_URL', async () => {
      delete process.env.TEST_DATABASE_URL;
      await expect(setupTestDb()).rejects.toThrow(/TEST_DATABASE_URL is required/);
    });
  });
});
