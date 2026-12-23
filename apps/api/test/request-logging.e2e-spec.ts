import { Controller, Get, INestApplication, Param } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import pino from 'pino';
import { pinoHttp } from 'pino-http';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { buildHttpLoggerOptions } from '../src/logging/logger-options';
import { HTTP_LOGGER } from '../src/logging/logging.constants';

@Controller('test-only/outings')
class OutingLookupController {
  @Get(':id')
  find(@Param('id') id: string) {
    return { found: id.length > 0 };
  }

  @Get(':id/fail')
  fail(@Param('id') id: string): never {
    // A careless message that echoes the path value, as real bugs often do.
    throw new Error(`lookup failed for ${id}`);
  }
}

/**
 * Runs the real app with its request logger writing to an in-memory sink, so
 * these tests check the log lines the API actually emits, not the options alone.
 */
describe('Request logging (integration)', () => {
  let app: INestApplication;
  const lines: Record<string, unknown>[] = [];

  beforeAll(async () => {
    const sink = { write: (line: string) => lines.push(JSON.parse(line)) };
    const httpLogger = pinoHttp({
      ...buildHttpLoggerOptions({}),
      logger: pino({ level: 'info' }, sink as never),
    });
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [OutingLookupController],
    })
      .overrideProvider(HTTP_LOGGER)
      .useValue(httpLogger)
      .compile();
    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();
  });

  afterAll(() => app.close());
  beforeEach(() => lines.splice(0));

  const completed = () => lines.filter((line) => line.msg === 'request completed');

  it('logs the route pattern and request id, never path values or the query string', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/test-only/outings/parent%40example.com?token=abc123secret')
      .set('Authorization', 'Bearer secret-token')
      .expect(200);

    expect(completed()).toEqual([
      expect.objectContaining({
        level: 30,
        req: { id: res.headers['x-request-id'], method: 'GET' },
        res: { statusCode: 200 },
        route: '/v1/test-only/outings/:id',
      }),
    ]);
    expect(JSON.stringify(lines)).not.toMatch(/example|secret|Bearer/);
  });

  it('logs unknown routes at warn, without their path', async () => {
    await request(app.getHttpServer())
      .get('/v2/children/MiaSurname?token=abc123secret')
      .expect(404);

    expect(completed()).toEqual([
      expect.objectContaining({ level: 40, route: '<unmatched>', res: { statusCode: 404 } }),
    ]);
    expect(JSON.stringify(lines)).not.toMatch(/secret|MiaSurname/);
  });

  it('logs a server error by route pattern, with the path value redacted from its detail', async () => {
    await request(app.getHttpServer())
      .get('/v1/test-only/outings/parent%40example.com/fail')
      .expect(500);

    expect(lines).toContainEqual(
      expect.objectContaining({
        level: 50,
        msg: 'Server error 500 on GET /v1/test-only/outings/:id/fail',
      }),
    );
    expect(lines).toContainEqual(expect.objectContaining({ err: { type: 'Error' } }));
    // The filter keeps the message and stack for debugging, minus the path value.
    expect(lines).toContainEqual(
      expect.objectContaining({ detail: expect.stringContaining('lookup failed for [redacted]') }),
    );
    expect(JSON.stringify(lines)).not.toMatch(/example/);
  });

  it('logs a request whose body fails to parse', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/test-only/outings/x')
      .set('Content-Type', 'application/json')
      .send('{"broken":')
      .expect(400);

    expect(completed()).toEqual([
      expect.objectContaining({
        level: 40,
        req: expect.objectContaining({ id: res.headers['x-request-id'] }),
      }),
    ]);
  });

  it('records a well-formed client id next to the API-generated one', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/test-only/outings/abc')
      .set('X-Request-Id', 'edge-7f3a9c21')
      .expect(200);

    expect(res.headers['x-request-id']).not.toBe('edge-7f3a9c21');
    expect(completed()).toEqual([
      expect.objectContaining({
        clientRequestId: 'edge-7f3a9c21',
        req: expect.objectContaining({ id: res.headers['x-request-id'] }),
      }),
    ]);
  });

  it('does not log health probes, with or without a trailing slash', async () => {
    await request(app.getHttpServer()).get('/health').expect(200);
    await request(app.getHttpServer()).get('/health/').expect(200);

    expect(completed()).toEqual([]);
  });
});
