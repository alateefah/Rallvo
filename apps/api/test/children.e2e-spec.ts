import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@rallvo/database';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { createApp } from '../src/app.setup';
import { hashToken, newToken } from '../src/auth/domain/tokens';
import { CLOCK } from '../src/common/clock';
import { EMAIL_PROVIDER } from '../src/integrations/email/email-provider';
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
const CAP = 3;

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

let ipCounter = 0;
const freshIp = () => `10.4.${Math.floor(++ipCounter / 250)}.${(ipCounter % 250) + 1}`;
const local = (date: Date) => date.toISOString().slice(0, 16);
const schedule = (startHours = 48, hours = 6) => ({
  timeZone: 'UTC',
  startLocal: local(new Date(T0.getTime() + startHours * HOUR)),
  endLocal: local(new Date(T0.getTime() + (startHours + hours) * HOUR)),
});

type Method = 'post' | 'get' | 'patch' | 'delete' | 'put';
interface Auth {
  session?: string;
  guest?: { outingId: string; raw: string };
}

describe('Children (integration)', () => {
  const prisma = new PrismaClient();
  let h: Harness;

  beforeAll(async () => {
    h = await buildApp({ GROUP_MAX_CHILDREN: String(CAP) });
  });
  afterAll(async () => {
    await h.close();
    await prisma.$disconnect();
  });
  beforeEach(() => {
    h.clock.now = new Date(T0);
  });

  const send = (method: Method, path: string, auth: Auth = {}, body?: object) => {
    const req = request(h.app.getHttpServer())[method](path);
    req.set('X-Forwarded-For', freshIp());
    if (method !== 'get') req.set('Origin', FRONTEND_URL);
    const cookies: string[] = [];
    if (auth.session) cookies.push(`rallvo_session=${auth.session}`);
    if (auth.guest) cookies.push(`rallvo_guest_${auth.guest.outingId}=${auth.guest.raw}`);
    if (cookies.length) req.set('Cookie', cookies.join('; '));
    return body ? req.send(body) : req;
  };

  const signedIn = async () => {
    const email = `person-${randomUUID()}@example.test`;
    await send('post', '/v1/auth/sign-in', {}, { email }).expect(202);
    const link = h.fake.lastLinkTo(email) as string;
    const token = new URLSearchParams(new URL(link).hash.slice(1)).get('token');
    const res = await send('post', '/v1/auth/verify', {}, { token, name: 'Test Organizer' });
    const raw = res.headers['set-cookie'] as unknown as string[];
    return { session: /rallvo_session=([^;]+)/.exec(raw[0] ?? '')?.[1] as string };
  };

  const makeOuting = async (session: string, paid = true) => {
    const res = await send(
      'post',
      '/v1/outings',
      { session },
      { name: 'Park day', ...schedule() },
    ).expect(201);
    const outingId = (res.body as { id: string }).id;
    if (paid) {
      await prisma.entitlement.create({
        data: {
          outingId,
          productCode: 'GROUP_PASS_7D',
          source: 'complimentary',
          sourceRef: randomUUID(),
          startsAt: T0,
          endsAt: new Date(T0.getTime() + 7 * 24 * HOUR),
        },
      });
    }
    return outingId;
  };

  const setup = async (paid = true) => {
    const { session } = await signedIn();
    const outingId = await makeOuting(session, paid);
    return { session, outingId, org: { session } as Auth };
  };

  const addMember = async (
    outingId: string,
    over: { status?: 'pending' | 'approved'; role?: 'guest' | 'co_organizer'; name?: string } = {},
  ) => {
    let invitation = await prisma.invitation.findFirst({ where: { outingId, revokedAt: null } });
    if (!invitation) {
      invitation = await prisma.invitation.create({
        data: { outingId, token: newToken().raw, expiresAt: new Date(T0.getTime() + 54 * HOUR) },
      });
    }
    const status = over.status ?? 'approved';
    const member = await prisma.member.create({
      data: {
        outingId,
        invitationId: invitation.id,
        displayName: over.name ?? 'Guest',
        status,
        role: over.role ?? 'guest',
        requestedAt: new Date(T0),
        decidedAt: status === 'approved' ? new Date(T0) : null,
      },
    });
    const token = newToken();
    await prisma.guestSession.create({
      data: {
        tokenHash: hashToken(token.raw),
        memberId: member.id,
        expiresAt: new Date(T0.getTime() + 54 * HOUR),
      },
    });
    return { member, guest: { outingId, raw: token.raw } as { outingId: string; raw: string } };
  };

  const add = (outingId: string, auth: Auth, body: object) =>
    send('post', `/v1/outings/${outingId}/children`, auth, body);
  const edit = (outingId: string, childId: string, auth: Auth, body: object) =>
    send('patch', `/v1/outings/${outingId}/children/${childId}`, auth, body);
  const del = (outingId: string, childId: string, auth: Auth) =>
    send('delete', `/v1/outings/${outingId}/children/${childId}`, auth);
  const okBody = {
    name: 'Ada',
    ageRange: 'age_3_5',
    guardianMemberId: null,
    guardianConfirmed: true,
  };

  it('adds, edits and deletes a child', async () => {
    const { outingId, org } = await setup();
    const { member } = await addMember(outingId, { name: 'Sam' });
    const created = await add(outingId, org, okBody).expect(201);
    expect(created.body.children).toEqual([
      { id: expect.any(String), name: 'Ada', ageRange: 'age_3_5', guardian: { kind: 'organizer' } },
    ]);
    const childId = created.body.children[0].id as string;

    const edited = await edit(outingId, childId, org, {
      name: '  Ada B  ',
      ageRange: null,
      guardianMemberId: member.id,
      guardianConfirmed: true,
    }).expect(200);
    expect(edited.body.children[0]).toMatchObject({
      name: 'Ada B',
      ageRange: null,
      guardian: { kind: 'member', memberId: member.id, displayName: 'Sam' },
    });

    const gone = await del(outingId, childId, org).expect(200);
    expect(gone.body.children).toEqual([]);
    expect(await prisma.child.count({ where: { id: childId } })).toBe(0);
  });

  it('rejects an invalid name and age range', async () => {
    const { outingId, org } = await setup();
    const bad = await add(outingId, org, { ...okBody, name: '   ' }).expect(400);
    expect(bad.body.code).toBe('invalid_name');
    await add(outingId, org, { ...okBody, ageRange: 'toddler' }).expect(400);
  });

  it('refuses a co-organizer guest cookie (no organizer session: 401)', async () => {
    const { outingId, org } = await setup();
    const co = await addMember(outingId, { role: 'co_organizer' });
    await add(outingId, { guest: co.guest }, okBody).expect(401);
    const created = await add(outingId, org, okBody).expect(201);
    const childId = created.body.children[0].id as string;
    await edit(outingId, childId, { guest: co.guest }, { name: 'X' }).expect(401);
    await del(outingId, childId, { guest: co.guest }).expect(401);
  });

  it('404s for another organizer', async () => {
    const a = await setup();
    const b = await setup();
    await add(a.outingId, b.org, okBody).expect(404);
    const created = await add(a.outingId, a.org, okBody).expect(201);
    const childId = created.body.children[0].id as string;
    await edit(a.outingId, childId, b.org, { name: 'X' }).expect(404);
    await del(a.outingId, childId, b.org).expect(404);
  });

  it('404s for a child that belongs to another outing', async () => {
    const a = await setup();
    const b = await setup();
    const created = await add(b.outingId, b.org, okBody).expect(201);
    const childId = created.body.children[0].id as string;
    await edit(a.outingId, childId, a.org, { name: 'X' }).expect(404);
    await del(a.outingId, childId, a.org).expect(404);
  });

  it('rejects a guardian from another outing and a pending member', async () => {
    const a = await setup();
    const b = await setup();
    const other = await addMember(b.outingId);
    const pending = await addMember(a.outingId, { status: 'pending' });
    for (const id of [other.member.id, pending.member.id, 'nope']) {
      const res = await add(a.outingId, a.org, {
        ...okBody,
        guardianMemberId: id,
      }).expect(400);
      expect(res.body.code).toBe('invalid_guardian');
    }
  });

  it('requires the guardian confirmation', async () => {
    const { outingId, org } = await setup();
    const { member } = await addMember(outingId);
    for (const guardianConfirmed of [false, undefined]) {
      const res = await add(outingId, org, { ...okBody, guardianConfirmed }).expect(400);
      expect(res.body.code).toBe('guardian_confirmation_required');
      expect(res.body.message).toBe('Confirm that the guardian agreed.');
    }
    const created = await add(outingId, org, okBody).expect(201);
    const childId = created.body.children[0].id as string;
    const res = await edit(outingId, childId, org, { guardianMemberId: member.id }).expect(400);
    expect(res.body.code).toBe('guardian_confirmation_required');
    await edit(outingId, childId, org, { name: 'Renamed' }).expect(200);
  });

  it('enforces the child limit and serialises parallel adds', async () => {
    const { outingId, org } = await setup();
    for (let i = 0; i < CAP - 1; i++) await add(outingId, org, okBody).expect(201);
    const results = await Promise.all([add(outingId, org, okBody), add(outingId, org, okBody)]);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409]);
    const full = results.find((r) => r.status === 409);
    expect(full?.body.code).toBe('child_limit');
    const again = await add(outingId, org, okBody).expect(409);
    expect(again.body.code).toBe('child_limit');
    expect(await prisma.child.count({ where: { outingId } })).toBe(CAP);
  });

  it('is closed for an unpaid or ended outing', async () => {
    const unpaid = await setup(false);
    const res = await add(unpaid.outingId, unpaid.org, okBody).expect(409);
    expect(res.body.code).toBe('group_closed');

    const { outingId, org } = await setup();
    const created = await add(outingId, org, okBody).expect(201);
    const childId = created.body.children[0].id as string;
    h.clock.now = new Date(T0.getTime() + 100 * HOUR);
    await edit(outingId, childId, org, { name: 'X' }).expect(409);
    const closed = await del(outingId, childId, org).expect(409);
    expect(closed.body.code).toBe('group_closed');
  });

  it('sets guardianConfirmedAt when a guardian is re-picked for a child who needs one', async () => {
    const { outingId, org } = await setup();
    const { member } = await addMember(outingId);
    const created = await add(outingId, org, { ...okBody, guardianMemberId: member.id }).expect(
      201,
    );
    const childId = created.body.children[0].id as string;
    await prisma.child.update({
      where: { id: childId },
      data: { guardianMemberId: null, guardianConfirmedAt: null },
    });
    h.clock.now = new Date(T0.getTime() + HOUR);
    await edit(outingId, childId, org, {
      guardianMemberId: member.id,
      guardianConfirmed: true,
    }).expect(200);
    const row = await prisma.child.findUniqueOrThrow({ where: { id: childId } });
    expect(row.guardianMemberId).toBe(member.id);
    expect(row.guardianConfirmedAt).toEqual(h.clock.now);
  });
});
