import { normalizeEmail } from '../auth/domain/normalize-email';
import { getStripeMode } from './stripe-mode';

const APP_ENVS = ['local', 'staging', 'production'];

const SENTRY_ENVIRONMENTS = ['local', 'staging', 'production'];

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'];

/**
 * Validates the environment once at start-up (ConfigModule `validate`).
 * Fails fast instead of starting with a value that silently breaks the API.
 */
export function validateEnv(env: Record<string, unknown>): Record<string, unknown> {
  const problems: string[] = [];

  const port = env.PORT;
  if (port !== undefined && port !== '') {
    // Digits only: configuration.ts uses parseInt, which would read "1e3" as 1.
    const parsed = /^\d+$/.test(String(port)) ? Number(port) : NaN;
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
      problems.push('PORT must be an integer between 1 and 65535');
    }
  }

  const frontendUrl = env.FRONTEND_URL;
  if (env.NODE_ENV === 'production' && (typeof frontendUrl !== 'string' || frontendUrl === '')) {
    // Without this, a deployed API would quietly allow only http://localhost:3000 via CORS.
    problems.push('FRONTEND_URL is required in production');
  }
  if (typeof frontendUrl === 'string' && frontendUrl !== '') {
    try {
      const url = new URL(frontendUrl);
      if (url.origin !== frontendUrl) {
        problems.push(
          'FRONTEND_URL must be an origin only, e.g. https://rallvo.com (no path or slash)',
        );
      }
    } catch {
      problems.push('FRONTEND_URL must be a valid URL');
    }
  }

  const logLevel = env.LOG_LEVEL;
  if (logLevel !== undefined && logLevel !== '' && !LOG_LEVELS.includes(String(logLevel))) {
    // pino would otherwise crash at boot with a less obvious error.
    problems.push(`LOG_LEVEL must be one of ${LOG_LEVELS.join(', ')}`);
  }

  const sentryDsn = env.SENTRY_DSN;
  if (env.NODE_ENV === 'production' && (typeof sentryDsn !== 'string' || sentryDsn === '')) {
    // Founder rule: nothing is deployed without error monitoring.
    problems.push('SENTRY_DSN is required in production');
  } else if (
    typeof sentryDsn === 'string' &&
    sentryDsn !== '' &&
    !/^https?:\/\/[^@\s]+@[^/\s]+\/\d+$/.test(sentryDsn)
  ) {
    problems.push(
      'SENTRY_DSN must be a Sentry DSN, e.g. https://<key>@o<org>.ingest.sentry.io/<project>',
    );
  }

  const sentryEnvironment = env.SENTRY_ENVIRONMENT;
  if (
    env.NODE_ENV === 'production' &&
    sentryEnvironment !== 'staging' &&
    sentryEnvironment !== 'production'
  ) {
    // Without it, deployed errors would be filed as "local" and every trace sampled.
    problems.push('SENTRY_ENVIRONMENT must be staging or production when NODE_ENV=production');
  } else if (
    sentryEnvironment !== undefined &&
    sentryEnvironment !== '' &&
    !SENTRY_ENVIRONMENTS.includes(String(sentryEnvironment))
  ) {
    problems.push(`SENTRY_ENVIRONMENT must be one of ${SENTRY_ENVIRONMENTS.join(', ')}`);
  }

  validateOrganizerApp(env, problems);

  if (problems.length > 0) {
    throw new Error(`Invalid environment: ${problems.join('; ')}`);
  }
  return env;
}

const isSet = (value: unknown): boolean => typeof value === 'string' && value !== '';

/** Env flags are on only for the literal string "true". */
export const isTrue = (value: unknown): boolean => value === 'true';

function validatePositiveInt(env: Record<string, unknown>, name: string, problems: string[]) {
  const value = env[name];
  if (isSet(value) && (!/^\d+$/.test(String(value)) || Number(value) < 1)) {
    problems.push(`${name} must be a positive integer`);
  }
}

/** Organizer app, payments, email and proxy rules. Never put a secret value in a message. */
function validateOrganizerApp(env: Record<string, unknown>, problems: string[]): void {
  const appEnvRaw = env.APP_ENV;
  if (isSet(appEnvRaw) && !APP_ENVS.includes(String(appEnvRaw))) {
    problems.push(`APP_ENV must be one of ${APP_ENVS.join(', ')}`);
  }
  if (env.NODE_ENV === 'production' && appEnvRaw !== 'staging' && appEnvRaw !== 'production') {
    // Otherwise a deploy that forgets APP_ENV silently gets local-only behaviour.
    problems.push('APP_ENV must be staging or production when NODE_ENV=production');
  }
  const appEnv = isSet(appEnvRaw) && APP_ENVS.includes(String(appEnvRaw)) ? appEnvRaw : 'local';
  const organizerOn = isTrue(env.ORGANIZER_APP_ENABLED);

  validateContactAndEmail(env, problems);

  if (isTrue(env.URGENT_ALERTS_ENABLED) && appEnv === 'production') {
    problems.push('URGENT_ALERTS_ENABLED=true is not allowed in production');
  }

  if (organizerOn && appEnv === 'production') {
    problems.push('ORGANIZER_APP_ENABLED=true is not allowed in production');
  }

  const paymentsProvider = isSet(env.PAYMENTS_PROVIDER) ? String(env.PAYMENTS_PROVIDER) : 'stripe';
  if (!['stripe', 'fake'].includes(paymentsProvider)) {
    problems.push('PAYMENTS_PROVIDER must be stripe or fake');
  } else if (paymentsProvider === 'fake' && appEnv !== 'local') {
    problems.push('fake payments only allowed locally (APP_ENV=local)');
  }

  const emailProvider = isSet(env.EMAIL_PROVIDER) ? String(env.EMAIL_PROVIDER) : 'smtp';
  if (!['smtp', 'ses', 'fake'].includes(emailProvider)) {
    problems.push('EMAIL_PROVIDER must be smtp, ses or fake');
  } else if (emailProvider === 'fake' && appEnv !== 'local') {
    problems.push('fake email only allowed locally (APP_ENV=local)');
  }

  validatePush(env, appEnv, problems);

  const liveEnabled = isTrue(env.PAYMENTS_LIVE_ENABLED);
  const rawKey = env.STRIPE_SECRET_KEY;
  try {
    const mode = getStripeMode(typeof rawKey === 'string' ? rawKey : undefined);
    if (mode === 'live' && appEnv !== 'production') {
      problems.push('live Stripe key is not allowed outside production');
    } else if (mode === 'live' && !liveEnabled) {
      problems.push('live Stripe key requires PAYMENTS_LIVE_ENABLED=true');
    }
    if (liveEnabled && mode !== 'live') {
      problems.push('PAYMENTS_LIVE_ENABLED=true requires a live Stripe key');
    }
  } catch (error) {
    problems.push(`STRIPE_SECRET_KEY: ${(error as Error).message}`);
  }

  if (organizerOn) {
    const missing: string[] = [];
    if (paymentsProvider === 'stripe') {
      for (const name of [
        'STRIPE_SECRET_KEY',
        'STRIPE_WEBHOOK_SECRET',
        'STRIPE_PRICE_GROUP_PASS',
      ]) {
        if (!isSet(env[name])) missing.push(name);
      }
    }
    if (!isSet(env.EMAIL_FROM)) missing.push('EMAIL_FROM');
    if (emailProvider === 'smtp' && !isSet(env.SMTP_URL)) missing.push('SMTP_URL');
    if (missing.length > 0) {
      problems.push(`ORGANIZER_APP_ENABLED=true requires ${missing.join(', ')}`);
    }
  }

  const trustProxy = env.TRUST_PROXY;
  if (appEnv !== 'local' && !isSet(trustProxy)) {
    // Behind a load balancer every client would otherwise share one IP: one rate-limit bucket.
    problems.push('TRUST_PROXY must be set explicitly on staging and production');
  }
  if (isSet(trustProxy)) {
    if (appEnv !== 'local') {
      if (!/^[1-9]\d*$/.test(String(trustProxy))) {
        // false, 0 or true would key every visitor to the load balancer's IP (or trust any header).
        problems.push(
          'TRUST_PROXY must be a positive number of proxy hops (e.g. 1) on staging and production',
        );
      }
    } else if (trustProxy !== 'false' && !/^\d+$/.test(String(trustProxy))) {
      problems.push('TRUST_PROXY must be false or a number of proxy hops');
    }
  }
  validatePositiveInt(env, 'MAX_FUTURE_UNPAID_OUTINGS', problems);
  validatePositiveInt(env, 'OUTING_CREATES_PER_HOUR', problems);
  validatePositiveInt(env, 'GROUP_MAX_ADULTS', problems);
  validatePositiveInt(env, 'GROUP_MAX_PENDING', problems);
  validatePositiveInt(env, 'GROUP_MAX_CHILDREN', problems);
}

/** Resort enquiries are emailed, so a deployed API needs somewhere to send them and a sender. */
function validateContactAndEmail(env: Record<string, unknown>, problems: string[]): void {
  const production = env.NODE_ENV === 'production';
  const notifyTo = env.CONTACT_NOTIFY_TO;
  if (isSet(notifyTo)) {
    try {
      normalizeEmail(String(notifyTo));
    } catch {
      // The value is never echoed.
      problems.push('CONTACT_NOTIFY_TO must be an email address');
    }
  } else if (production) {
    problems.push('CONTACT_NOTIFY_TO is required in production');
  }

  if (production) {
    if (!isSet(env.EMAIL_FROM)) problems.push('EMAIL_FROM is required in production');
    const provider = isSet(env.EMAIL_PROVIDER) ? String(env.EMAIL_PROVIDER) : 'smtp';
    if (provider === 'smtp' && !isSet(env.SMTP_URL)) {
      problems.push('SMTP_URL is required in production when EMAIL_PROVIDER=smtp');
    }
  }
}

/** Web Push. Fake only locally; webpush needs a full VAPID identity. Never echoes a value. */
function validatePush(env: Record<string, unknown>, appEnv: unknown, problems: string[]): void {
  const provider = isSet(env.PUSH_PROVIDER)
    ? String(env.PUSH_PROVIDER)
    : appEnv === 'local'
      ? 'fake'
      : 'webpush';
  if (!['webpush', 'fake'].includes(provider)) {
    problems.push('PUSH_PROVIDER must be webpush or fake');
    return;
  }
  if (provider === 'fake') {
    if (appEnv !== 'local') problems.push('PUSH_PROVIDER=fake is only allowed when APP_ENV=local');
    return;
  }
  if (!isSet(env.VAPID_PUBLIC_KEY) || !isSet(env.VAPID_PRIVATE_KEY) || !isSet(env.VAPID_SUBJECT)) {
    problems.push(
      'VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT are required when PUSH_PROVIDER=webpush',
    );
  } else if (!/^(mailto:|https:\/\/)/.test(String(env.VAPID_SUBJECT))) {
    problems.push('VAPID_SUBJECT must start with mailto: or https://');
  }
}
