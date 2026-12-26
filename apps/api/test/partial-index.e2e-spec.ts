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

  describe('group tables', () => {
    const stamp = Date.now();
    let outingId: string;
    let invitationId: string;

    beforeAll(async () => {
      const organizer = await prisma.organizer.create({
        data: { email: `partial-index-${stamp}@example.test`, name: 'Organizer' },
      });
      const outing = await prisma.outing.create({
        data: {
          organizerId: organizer.id,
          name: 'Partial index outing',
          startsAt: new Date('2027-01-10T10:00:00Z'),
          endsAt: new Date('2027-01-10T18:00:00Z'),
          timeZone: 'America/Toronto',
        },
      });
      outingId = outing.id;
      const invitation = await prisma.invitation.create({
        data: {
          outingId,
          token: `member-token-${stamp}`,
          expiresAt: new Date('2027-01-10T18:00:00Z'),
          revokedAt: new Date(), // revoked, so it does not count as the active invitation
        },
      });
      invitationId = invitation.id;
    });

    it('allows only one active invitation per outing', async () => {
      const first = await prisma.invitation.create({
        data: {
          outingId,
          token: `active-a-${stamp}`,
          expiresAt: new Date('2027-01-10T18:00:00Z'),
          revokedAt: new Date(),
        },
      });
      const active = await prisma.invitation.create({
        data: { outingId, token: `active-b-${stamp}`, expiresAt: new Date('2027-01-10T18:00:00Z') },
      });
      await expect(
        prisma.invitation.create({
          data: {
            outingId,
            token: `active-c-${stamp}`,
            expiresAt: new Date('2027-01-10T18:00:00Z'),
            revokedAt: null,
          },
        }),
      ).rejects.toMatchObject({ code: 'P2002' });
      await prisma.invitation.update({ where: { id: active.id }, data: { revokedAt: new Date() } });
      await expect(
        prisma.invitation.create({
          data: {
            outingId,
            token: `active-d-${stamp}`,
            expiresAt: new Date('2027-01-10T18:00:00Z'),
          },
        }),
      ).resolves.toBeDefined();
      expect(first.id).toBeDefined();
    });

    it('allows only one approved co-organizer per outing', async () => {
      const make = (status: 'pending' | 'approved', role: 'guest' | 'co_organizer') =>
        prisma.member.create({
          data: { outingId, invitationId, displayName: 'Guest', status, role },
        });
      await make('approved', 'co_organizer');
      await expect(make('approved', 'co_organizer')).rejects.toMatchObject({ code: 'P2002' });
      await expect(make('pending', 'co_organizer')).resolves.toBeDefined();
      await expect(make('approved', 'guest')).resolves.toBeDefined();
    });

    it('allows one push subscription per member and one for the organizer', async () => {
      const make = (memberId: string | null, tag: string) =>
        prisma.pushSubscription.create({
          data: {
            outingId,
            memberId,
            endpoint: `https://fcm.googleapis.com/${tag}-${stamp}`,
            p256dh: 'p',
            auth: 'a',
          },
        });
      const m1 = await prisma.member.create({
        data: { outingId, invitationId, displayName: 'One', status: 'approved' },
      });
      const m2 = await prisma.member.create({
        data: { outingId, invitationId, displayName: 'Two', status: 'approved' },
      });
      await make(null, 'org-a');
      await expect(make(null, 'org-b')).rejects.toMatchObject({ code: 'P2002' });
      await make(m1.id, 'm1-a');
      await expect(make(m1.id, 'm1-b')).rejects.toMatchObject({ code: 'P2002' });
      await expect(make(m2.id, 'm2-a')).resolves.toBeDefined();
    });

    it('allows only one open whereabouts question per child', async () => {
      const mkChild = (name: string) => prisma.child.create({ data: { outingId, name } });
      const c1 = await mkChild('Child one');
      const c2 = await mkChild('Child two');
      const ask = (childId: string, status: 'open' | 'resolved') =>
        prisma.whereaboutsQuestion.create({ data: { outingId, childId, status } });
      await ask(c1.id, 'open');
      await expect(ask(c1.id, 'open')).rejects.toMatchObject({ code: 'P2002' });
      await expect(ask(c1.id, 'resolved')).resolves.toBeDefined();
      await expect(ask(c2.id, 'open')).resolves.toBeDefined();
    });

    it('allows only one open urgent alert per child', async () => {
      const child = await prisma.child.create({ data: { outingId, name: 'Alert child' } });
      const raise = (status: 'open' | 'reunited') =>
        prisma.urgentAlert.create({
          data: {
            outingId,
            childId: child.id,
            status,
            tappedAt: new Date(),
            receivedAt: new Date(),
            late: false,
          },
        });
      await raise('open');
      await expect(raise('open')).rejects.toMatchObject({ code: 'P2002' });
      await expect(raise('reunited')).resolves.toBeDefined();
      await prisma.urgentAlert.updateMany({
        where: { childId: child.id, status: 'open' },
        data: { status: 'reunited' },
      });
      await expect(raise('open')).resolves.toBeDefined();
    });

    it('allows only one open group update per outing', async () => {
      const otherOuting = await prisma.outing.create({
        data: {
          organizerId: (await prisma.outing.findUniqueOrThrow({ where: { id: outingId } }))
            .organizerId,
          name: 'Other outing',
          startsAt: new Date('2027-01-10T10:00:00Z'),
          endsAt: new Date('2027-01-10T18:00:00Z'),
          timeZone: 'America/Toronto',
        },
      });
      const post = (oid: string, status: 'open' | 'replaced') =>
        prisma.groupUpdate.create({
          data: {
            outingId: oid,
            text: 'Update',
            status,
            tappedAt: new Date(),
            receivedAt: new Date(),
            late: false,
          },
        });
      await post(outingId, 'open');
      await expect(post(outingId, 'open')).rejects.toMatchObject({ code: 'P2002' });
      await expect(post(outingId, 'replaced')).resolves.toBeDefined();
      await expect(post(otherOuting.id, 'open')).resolves.toBeDefined();
    });
  });
});
