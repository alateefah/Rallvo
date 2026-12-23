// Browser-side Sentry. NEXT_PUBLIC_* values must be written out literally so
// Next.js inlines them into the bundle.
import * as Sentry from '@sentry/nextjs';
import { buildSentryOptions } from './lib/sentry-options';

Sentry.init(
  buildSentryOptions({
    dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
    environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT,
    nodeEnv: process.env.NODE_ENV,
  }),
);

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
