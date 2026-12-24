import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@rallvo/database';
import * as Sentry from '@sentry/nestjs';
import pino from 'pino';
import { pinoHttp } from 'pino-http';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { createApp } from '../src/app.setup';
import { PrismaService } from '../src/prisma/prisma.service';
import { EMAIL_PROVIDER } from '../src/integrations/email/email-provider';
import { buildHttpLoggerOptions } from '../src/logging/logger-options';
import { HTTP_LOGGER } from '../src/logging/logging.constants';
import { buildSentryOptions } from '../src/observability/sentry-options';

const secrets = ['Leaky Larry', 'larry@example.com'];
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

// Built here, away from the secrets, so Sentry's source-context lines for the throwing frame
// cannot quote the test's own literals.
const failure = (message: string): Error => new Error(message);

describe('Contact Sentry event (integration)', () => {
  const prisma = new PrismaClient();
  const envelopes: unknown[] = [];
  const logLines: string[] = [];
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
      .overrideProvider(HTTP_LOGGER)
      .useValue(
        pinoHttp({
          ...buildHttpLoggerOptions({}),
          // A real pino logger (the test environment would otherwise silence it).
          logger: pino({ level: 'info' }, {
            write: (line: string) => logLines.push(line),
          } as never),
        }),
      )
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

  it('a database failure answers 500 and leaks neither name nor email to Sentry or logs', async () => {
    const prismaService = app.get(PrismaService);
    jest
      .spyOn(prismaService.contactRequest, 'create')
      .mockRejectedValue(failure(`insert failed for ${secrets[0]} <${secrets[1]}>`));
    envelopes.length = 0;
    logLines.length = 0;
    const res = await request(app.getHttpServer())
      .post('/v1/contact')
      .set('Origin', FRONTEND_URL)
      .set('X-Forwarded-For', '10.9.9.10')
      .send({
        name: secrets[0],
        email: secrets[1],
        organisation: 'Splash Bay',
        message: 'Secret plan',
      });
    await Sentry.flush(2000);
    jest.restoreAllMocks();
    expect(res.status).toBe(500);
    const everything = JSON.stringify(envelopes) + logLines.join('') + JSON.stringify(res.body);
    // The sink really receives the filter's error line, so "nothing logged" is meaningful.
    expect(logLines.join('')).toContain('Server error 500');
    for (const secret of [...secrets, 'Secret plan']) {
      expect(everything).not.toContain(secret);
    }
  });
});
