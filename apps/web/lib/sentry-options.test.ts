import type { ErrorEvent } from '@sentry/nextjs';
import { buildSentryOptions } from './sentry-options';

const DSN = 'https://publickey@o0.ingest.us.sentry.io/0';

describe('buildSentryOptions (web)', () => {
  it('stays off without a DSN, and under tests even with one', () => {
    expect(buildSentryOptions({}).enabled).toBe(false);
    expect(buildSentryOptions({ dsn: DSN, nodeEnv: 'test' }).enabled).toBe(false);
    expect(buildSentryOptions({ dsn: DSN, nodeEnv: 'production' }).enabled).toBe(true);
  });

  it('tags events with the deployment the build is for', () => {
    expect(buildSentryOptions({ dsn: DSN, environment: 'staging' }).environment).toBe('staging');
    expect(buildSentryOptions({ dsn: DSN }).environment).toBe('local');
  });

  it('samples every trace locally and 10% in production', () => {
    expect(buildSentryOptions({ dsn: DSN }).tracesSampleRate).toBe(1);
    expect(buildSentryOptions({ dsn: DSN, environment: 'production' }).tracesSampleRate).toBe(0.1);
  });

  it('collects no personal or request data automatically', () => {
    const { dataCollection } = buildSentryOptions({ dsn: DSN });
    expect(dataCollection).toMatchObject({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
    });
  });

  it('keeps the page path but drops the query string, user details and request data', () => {
    const { beforeSend } = buildSentryOptions({ dsn: DSN });
    const out = beforeSend?.(
      {
        request: {
          url: 'https://rallvo.test/demo?email=parent%40example.com',
          headers: { 'User-Agent': 'x', Cookie: 'session=secret' },
        },
        user: { ip_address: '203.0.113.7' },
        breadcrumbs: [{ category: 'navigation', data: { from: '/?ref=a', to: '/demo?token=abc' } }],
      } as unknown as ErrorEvent,
      {},
    );
    expect(out).toMatchObject({
      request: { url: 'https://rallvo.test/demo' },
      breadcrumbs: [{ data: { from: '/', to: '/demo' } }],
    });
    expect(JSON.stringify(out)).not.toMatch(/example|secret|203\.0\.113|token/);
  });

  it('scrubs spans and logs through the hooks the SDK actually calls', () => {
    const options = buildSentryOptions({ dsn: 'https://key@o1.ingest.sentry.io/1' });
    expect(options).not.toHaveProperty('beforeSendTransaction');

    const span = options.beforeSendSpan?.({
      name: 'GET /outings/abc',
      attributes: { 'url.full': 'https://rallvo.com/outings/abc?token=secret123' },
    } as never);
    expect(JSON.stringify(span)).toContain('/outings/abc');
    expect(JSON.stringify(span)).not.toContain('secret123');

    const log = options.beforeSendLog?.({
      level: 'error',
      message: 'render failed',
      attributes: { url: 'https://rallvo.com/outings/abc?token=secret123' },
    });
    expect(JSON.stringify(log)).not.toContain('secret123');
  });
});
