import { Test } from '@nestjs/testing';
import { PrismaClient } from '@rallvo/database';
import { AppModule } from '../src/app.module';
import { ContactService } from '../src/contact/contact.service';
import { retentionCutoff } from '../src/contact/domain/retention-cutoff';

const NOW = new Date('2030-06-01T12:00:00Z');
const MONTHS = 24;

describe('contact cleanup (integration)', () => {
  let prisma: PrismaClient;
  let service: ContactService;
  let close: () => Promise<void>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = moduleRef.createNestApplication();
    await app.init();
    service = app.get(ContactService);
    prisma = new PrismaClient();
    close = async () => {
      await prisma.$disconnect();
      await app.close();
    };
  });
  afterAll(() => close());
  beforeEach(async () => {
    await prisma.contactRequest.deleteMany();
  });

  const seed = (tag: string, createdAt: Date) =>
    prisma.contactRequest.create({
      data: { name: tag, email: `${tag}@example.test`, organisation: 'Org', createdAt },
    });

  it('deletes only rows older than the retention period', async () => {
    const cutoff = retentionCutoff(NOW, MONTHS)!;
    await seed('old', new Date(cutoff.getTime() - 1));
    await seed('boundary', cutoff);
    await seed('newer', new Date(cutoff.getTime() + 1));

    expect(await service.deleteExpired(NOW, MONTHS)).toBe(1);

    const left = await prisma.contactRequest.findMany({ select: { name: true } });
    expect(left.map((r) => r.name).sort()).toEqual(['boundary', 'newer']);
  });

  it('with retention not set (0) deletes nothing', async () => {
    await seed('ancient', new Date('2000-01-01T00:00:00Z'));
    expect(await service.deleteExpired(NOW, 0)).toBe(0);
    expect(await prisma.contactRequest.count()).toBe(1);
  });
});
