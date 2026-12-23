// Loaded first by main.ts: Sentry must start before Nest, Express and pino are
// imported, so it can instrument them.
import * as Sentry from '@sentry/nestjs';
import { readSentryEnv } from './observability/local-env';
import { buildSentryOptions } from './observability/sentry-options';

Sentry.init(buildSentryOptions(readSentryEnv(process.env)));
