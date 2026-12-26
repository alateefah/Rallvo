import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type {
  Child,
  ChildReport,
  Member,
  PrismaClient,
  PushSubscription,
  WhereaboutsQuestion,
} from '@rallvo/database';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { createApp } from '../../src/app.setup';
import { hashToken, newToken } from '../../src/auth/domain/tokens';
import { CLOCK } from '../../src/common/clock';
import { EMAIL_PROVIDER } from '../../src/integrations/email/email-provider';
import { FakeEmailProvider } from '../../src/integrations/email/fake-email.provider';
import { FakePushProvider } from '../../src/integrations/push/fake-push.provider';
import { PUSH_PROVIDER } from '../../src/integrations/push/push-provider';

export const FRONTEND_URL = 'https://app.example.test';
export const T0 = new Date('2030-06-01T12:00:00Z');
export const HOUR = 3_600_000;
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

export interface Harness {
  app: INestApplication;
  fake: FakeEmailProvider;
  pushFake: FakePushProvider;
  clock: { now: Date };
  close: () => Promise<void>;
}

export async function buildApp(env: Record<string, string> = {}): Promise<Harness> {
  const merged = { ...BASE_ENV, ...env };
  const saved: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(merged)) {
    saved[key] = process.env[key];
    process.env[key] = value;
  }
  const fake = new FakeEmailProvider();
  const pushFake = new FakePushProvider();
  const clock = { now: new Date(T0) };
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(EMAIL_PROVIDER)
    .useValue(fake)
    .overrideProvider(PUSH_PROVIDER)
    .useValue(pushFake)
    .overrideProvider(CLOCK)
    .useValue(() => new Date(clock.now))
    .compile();
  const app = await createApp(moduleRef);
  await app.init();
  return {
    app,
    fake,
    pushFake,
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
const freshIp = () => `10.9.${Math.floor(++ipCounter / 250)}.${(ipCounter % 250) + 1}`;
const local = (date: Date) => date.toISOString().slice(0, 16);
const schedule = () => ({
  timeZone: 'UTC',
  startLocal: local(new Date(T0.getTime() + 48 * HOUR)),
  endLocal: local(new Date(T0.getTime() + 54 * HOUR)),
});

export type Method = 'post' | 'get' | 'patch' | 'delete' | 'put';
export interface Auth {
  session?: string;
  guest?: { outingId: string; raw: string };
}

/** The Phase 3 test helpers (sign-in, outing, members, seeded rows), bound to one harness. */
export function coordinationHelpers(h: Harness, prisma: PrismaClient) {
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
    over: {
      status?: 'pending' | 'approved' | 'declined' | 'removed' | 'left';
      sessionExpiresAt?: Date;
      role?: 'guest' | 'co_organizer';
      name?: string;
      decidedAt?: Date;
    } = {},
  ): Promise<{ member: Member; guest: { outingId: string; raw: string } }> => {
    let invitation = await prisma.invitation.findFirst({ where: { outingId, revokedAt: null } });
    if (!invitation) {
      invitation = await prisma.invitation.create({
        data: {
          outingId,
          token: newToken().raw,
          expiresAt: new Date(T0.getTime() + 54 * HOUR),
        },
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
        decidedAt: status !== 'pending' ? (over.decidedAt ?? new Date(T0)) : null,
      },
    });
    const token = newToken();
    await prisma.guestSession.create({
      data: {
        tokenHash: hashToken(token.raw),
        memberId: member.id,
        expiresAt: over.sessionExpiresAt ?? new Date(T0.getTime() + 54 * HOUR),
      },
    });
    return { member, guest: { outingId, raw: token.raw } as { outingId: string; raw: string } };
  };

  const addChild = (outingId: string, name = 'Ada'): Promise<Child> =>
    prisma.child.create({ data: { outingId, name } });

  const addReport = (
    outingId: string,
    childId: string,
    over: {
      memberId?: string | null;
      kind?: 'with_me' | 'can_see' | 'saw_earlier' | 'no_longer';
      place?: string;
      at?: Date;
    } = {},
  ): Promise<ChildReport> =>
    prisma.childReport.create({
      data: {
        outingId,
        childId,
        memberId: over.memberId ?? null,
        kind: over.kind ?? 'with_me',
        place: over.place ?? null,
        tappedAt: over.at ?? T0,
        receivedAt: over.at ?? T0,
        late: false,
      },
    });

  const addQuestion = (
    outingId: string,
    childId: string,
    over: { status?: 'open' | 'resolved' | 'unresolved' | 'canceled' } = {},
  ): Promise<WhereaboutsQuestion> =>
    prisma.whereaboutsQuestion.create({
      data: {
        outingId,
        childId,
        askedByMemberId: null,
        status: over.status ?? 'open',
        createdAt: T0,
        closedAt: over.status && over.status !== 'open' ? T0 : null,
        closedByOrganizer: !!over.status && over.status !== 'open',
      },
    });

  let epN = 0;
  const subscribe = (outingId: string, memberId: string | null): Promise<PushSubscription> =>
    prisma.pushSubscription.create({
      data: {
        outingId,
        memberId,
        endpoint: `https://fcm.googleapis.com/fcm/send/alert-${randomUUID()}-${++epN}`,
        p256dh: 'p',
        auth: 'a',
      },
    });

  return {
    send,
    signedIn,
    makeOuting,
    setup,
    addMember,
    addChild,
    addReport,
    addQuestion,
    subscribe,
  };
}
