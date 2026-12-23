// Server-side (Node.js runtime) Sentry, loaded by instrumentation.ts.
import * as Sentry from '@sentry/nextjs';
import { buildSentryOptions } from './lib/sentry-options';

Sentry.init(
  buildSentryOptions({
    dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
    environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT,
    nodeEnv: process.env.NODE_ENV,
  }),
);
