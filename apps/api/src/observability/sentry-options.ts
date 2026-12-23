import { scrubSentryEvent, scrubSentryLog, scrubSentrySpan, stripQuery } from '@rallvo/shared';
import * as Sentry from '@sentry/nestjs';
import type { ExhaustiveDataCollection, NodeOptions } from '@sentry/nestjs';
import { HEALTH_ROUTE, isHealthProbe } from '../logging/health-probe';

/**
 * Sentry options for the API, built from the environment so they can be tested.
 *
 * Privacy first: no automatic data collection (IP addresses, headers, cookies,
 * bodies, query strings, local variables), and every event is scrubbed again
 * before it is sent: errors, spans and logs. They carry the route pattern,
 * never path values.
 */
export function buildSentryOptions(env: Record<string, string | undefined>): NodeOptions {
  const dsn = env.SENTRY_DSN || undefined;
  const environment = env.SENTRY_ENVIRONMENT || 'local';

  return {
    dsn,
    enabled: Boolean(dsn) && env.NODE_ENV !== 'test',
    environment,
    release: env.SENTRY_RELEASE || undefined,
    // Every trace locally, so a test request is always visible; 10% in production.
    tracesSampleRate: environment === 'production' ? 0.1 : 1,
    integrations: [
      // Probes run every few seconds; tracing them would bury real requests.
      Sentry.httpIntegration({ ignoreIncomingRequests: (urlPath) => isHealthProbe(urlPath) }),
      // Request lines stay in the container logs; only problems go to Sentry Logs.
      Sentry.pinoIntegration({ log: { levels: ['warn', 'error', 'fatal'] } }),
    ],
    dataCollection: {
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
    } satisfies ExhaustiveDataCollection,
    // httpIntegration skips the request span for probes, but Nest's handler span
    // would still start its own trace; drop it by route.
    ignoreSpans: [{ attributes: { 'http.route': HEALTH_ROUTE } }],
    beforeSend: (event) => scrubSentryEvent(event, { keepPath: false }),
    // Spans are streamed (SDK 11 default), so this is the hook that sees them;
    // `beforeSendTransaction` would never run.
    beforeSendSpan: (span) => scrubSentrySpan(span, { keepPath: false }),
    beforeSendLog: (log) => scrubSentryLog(log, { keepPath: false }),
    beforeBreadcrumb: (crumb) => {
      const url = crumb.data?.url;
      return typeof url === 'string'
        ? { ...crumb, data: { ...crumb.data, url: stripQuery(url) } }
        : crumb;
    },
  };
}
