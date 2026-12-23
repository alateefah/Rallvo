import type { ErrorEvent } from '@sentry/nestjs';
import { HEALTH_ROUTE } from '../logging/health-probe';
import { buildSentryOptions } from './sentry-options';

const DSN = 'https://publickey@o0.ingest.us.sentry.io/0';

describe('buildSentryOptions', () => {
  it('stays off without a DSN, and under tests even with one', () => {
    expect(buildSentryOptions({}).enabled).toBe(false);
    expect(buildSentryOptions({ SENTRY_DSN: DSN, NODE_ENV: 'test' }).enabled).toBe(false);
    expect(buildSentryOptions({ SENTRY_DSN: DSN }).enabled).toBe(true);
  });

  it('tags events with the deployment and release', () => {
    const options = buildSentryOptions({
      SENTRY_DSN: DSN,
      SENTRY_ENVIRONMENT: 'staging',
      SENTRY_RELEASE: 'abc1234',
    });
    expect(options).toMatchObject({ dsn: DSN, environment: 'staging', release: 'abc1234' });
    expect(buildSentryOptions({ SENTRY_DSN: DSN }).environment).toBe('local');
  });

  it('samples every trace locally and 10% in production', () => {
    expect(buildSentryOptions({ SENTRY_DSN: DSN }).tracesSampleRate).toBe(1);
    expect(
      buildSentryOptions({ SENTRY_DSN: DSN, SENTRY_ENVIRONMENT: 'production' }).tracesSampleRate,
    ).toBe(0.1);
  });

  it('collects no personal or request data automatically', () => {
    expect(buildSentryOptions({ SENTRY_DSN: DSN }).dataCollection).toEqual({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
      frameContextLines: 5,
    });
  });

  it('scrubs every error before it leaves the API', () => {
    const { beforeSend } = buildSentryOptions({ SENTRY_DSN: DSN });
    const event = {
      request: {
        method: 'GET',
        url: 'https://api.rallvo.test/v1/outings/parent%40example.com?token=abc123secret',
        query_string: 'token=abc123secret',
        headers: { authorization: 'Bearer secret-token' },
        cookies: { session: 'secret-cookie' },
        data: { email: 'parent@example.com' },
      },
      user: { ip_address: '203.0.113.7' },
    } as unknown as ErrorEvent;

    const out = beforeSend?.(event, {});
    expect(out).toMatchObject({ request: { method: 'GET' } });
    expect(JSON.stringify(out)).not.toMatch(/secret|example|203\.0\.113|Bearer/);
  });

  it('scrubs spans and logs through the hooks the SDK actually calls', () => {
    const options = buildSentryOptions({ SENTRY_DSN: DSN });
    // Streamed spans (the SDK 11 default) only ever reach beforeSendSpan.
    expect(options.traceLifecycle ?? 'stream').toBe('stream');
    expect(options).not.toHaveProperty('beforeSendTransaction');

    const span = options.beforeSendSpan?.({
      name: 'GET /v2/children/MiaSurname',
      attributes: { 'url.full': 'http://127.0.0.1/v2/children/MiaSurname' },
    } as never);
    expect(JSON.stringify(span)).not.toContain('MiaSurname');

    const log = options.beforeSendLog?.({
      level: 'warn',
      message: 'request completed',
      attributes: { path: '/v2/children/MiaSurname', route: '<unmatched>' },
    });
    expect(JSON.stringify(log)).not.toContain('MiaSurname');
  });

  it('does not trace health probes', () => {
    const options = buildSentryOptions({ SENTRY_DSN: DSN });
    const integrations = options.integrations;
    expect(Array.isArray(integrations) && integrations.map((i) => i.name)).toContain('Http');
    expect(options.ignoreSpans).toEqual([{ attributes: { 'http.route': HEALTH_ROUTE } }]);
    expect(HEALTH_ROUTE.test('/health')).toBe(true);
    expect(HEALTH_ROUTE.test('/v1/outings/health')).toBe(false);
  });

  it('strips query strings from breadcrumb URLs of outgoing calls', () => {
    const { beforeBreadcrumb } = buildSentryOptions({ SENTRY_DSN: DSN });
    const crumb = beforeBreadcrumb?.(
      {
        category: 'http',
        data: {
          url: 'https://api.stripe.test/v1/checkout?client_secret=cs_secret',
          method: 'POST',
        },
      },
      {},
    );
    expect(crumb).toEqual({
      category: 'http',
      data: { url: 'https://api.stripe.test/v1/checkout', method: 'POST' },
    });
  });

  it('sends warn and error log lines to Sentry Logs, not every request line', () => {
    const integrations = buildSentryOptions({ SENTRY_DSN: DSN }).integrations;
    expect(Array.isArray(integrations) && integrations.map((i) => i.name)).toContain('Pino');
  });
});
