import * as Sentry from '@sentry/nestjs';

/** Reports a server error (5xx) to Sentry. A no-op when Sentry is disabled. */
export function captureServerError(exception: unknown): void {
  Sentry.captureException(exception, { mechanism: { handled: false, type: 'rallvo.http_filter' } });
}
