import type { IncomingMessage, ServerResponse } from 'node:http';
import { buildHttpLoggerOptions } from './logger-options';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

type Options = {
  level: string;
  serializers: {
    req: (req: unknown) => Record<string, unknown>;
    res: (res: unknown) => Record<string, unknown>;
    err: (err: unknown) => Record<string, unknown>;
  };
  autoLogging: { ignore: (req: IncomingMessage) => boolean };
  genReqId: (req: IncomingMessage, res: ServerResponse) => string;
  customProps: (req: IncomingMessage, res: ServerResponse) => Record<string, unknown>;
  customLogLevel: (req: IncomingMessage, res: ServerResponse, err?: Error) => string;
  customSuccessObject: (req: IncomingMessage, res: ServerResponse, val: object) => object;
  customErrorObject: (req: IncomingMessage, res: ServerResponse, err: Error, val: object) => object;
};

const options = (env: Record<string, string | undefined> = {}) =>
  buildHttpLoggerOptions(env) as unknown as Options;

/** What pino-http hands the request serializer when the request arrives. */
function wrappedRequest(url: string) {
  return {
    id: 'req-12345678',
    method: 'GET',
    url,
    headers: { authorization: 'Bearer secret-token', cookie: 'session=secret-cookie' },
  };
}

describe('buildHttpLoggerOptions', () => {
  it('logs at info by default, at LOG_LEVEL when set, and is silent under tests', () => {
    expect(options({}).level).toBe('info');
    expect(options({ LOG_LEVEL: 'debug' }).level).toBe('debug');
    expect(options({ NODE_ENV: 'test', LOG_LEVEL: 'debug' }).level).toBe('silent');
  });

  it('treats an empty LOG_LEVEL as the default instead of crashing pino at boot', () => {
    expect(options({ LOG_LEVEL: '' }).level).toBe('info');
  });

  it('binds only the id and method of a request to its log lines, never its URL or headers', () => {
    const logged = options().serializers.req(
      wrappedRequest('/v1/outings/parent%40example.com?token=abc123secret'),
    );
    expect(logged).toEqual({ id: 'req-12345678', method: 'GET' });
  });

  it('logs the route pattern of a matched request on completion, never its values or query', () => {
    const { customSuccessObject, customErrorObject } = options();
    const matched = {
      url: '/outings/parent%40example.com?token=abc123secret',
      originalUrl: '/v1/outings/parent%40example.com?token=abc123secret',
      route: { path: '/v1/outings/:id' },
    } as unknown as IncomingMessage;
    const res = {} as ServerResponse;

    const success = customSuccessObject(matched, res, { responseTime: 3 });
    expect(success).toEqual({ responseTime: 3, route: '/v1/outings/:id' });
    const failure = customErrorObject(matched, res, new Error('x'), { responseTime: 3 });
    expect(failure).toEqual({ responseTime: 3, route: '/v1/outings/:id' });
    expect(JSON.stringify([success, failure])).not.toMatch(/secret|example/);
  });

  it('logs a fixed label, never the path, for a request that matched no route', () => {
    const unmatched = {
      url: '/v2/children/MiaSurname?token=abc123secret',
    } as unknown as IncomingMessage;
    expect(options().customSuccessObject(unmatched, {} as ServerResponse, {})).toEqual({
      route: '<unmatched>',
    });
  });

  it('logs only the type of an error, never its message', () => {
    const err = options().serializers.err as (e: unknown) => unknown;
    expect(err(new TypeError('lookup failed for parent@example.com'))).toEqual({
      type: 'TypeError',
    });
  });

  it('logs only the status code of a response', () => {
    const logged = options().serializers.res({
      statusCode: 201,
      headers: { 'set-cookie': 'session=secret' },
    });
    expect(logged).toEqual({ statusCode: 201 });
  });

  it('does not log health probes, however the probe spells the path', () => {
    const { ignore } = options().autoLogging;
    for (const url of ['/health', '/health?probe=1', '/health/', '/HEALTH']) {
      expect(ignore({ url } as IncomingMessage)).toBe(true);
    }
    expect(ignore({ url: '/v1/outings' } as IncomingMessage)).toBe(false);
    expect(ignore({ url: '/v1/health' } as IncomingMessage)).toBe(false);
  });

  it('always generates its own request id and returns it to the client', () => {
    const setHeader = jest.fn();
    const id = options().genReqId(
      { headers: { 'x-request-id': 'edge-7f3a9c21' } } as unknown as IncomingMessage,
      { setHeader } as unknown as ServerResponse,
    );
    expect(id).toMatch(UUID);
    expect(setHeader).toHaveBeenCalledWith('X-Request-Id', id);
  });

  it('logs a well-formed client id separately, and drops a malformed one', () => {
    const { customProps } = options();
    const res = {} as ServerResponse;
    expect(
      customProps(
        { headers: { 'x-request-id': 'edge-7f3a9c21' } } as unknown as IncomingMessage,
        res,
      ),
    ).toEqual({ clientRequestId: 'edge-7f3a9c21' });
    expect(
      customProps({ headers: { 'x-request-id': 'bad id\n' } } as unknown as IncomingMessage, res),
    ).toEqual({});
    expect(customProps({ headers: {} } as IncomingMessage, res)).toEqual({});
  });

  it('logs failed requests at warn (4xx) and error (5xx) so a higher LOG_LEVEL keeps them', () => {
    const { customLogLevel } = options();
    const req = {} as IncomingMessage;
    const res = (statusCode: number) => ({ statusCode }) as ServerResponse;
    expect(customLogLevel(req, res(200))).toBe('info');
    expect(customLogLevel(req, res(302))).toBe('info');
    expect(customLogLevel(req, res(404))).toBe('warn');
    expect(customLogLevel(req, res(500))).toBe('error');
    expect(customLogLevel(req, res(200), new Error('stream broke'))).toBe('error');
  });
});
