import { Controller, Get, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';

// Deliberately not the config default, so the CORS tests prove the value is wired through.
const FRONTEND_URL = 'https://app.test';

@Controller('test-only')
class ThrowingController {
  @Get('boom')
  boom() {
    throw new Error('database password leaked in message');
  }
}

describe('API (integration)', () => {
  let app: INestApplication;
  const originalFrontendUrl = process.env.FRONTEND_URL;

  beforeAll(async () => {
    process.env.FRONTEND_URL = FRONTEND_URL;
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ThrowingController],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    // Do not leak this test's value into other suites in the same Jest process.
    if (originalFrontendUrl === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = originalFrontendUrl;
  });

  it('GET /health returns ok', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body).toMatchObject({ status: 'ok', service: 'rallvo-api' });
  });

  it('sends security headers and hides the framework', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
  });

  it('allows the configured frontend origin via CORS', async () => {
    const res = await request(app.getHttpServer())
      .get('/health')
      .set('Origin', FRONTEND_URL)
      .expect(200);
    expect(res.headers['access-control-allow-origin']).toBe(FRONTEND_URL);
  });

  it('does not allow other origins', async () => {
    const res = await request(app.getHttpServer())
      .get('/health')
      .set('Origin', 'https://evil.example')
      .expect(200);
    // A fixed origin is always echoed back; the browser rejects the mismatch.
    // This fails if CORS is ever widened to '*' or to reflect any origin.
    expect(res.headers['access-control-allow-origin']).toBe(FRONTEND_URL);
  });

  it('returns the standard error shape for unknown routes', async () => {
    const res = await request(app.getHttpServer()).get('/nope').expect(404);
    expect(res.body).toMatchObject({ statusCode: 404, path: '/nope' });
    expect(typeof res.body.timestamp).toBe('string');
  });

  it('does not echo query strings back in error responses', async () => {
    const res = await request(app.getHttpServer()).get('/nope?token=secret').expect(404);
    expect(res.body).toMatchObject({ path: '/nope', message: 'Cannot GET /nope' });
    expect(JSON.stringify(res.body)).not.toContain('secret');
  });

  it('does not leak query strings through a 5xx', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/test-only/boom?token=secret')
      .expect(500);
    expect(res.body).toMatchObject({
      path: '/v1/test-only/boom',
      message: 'Internal server error',
    });
    expect(JSON.stringify(res.body)).not.toContain('secret');
  });

  it('answers malformed JSON with 400 (mapped by Nest)', async () => {
    const res = await request(app.getHttpServer())
      .post('/health')
      .set('Content-Type', 'application/json')
      .send('{"broken":')
      .expect(400);
    expect(res.body).toMatchObject({ statusCode: 400, path: '/health' });
  });

  it('answers an oversized body with 413, not a 500', async () => {
    // body-parser's default JSON limit is 100 kB; its error is not an HttpException.
    const res = await request(app.getHttpServer())
      .post('/health')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ blob: 'x'.repeat(200_000) }))
      .expect(413);
    expect(res.body).toMatchObject({ statusCode: 413, message: 'request entity too large' });
  });

  it('hides internal error details from clients', async () => {
    const res = await request(app.getHttpServer()).get('/v1/test-only/boom').expect(500);
    expect(res.body).toMatchObject({ statusCode: 500, message: 'Internal server error' });
    expect(JSON.stringify(res.body)).not.toContain('password');
  });

  it('serves application routes under the /v1 prefix only', async () => {
    await request(app.getHttpServer()).get('/v1/test-only/boom').expect(500);
    await request(app.getHttpServer()).get('/test-only/boom').expect(404);
  });

  it('keeps /health outside the version prefix for infrastructure probes', async () => {
    await request(app.getHttpServer()).get('/health').expect(200);
    await request(app.getHttpServer()).get('/v1/health').expect(404);
  });

  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

  it('tags every response with its own request id, never one the caller chose', async () => {
    const plain = await request(app.getHttpServer()).get('/health').expect(200);
    expect(plain.headers['x-request-id']).toMatch(UUID);

    const forwarded = await request(app.getHttpServer())
      .get('/health')
      .set('X-Request-Id', 'support-case-0042')
      .expect(200);
    expect(forwarded.headers['x-request-id']).toMatch(UUID);
    expect(forwarded.headers['x-request-id']).not.toBe(plain.headers['x-request-id']);
  });

  it('puts the request id in error responses so a report can be matched to its log line', async () => {
    const res = await request(app.getHttpServer()).get('/v1/test-only/boom').expect(500);
    expect(res.body.requestId).toMatch(UUID);
    expect(res.body.requestId).toBe(res.headers['x-request-id']);
  });

  it('tags unknown routes outside /v1 too', async () => {
    const res = await request(app.getHttpServer()).get('/nope').expect(404);
    expect(res.headers['x-request-id']).toMatch(UUID);
    expect(res.body.requestId).toBe(res.headers['x-request-id']);
  });

  it('tags requests whose body fails to parse, which never reach a route', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/test-only/boom')
      .set('Content-Type', 'application/json')
      .send('{"broken":')
      .expect(400);
    expect(res.headers['x-request-id']).toMatch(UUID);
    expect(res.body.requestId).toBe(res.headers['x-request-id']);
  });
});
