import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Options } from 'pino-http';
import { isHealthProbe } from './health-probe';
import { REQUEST_ID_HEADER, readClientRequestId } from './request-id';

type RoutedRequest = IncomingMessage & { route?: { path?: unknown } };

/** Logged in place of the path of a request that matched no route. */
export const UNMATCHED_ROUTE = '<unmatched>';

/**
 * Where a request went, for its completion log line: the matched route pattern
 * (`/v1/outings/:id`), or a fixed label when no route matched, since a stray
 * path can hold a name or token. Read at response time, because routing has
 * not happened yet when pino-http first sees the request.
 */
export function routeOf(req: RoutedRequest): string {
  const route = req.route?.path;
  return typeof route === 'string' ? route : UNMATCHED_ROUTE;
}

/**
 * Options for the API's single pino-http logger: JSON lines, one per request,
 * tagged with a request id the API generates, and that same id on every log
 * line written while handling the request.
 *
 * Only the method, the route pattern (or `<unmatched>`), the status and the
 * error type are logged. Path values, query strings, headers and bodies
 * can carry tokens or personal details, so they never reach log storage.
 */
export function buildHttpLoggerOptions(env: Record<string, string | undefined>): Options {
  return {
    level: env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL || 'info',
    genReqId: (_req: IncomingMessage, res: ServerResponse) => {
      const id = randomUUID();
      res.setHeader('X-Request-Id', id);
      return id;
    },
    customProps: (req: IncomingMessage) => {
      const clientRequestId = readClientRequestId(req.headers[REQUEST_ID_HEADER]);
      return clientRequestId ? { clientRequestId } : {};
    },
    // Failures stay visible when LOG_LEVEL is raised to warn or error.
    customLogLevel: (_req: IncomingMessage, res: ServerResponse, err?: Error) => {
      if (err || res.statusCode >= 500) return 'error';
      return res.statusCode >= 400 ? 'warn' : 'info';
    },
    customSuccessObject: (req: IncomingMessage, _res: ServerResponse, val: object) => ({
      ...val,
      route: routeOf(req),
    }),
    customErrorObject: (req: IncomingMessage, _res: ServerResponse, _err: Error, val: object) => ({
      ...val,
      route: routeOf(req),
    }),
    serializers: {
      // Bound to every log line of the request, before routing: id and method only.
      req: (req: { id?: unknown; method?: string }) => ({ id: req.id, method: req.method }),
      res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      // pino-http attaches the raw error to 5xx lines; its message can hold path
      // values or tokens. The error filter logs a redacted copy instead.
      err: (err: { name?: unknown }) => ({
        type: typeof err?.name === 'string' ? err.name : 'Error',
      }),
    },
    // Container and load-balancer probes would otherwise drown out real traffic.
    autoLogging: { ignore: (req: IncomingMessage) => isHealthProbe(req.url) },
  };
}
