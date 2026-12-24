import * as Sentry from '@sentry/nestjs';

/** One Sentry warning per honeypot hit: the event count is the counter. Carries no data. */
export function reportContactHoneypot(): void {
  Sentry.captureMessage('Contact honeypot hit', { level: 'warning' });
}

/** The enquiry id is the only detail; the row holds the rest. */
export function reportContactNotifyFailed(contactRequestId: string): void {
  Sentry.captureMessage('Contact notification failed', {
    level: 'error',
    extra: { contactRequestId },
  });
}
