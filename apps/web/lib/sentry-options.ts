import { scrubSentryEvent, scrubSentryLog, scrubSentrySpan } from '@rallvo/shared';
import type { ExhaustiveDataCollection, init } from '@sentry/nextjs';

type SentryInitOptions = NonNullable<Parameters<typeof init>[0]>;

export interface WebSentryEnv {
  dsn?: string;
  /** Resolved once at build time by next.config (see NEXT_PUBLIC_SENTRY_ENVIRONMENT). */
  environment?: string;
  nodeEnv?: string;
}

/**
 * Sentry options shared by the browser, server and edge runtimes of the web app.
 *
 * The browser bundle only receives NEXT_PUBLIC_* values written out literally,
 * so callers pass them in rather than this module reading process.env.
 *
 * Privacy first: no automatic data collection, and every event is scrubbed
 * again before it leaves (errors, spans and logs): the page path is kept, its query string is not.
 * Session Replay is deliberately off: it records the screen, and Rallvo pages
 * will show children's names.
 */
export function buildSentryOptions(env: WebSentryEnv): SentryInitOptions {
  const dsn = env.dsn || undefined;
  const environment = env.environment || 'local';

  return {
    dsn,
    enabled: Boolean(dsn) && env.nodeEnv !== 'test',
    environment,
    tracesSampleRate: environment === 'production' ? 0.1 : 1,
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
    beforeSend: (event) => scrubSentryEvent(event, { keepPath: true }),
    // Spans are streamed (SDK 11 default), so this is the hook that sees them;
    // `beforeSendTransaction` would never run.
    beforeSendSpan: (span) => scrubSentrySpan(span, { keepPath: true }),
    beforeSendLog: (log) => scrubSentryLog(log, { keepPath: true }),
  };
}
