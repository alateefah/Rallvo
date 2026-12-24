import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@rallvo/database';
import * as Sentry from '@sentry/nestjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { createApp } from '../src/app.setup';
import { EMAIL_PROVIDER } from '../src/integrations/email/email-provider';
import { buildSentryOptions } from '../src/observability/sentry-options';

const FRONTEND_URL = 'https://app.example.test';
const ENV: Record<string, string> = {
  APP_ENV: 'local',
  ORGANIZER_APP_ENABLED: 'false',
  EMAIL_PROVIDER: 'fake',
  PAYMENTS_PROVIDER: 'fake',
  EMAIL_FROM: 'Rallvo <no-reply@example.test>',
  CONTACT_NOTIFY_TO: 'pilots@example.com',
  FRONTEND_URL,
  WEB_URL: FRONTEND_URL,
  TRUST_PROXY: '1',
};

describe('Contact Sentry event (integration)', () => {
  const prisma = new PrismaClient();
  const envelopes: unknown[] = [];
  let app: INestApplication;

  beforeAll(async () => {
    Sentry.init({
      ...buildSentryOptions({
        SENTRY_DSN: 'https://public@o0.ingest.sentry.io/0',
        NODE_ENV: 'development',
        SENTRY_ENVIRONMENT: 'local',
      }),
      transport: () => ({
        send: async (envelope) => {
          envelopes.push(envelope);
          return {};
        },
        flush: async () => true,
      }),
    });
    for (const [k, v] of Object.entries(ENV)) process.env[k] = v;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EMAIL_PROVIDER)
      .useValue({
        send: async () => {
          throw new Error('550 <pilot@example.com> Test Person Splash Bay');
        },
      })
      .compile();
    app = await createApp(moduleRef);
    await app.init();
  });
  afterAll(async () => {
    await app.close();
    await Sentry.close();
    await prisma.$disconnect();
  });

  it('carries only the enquiry id', async () => {
    await prisma.contactRequest.deleteMany();
    await request(app.getHttpServer())
      .post('/v1/contact')
      .set('Origin', FRONTEND_URL)
      .set('X-Forwarded-For', '10.9.9.9')
      .send({
        name: 'Test Person',
        email: 'pilot@example.com',
        organisation: 'Splash Bay',
        message: 'Secret plan',
      })
      .expect(202);
    await Sentry.flush(2000);

    const [row] = await prisma.contactRequest.findMany();
    const events = envelopes.flatMap((e) =>
      ((e as [unknown, [{ type: string }, Record<string, unknown>][]])[1] ?? [])
        .filter(([h]) => h.type === 'event')
        .map(([, payload]) => payload),
    );
    const failed = events.filter((e) => e.message === 'Contact notification failed');
    expect(failed).toHaveLength(1);
    const event = failed[0] as {
      extra?: Record<string, unknown>;
      request?: { data?: unknown; headers?: unknown };
      user?: unknown;
    };
    expect(event.extra?.contactRequestId).toBe(row?.id);
    const serialised = JSON.stringify(envelopes);
    for (const secret of ['Test Person', 'pilot@example.com', 'Splash Bay', 'Secret plan']) {
      expect(serialised).not.toContain(secret);
    }
    expect(event.request?.data).toBeUndefined();
    expect(event.request?.headers).toBeUndefined();
    expect(event.user).toBeUndefined();
  });
});
