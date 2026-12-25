import { ForbiddenException, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma, PrismaClient } from '@rallvo/database';
import { randomUUID } from 'node:crypto';
import { AppModule } from '../src/app.module';
import { createApp } from '../src/app.setup';
import { hashToken, newToken } from '../src/auth/domain/tokens';
import { CLOCK } from '../src/common/clock';
import { EMAIL_PROVIDER } from '../src/integrations/email/email-provider';
import { GroupService } from '../src/group/group.service';
import { GuestAccessService } from '../src/group/guest-access.service';
import { FakeEmailProvider } from '../src/integrations/email/fake-email.provider';

const FRONTEND_URL = 'https://app.example.test';
const BASE_ENV: Record<string, string> = {
  APP_ENV: 'local',
  ORGANIZER_APP_ENABLED: 'true',
  EMAIL_PROVIDER: 'fake',
  PAYMENTS_PROVIDER: 'fake',
  EMAIL_FROM: 'Rallvo <no-reply@example.test>',
  FRONTEND_URL,
  WEB_URL: FRONTEND_URL,
  TRUST_PROXY: '1',
};
const T0 = new Date('2030-06-01T12:00:00Z');
const HOUR = 3_600_000;

interface Harness {
  app: INestApplication;
  fake: FakeEmailProvider;
  clock: { now: Date };
  close: () => Promise<void>;
}

async function buildApp(env: Record<string, string>): Promise<Harness> {
  const merged = { ...BASE_ENV, ...env };
  const saved: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(merged)) {
    saved[key] = process.env[key];
    process.env[key] = value;
  }
  const fake = new FakeEmailProvider();
  const clock = { now: new Date(T0) };
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(EMAIL_PROVIDER)
    .useValue(fake)
    .overrideProvider(CLOCK)
    .useValue(() => new Date(clock.now))
    .compile();
  const app = await createApp(moduleRef);
  await app.init();
  return {
    app,
    fake,
    clock,
    close: async () => {
      await app.close();
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    },
  };
}

/** Holds the outing row lock (as every write does) until `release()`; `commit` runs inside it. */
async function holdLock(
  prisma: PrismaClient,
  outingId: string,
  inside: (tx: Prisma.TransactionClient) => Promise<void>,
) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let locked!: () => void;
  const ready = new Promise<void>((resolve) => (locked = resolve));
  const tx = prisma.$transaction(async (t) => {
    await t.$queryRaw`SELECT id FROM "Outing" WHERE id = ${outingId} FOR UPDATE`;
    await inside(t);
    locked();
    await gate;
  });
  await ready;
  return { release, done: tx };
}

const settledWithin = async (p: Promise<unknown>, ms: number) => {
  let settled = false;
  void p.then(
    () => (settled = true),
    () => (settled = true),
  );
  await new Promise((r) => setTimeout(r, ms));
  return settled;
};

describe('Group consistency under the outing lock (integration)', () => {
  const prisma = new PrismaClient();
  let h: Harness;
  let n = 0;

  beforeAll(async () => {
    h = await buildApp({});
  });
  afterAll(async () => {
    await h.close();
    await prisma.$disconnect();
  });
  beforeEach(() => {
    h.clock.now = new Date(T0);
  });

  const world = async () => {
    const organizer = await prisma.organizer.create({
      data: { email: `c-${randomUUID()}@example.test`, name: 'Org' },
    });
    const outing = await prisma.outing.create({
      data: {
        organizerId: organizer.id,
        name: 'Park',
        timeZone: 'UTC',
        startsAt: new Date(T0.getTime() + 48 * HOUR),
        endsAt: new Date(T0.getTime() + 54 * HOUR),
      },
    });
    await prisma.entitlement.create({
      data: {
        outingId: outing.id,
        productCode: 'GROUP_PASS_7D',
        source: 'complimentary',
        sourceRef: randomUUID(),
        startsAt: T0,
        endsAt: new Date(T0.getTime() + 7 * 24 * HOUR),
      },
    });
    const invitation = await prisma.invitation.create({
      data: { outingId: outing.id, token: newToken().raw, expiresAt: outing.endsAt },
    });
    const addMember = async (
      status: 'pending' | 'approved',
      role: 'guest' | 'co_organizer' = 'guest',
    ) => {
      const member = await prisma.member.create({
        data: {
          outingId: outing.id,
          invitationId: invitation.id,
          displayName: `M${++n}`,
          status,
          role,
          requestedAt: T0,
          decidedAt: status === 'approved' ? T0 : null,
        },
      });
      const token = newToken();
      await prisma.guestSession.create({
        data: { tokenHash: hashToken(token.raw), memberId: member.id, expiresAt: outing.endsAt },
      });
      return { member, raw: token.raw };
    };
    return { organizer, outing, invitation, addMember };
  };

  it('a guest read waits for a committing removal, then sees the removal', async () => {
    const w = await world();
    const guest = await w.addMember('approved');
    const lock = await holdLock(prisma, w.outing.id, async (t) => {
      await t.member.update({ where: { id: guest.member.id }, data: { status: 'removed' } });
    });
    const read = h.app.get(GuestAccessService).read(w.outing.id, guest.raw);
    expect(await settledWithin(read, 400)).toBe(false);
    lock.release();
    await lock.done;
    const res = await read;
    expect(res.me.status).toBe('removed');
    expect(res.adults).toBeNull();
  });

  it('a guest read waits for a pass suspension, then reports closed', async () => {
    const w = await world();
    const guest = await w.addMember('approved');
    const lock = await holdLock(prisma, w.outing.id, async (t) => {
      await t.entitlement.updateMany({
        where: { outingId: w.outing.id },
        data: { suspendedAt: T0 },
      });
    });
    const read = h.app.get(GuestAccessService).read(w.outing.id, guest.raw);
    expect(await settledWithin(read, 400)).toBe(false);
    lock.release();
    await lock.done;
    const res = await read;
    expect(res.adults).toBeNull();
    expect(res.closedReason).not.toBeNull();
  });

  it('a co-organizer group read waits for a demotion, then is refused', async () => {
    const w = await world();
    const co = await w.addMember('approved', 'co_organizer');
    const lock = await holdLock(prisma, w.outing.id, async (t) => {
      await t.member.update({ where: { id: co.member.id }, data: { role: 'guest' } });
    });
    const read = h.app
      .get(GroupService)
      .readGroup(w.outing.id, { kind: 'co_organizer', memberId: co.member.id });
    const outcome = read.then(
      () => 'ok',
      (e: unknown) => (e instanceof ForbiddenException ? 'forbidden' : 'other'),
    );
    expect(await settledWithin(read, 400)).toBe(false);
    lock.release();
    await lock.done;
    expect(await outcome).toBe('forbidden');
  });

  it.each([
    ['demoted', { role: 'guest' as const }],
    ['removed', { status: 'removed' as const }],
  ])('a co-organizer %s after the guard cannot write', async (_label, change) => {
    const w = await world();
    const co = await w.addMember('approved', 'co_organizer');
    const pending = await w.addMember('pending');
    const actor = { kind: 'co_organizer' as const, memberId: co.member.id };
    await prisma.member.update({ where: { id: co.member.id }, data: change });
    const svc = h.app.get(GroupService);
    await expect(svc.approve(w.outing.id, pending.member.id, actor)).rejects.toMatchObject({
      response: { code: 'not_a_member' },
    });
    await expect(svc.declineAll(w.outing.id, actor)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.createInvitation(w.outing.id, actor)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    const still = await prisma.member.findUniqueOrThrow({ where: { id: pending.member.id } });
    expect(still.status).toBe('pending');
  });

  it('a write reads the clock after the lock: setup closing while it waits blocks it', async () => {
    const w = await world();
    const pending = await w.addMember('pending');
    const lock = await holdLock(prisma, w.outing.id, async () => undefined);
    const write = h.app
      .get(GroupService)
      .approve(w.outing.id, pending.member.id, { kind: 'organizer', organizerId: w.organizer.id });
    const outcome = write.then(
      () => 'ok',
      (e: { response?: { code?: string } }) => e.response?.code,
    );
    expect(await settledWithin(write, 300)).toBe(false);
    h.clock.now = new Date(T0.getTime() + 55 * HOUR); // past the outing end while waiting
    lock.release();
    await lock.done;
    expect(await outcome).toBe('group_closed');
    const still = await prisma.member.findUniqueOrThrow({ where: { id: pending.member.id } });
    expect(still.status).toBe('pending');
  });

  it('a join reads the clock after the lock: an invite that expired while waiting is refused', async () => {
    const w = await world();
    const lock = await holdLock(prisma, w.outing.id, async () => undefined);
    const join = h.app.get(GuestAccessService).join(w.invitation.token, 'Late', () => null);
    const outcome = join.then(
      () => 'ok',
      (e: { response?: { code?: string } }) => e.response?.code,
    );
    expect(await settledWithin(join, 300)).toBe(false);
    h.clock.now = new Date(T0.getTime() + 55 * HOUR);
    lock.release();
    await lock.done;
    expect(await outcome).toBe('invite_unavailable');
    expect(await prisma.member.count({ where: { outingId: w.outing.id } })).toBe(0);
  });
});
