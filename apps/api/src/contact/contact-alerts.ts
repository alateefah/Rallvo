import * as Sentry from '@sentry/nestjs';

/** The enquiry id is the only detail; the row holds the rest. */
export function reportContactNotifyFailed(contactRequestId: string): void {
  Sentry.captureMessage('Contact notification failed', {
    level: 'error',
    extra: { contactRequestId },
  });
}
