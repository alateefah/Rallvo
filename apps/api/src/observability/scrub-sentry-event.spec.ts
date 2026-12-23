// Tests for the shared scrubber (packages/shared has no test runner of its own).
import { scrubSentryEvent, scrubSentryLog, scrubSentrySpan, stripQuery } from '@rallvo/shared';

describe('stripQuery', () => {
  it('removes the query string and fragment, and leaves a bare path alone', () => {
    expect(stripQuery('/demo?token=abc#top')).toBe('/demo');
    expect(stripQuery('https://rallvo.test/demo#top')).toBe('https://rallvo.test/demo');
    expect(stripQuery('/demo')).toBe('/demo');
  });
});

describe('scrubSentryEvent', () => {
  const request = {
    method: 'POST',
    url: 'https://rallvo.test/outings/new?email=parent%40example.com',
    query_string: 'email=parent%40example.com',
    headers: { cookie: 'session=secret' },
    cookies: { session: 'secret' },
    data: { childName: 'Mia' },
    env: { REMOTE_ADDR: '203.0.113.7' },
  };

  it('keeps only the method, and the bare path when asked to', () => {
    expect(scrubSentryEvent({ request }, { keepPath: true }).request).toEqual({
      method: 'POST',
      url: 'https://rallvo.test/outings/new',
    });
    expect(scrubSentryEvent({ request }, { keepPath: false }).request).toEqual({ method: 'POST' });
  });

  it('keeps a deliberately set user id and drops everything else about the user', () => {
    expect(
      scrubSentryEvent(
        { user: { id: 'org_123', email: 'parent@example.com', ip_address: '203.0.113.7' } },
        { keepPath: true },
      ).user,
    ).toEqual({ id: 'org_123' });
    expect(
      scrubSentryEvent({ user: { ip_address: '203.0.113.7' } }, { keepPath: true }).user,
    ).toBeUndefined();
  });

  it('strips query strings from fetch and navigation breadcrumbs', () => {
    const { breadcrumbs } = scrubSentryEvent(
      {
        breadcrumbs: [
          { data: { url: '/v1/me?token=abc', 'http.query': '?token=abc' } },
          { data: { from: '/demo?ref=mail', to: '/outings/new?email=a%40b.co' } },
          { message: 'no data' },
        ],
      },
      { keepPath: true },
    );
    expect(breadcrumbs).toEqual([
      { data: { url: '/v1/me' } },
      { data: { from: '/demo', to: '/outings/new' } },
      { message: 'no data' },
    ]);
  });

  it('does not modify the event it was given', () => {
    const event = { request: { ...request } };
    scrubSentryEvent(event, { keepPath: false });
    expect(event.request.query_string).toBe('email=parent%40example.com');
  });
});

// Attribute names below are the ones @sentry/nestjs 11 actually sent in a local
// capture of a request to GET /v1/outings/parent%40example.com.
describe('scrubSentrySpan', () => {
  const serverSpan = {
    name: 'GET /v1/outings/:id',
    attributes: {
      'http.route': '/v1/outings/:id',
      'http.request.method': 'GET',
      'url.full': 'http://127.0.0.1:3011/v1/outings/parent%40example.com?token=abc123secret',
      'url.path': '/v1/outings/parent%40example.com',
      'url.query': '?token=abc123secret',
      'user_agent.original': 'curl/8.7.1',
      'http.response.status_code': 200,
    },
  };

  it('drops every URL and user agent from an API span, keeping the route pattern', () => {
    const out = scrubSentrySpan(serverSpan, { keepPath: false });
    expect(out.name).toBe('GET /v1/outings/:id');
    expect(out.attributes).toEqual({
      'http.route': '/v1/outings/:id',
      'http.request.method': 'GET',
      'http.response.status_code': 200,
    });
  });

  it('keeps the bare path on web spans, without the query string', () => {
    const out = scrubSentrySpan(serverSpan, { keepPath: true });
    expect(out.attributes).toMatchObject({
      'url.full': 'http://127.0.0.1:3011/v1/outings/parent%40example.com',
      'url.path': '/v1/outings/parent%40example.com',
    });
    expect(JSON.stringify(out)).not.toMatch(/abc123secret|curl/);
  });

  it('renames an API span that matched no route instead of exposing its raw path', () => {
    const out = scrubSentrySpan(
      {
        name: 'GET /v2/children/MiaSurname',
        attributes: { 'url.path': '/v2/children/MiaSurname' },
      },
      { keepPath: false },
    );
    expect(out).toEqual({ name: 'GET <unmatched>', attributes: {} });
  });

  it('leaves internal spans alone', () => {
    const span = { name: 'jsonParser', attributes: { 'express.type': 'middleware' } };
    expect(scrubSentrySpan(span, { keepPath: false })).toEqual(span);
  });
});

describe('scrubSentryLog', () => {
  it('drops raw paths and raw errors from forwarded log lines', () => {
    const out = scrubSentryLog(
      {
        level: 'warn',
        message: 'request completed',
        attributes: {
          path: '/v2/children/MiaSurname',
          route: '<unmatched>',
          err: { message: 'lookup failed for parent@example.com' },
          responseTime: 3,
        },
      },
      { keepPath: false },
    );
    expect(out.attributes).toEqual({ route: '<unmatched>', responseTime: 3 });
  });
});

describe('scrubSentryEvent trace data', () => {
  it('scrubs the span attributes copied onto an error event', () => {
    const out = scrubSentryEvent(
      {
        contexts: {
          trace: {
            trace_id: 't',
            data: {
              'url.full': '/v1/outings/parent%40example.com',
              'http.route': '/v1/outings/:id',
            },
          },
        },
      },
      { keepPath: false },
    );
    expect(out.contexts?.trace).toEqual({
      trace_id: 't',
      data: { 'http.route': '/v1/outings/:id' },
    });
  });
});
